import { createHash } from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { Rsvp } from "../models/Rsvp.js";
import { Coupon } from "../models/Coupon.js";
import { Event } from "../models/Event.js";
import {
  sendPaymentReviewEmail,
  sendRsvpConfirmationEmail,
  sendInvoiceEmailNotification,
} from "../services/emailNotification.js";
import {
  getRazorpayClient,
  REGISTRATION_FEE_INR,
  verifyPaymentSignature,
} from "../lib/razorpay.js";
import {
  paymentForEvent,
  publicPaymentConfig,
  resolvePaymentTicket,
  resolveTicketCart,
} from "../lib/eventPayment.js";
import { resolveCoupon } from "../lib/coupons.js";
import { isRoleAllowed } from "../lib/eventConfig.js";
import {
  getImageObject,
  QR_PAYMENT_BUCKET,
  TRANSACTION_PROOF_BUCKET,
  uploadImage,
} from "../lib/minio.js";

const router = Router();
const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      return callback(new Error("Only JPG, PNG, and WebP images are allowed."));
    }
    return callback(null, true);
  },
});
const receiveProofImage = (req, res, next) => {
  imageUpload.single("proof")(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        error:
          err.code === "LIMIT_FILE_SIZE"
            ? "Payment screenshot must be smaller than 3 MB."
            : err.message,
      });
    }
    return next();
  });
};

const ROLES = new Set([
  "Founder / Co-founder",
  "Aspiring entrepreneur",
  "Product Manager",
  "Designer",
  "Operator / Growth",
  "Investor / Ecosystem",
  "Working professional",
  "Student",
  "Other",
]);

const STARTUP_STAGES = new Set([
  "Idea stage",
  "MVP in development",
  "MVP launched",
  "Acquiring first customers",
  "Early revenue",
  "Scaling GTM",
  "Exploring a startup idea",
]);

const GTM_CHALLENGES = new Set([
  "Defining our Ideal Customer Profile (ICP)",
  "Positioning our product clearly in the market",
  "Validating product-market fit",
  "Finding our first paying customers",
  "Building a repeatable customer acquisition strategy",
  "Generating demand with a limited budget",
  "Pricing and packaging our product",
  "Scaling beyond founder-led sales",
  "Building an effective sales pipeline",
  "Choosing the right GTM strategy for our stage",
  "Preparing for launch",
  "Other",
]);

const LEAVE_WITH = new Set([
  "A clearer GTM strategy",
  "Better positioning",
  "Customer acquisition ideas",
  "Feedback on my current approach",
  "Founder connections",
  "Practical frameworks",
  "Other",
]);

const LOOKING_FOR = new Set([
  "Networking",
  "Mentors",
  "Investors",
  "Customers",
  "Hiring",
  "Collaboration",
  "Learning",
]);

const OFFER_COMMUNITY = new Set([
  "Mentorship",
  "Technical / engineering skills",
  "AI / ML expertise",
  "Product / design",
  "GTM / growth",
  "Hiring intros",
  "Investor intros",
  "Domain expertise",
  "Feedback / sounding board",
  "Other",
]);

const WANT_TO_MEET = new Set([
  "Founders",
  "AI builders",
  "Investors",
  "Designers",
  "Operators / growth",
  "Potential co-founders",
  "Engineers",
  "Product managers",
  "Mentors",
  "Other",
]);

const FIELD_LIMITS = {
  name: 80,
  email: 120,
  phone: 10,
  linkedin: 200,
  company: 100,
  canHelpWith: 400,
  biggestChallenge: 400,
  questions: 400,
  heardAboutEventOther: 120,
};

const PAYMENT_METHODS = new Set(["upi", "card", "netbanking", "wallet"]);
const MANUAL_PROVIDERS = new Set([
  "upi_qr",
  "upi_id",
  "payment_link",
  "qiyu",
  "other",
]);

const HEARD_ABOUT_EVENT = new Set([
  "Trizen Community",
  "ExtraHand",
  "NanoSpace Coworking",
  "Samriddhi Anveshana",
  "Bestverse",
  "LinkedINspire",
  "LinkedIn",
  "Instagram",
  "WhatsApp",
  "Other",
]);

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function trimStr(value) {
  return typeof value === "string" ? value.trim() : "";
}

async function loadEventPayment(eventSlug) {
  const slug = trimStr(eventSlug).toLowerCase();
  if (!slug) return { eventDoc: null, payment: publicPaymentConfig(null) };
  const eventDoc = await Event.findOne({ slug }).lean();
  return {
    eventDoc,
    payment: publicPaymentConfig(paymentForEvent(eventDoc), REGISTRATION_FEE_INR),
  };
}

function bookingTicket(eventDoc, payment, body) {
  if (body.ticketItems === undefined) return resolvePaymentTicket(payment, body.ticketId);
  if (!eventDoc || eventDoc.slug !== "casa-goa-new-year-rooftop-experience-2026") return null;
  return resolveTicketCart(payment, body.ticketItems, eventDoc.seats || 70);
}

function cartFingerprint(ticket) {
  return createHash("sha256").update(JSON.stringify(ticket.lines)).digest("hex");
}

async function validateRegistrationBody(body) {
  const {
    name,
    email,
    phone,
    countryCode = "+91",
    linkedin = "",
    role,
    company,
    startupStage = "",
    gtmChallenges = [],
    leaveWith = [],
    industry,
    lookingFor = [],
    offerCommunity = [],
    wantToMeet = [],
    canHelpWith = "",
    biggestChallenge = "",
    joinWhatsapp = false,
    subscribeUpdates = false,
    questions = "",
    heardAboutEvent = "",
    heardAboutEventOther = "",
    event,
    ticketId = "",
    guests = [],
  } = body ?? {};

  if (
    !event ||
    !isNonEmptyString(event.slug) ||
    !isNonEmptyString(event.title) ||
    !isNonEmptyString(event.dateISO) ||
    !isNonEmptyString(event.dateLabel) ||
    !isNonEmptyString(event.time) ||
    !isNonEmptyString(event.venue) ||
    !isNonEmptyString(event.city) ||
    !isNonEmptyString(event.format)
  ) {
    return { error: "Complete event details are required." };
  }

  const eventSlug = trimStr(event?.slug).toLowerCase();
  const eventDoc = await Event.findOne({ slug: eventSlug })
    .select("category")
    .lean();
  const isJamForm = eventDoc?.category === "jam";
  const isMinimalForm =
    eventSlug === "band-explorers-vybe" ||
    String(body?.formMode || "").trim() === "minimal";

  if (isJamForm) {
    if (!isNonEmptyString(name) || !isNonEmptyString(phone)) {
      return { error: "Name and mobile number are required." };
    }

    const normalizedEmail = trimStr(email).toLowerCase();
    if (
      normalizedEmail.length > FIELD_LIMITS.email ||
      (normalizedEmail && !isValidEmail(normalizedEmail))
    ) {
      return { error: "Please provide a valid email address." };
    }

    const localPhoneDigits = trimStr(phone).replace(/\D/g, "");
    if (!/^\d{10}$/.test(localPhoneDigits)) {
      return { error: "Please provide a valid 10-digit mobile number." };
    }
    if (trimStr(name).length > FIELD_LIMITS.name) {
      return { error: "Name is too long." };
    }

    const code = trimStr(countryCode) || "+91";
    return {
      data: {
        name: name.trim(),
        email: normalizedEmail,
        phone: `${code} ${localPhoneDigits}`.trim(),
        countryCode: code,
        linkedin: "",
        role: "",
        company: "",
        startupStage: "",
        gtmChallenges: [],
        leaveWith: [],
        industry: "",
        lookingFor: [],
        offerCommunity: [],
        wantToMeet: [],
        canHelpWith: "",
        biggestChallenge: "",
        joinWhatsapp: false,
        subscribeUpdates: false,
        questions: "",
        heardAboutEvent: "",
        heardAboutEventOther: "",
        ticketId: trimStr(ticketId).toLowerCase(),
        formMode: "jam",
        guests: [],
        event: {
          slug: event.slug.trim(),
          category: "jam",
          title: event.title.trim(),
          dateISO: event.dateISO.trim(),
          dateLabel: event.dateLabel.trim(),
          time: event.time.trim(),
          venue: event.venue.trim(),
          city: event.city.trim(),
          format: event.format.trim(),
        },
        mapsUrl: typeof event.mapsUrl === "string" ? event.mapsUrl : "",
        localPhoneDigits,
      },
    };
  }

  if (isMinimalForm) {
    if (
      !isNonEmptyString(name) ||
      !isNonEmptyString(email) ||
      !isNonEmptyString(phone)
    ) {
      return { error: "Name, email, and mobile number are required." };
    }

    const localPhoneDigits = trimStr(phone).replace(/\D/g, "");
    if (!/^\d{10}$/.test(localPhoneDigits)) {
      return { error: "Please provide a valid 10-digit mobile number." };
    }
    if (trimStr(name).length > FIELD_LIMITS.name) {
      return { error: "Name is too long." };
    }
    if (trimStr(email).length > FIELD_LIMITS.email) {
      return { error: "Email is too long." };
    }
    if (!isValidEmail(email.trim())) {
      return { error: "Please provide a valid email address." };
    }

    const code = trimStr(countryCode) || "+91";
    const primaryEmail = email.trim().toLowerCase();
    const normalizedGuests = [];
    const guestList = Array.isArray(guests) ? guests : [];

    for (const guest of guestList) {
      const guestName = trimStr(guest?.name);
      const guestEmail = trimStr(guest?.email).toLowerCase();
      const guestPhoneDigits = trimStr(guest?.phone).replace(/\D/g, "");
      if (!guestName || !guestEmail || !guestPhoneDigits) {
        return {
          error: "Second member name, email, and mobile number are required.",
        };
      }
      if (guestName.length > FIELD_LIMITS.name) {
        return { error: "Second member name is too long." };
      }
      if (guestEmail.length > FIELD_LIMITS.email) {
        return { error: "Second member email is too long." };
      }
      if (!isValidEmail(guestEmail)) {
        return { error: "Please provide a valid second member email." };
      }
      if (!/^\d{10}$/.test(guestPhoneDigits)) {
        return {
          error: "Please provide a valid 10-digit second member mobile number.",
        };
      }
      if (guestEmail === primaryEmail) {
        return {
          error: "Second member email must be different from yours.",
        };
      }
      normalizedGuests.push({
        name: guestName,
        email: guestEmail,
        phone: `${code} ${guestPhoneDigits}`.trim(),
      });
    }

    return {
      data: {
        name: name.trim(),
        email: primaryEmail,
        phone: `${code} ${localPhoneDigits}`.trim(),
        countryCode: code,
        linkedin: "https://www.linkedin.com/in/not-provided",
        role: "Other",
        company: "Guest",
        startupStage: "Exploring a startup idea",
        gtmChallenges: [
          "Preparing for launch",
          "Finding our first paying customers",
          "Other",
        ],
        leaveWith: ["Other"],
        industry: "Other",
        lookingFor: ["Networking"],
        offerCommunity: ["Other"],
        wantToMeet: ["Other"],
        canHelpWith: "",
        biggestChallenge: "",
        joinWhatsapp: false,
        subscribeUpdates: false,
        questions: "",
        heardAboutEvent: "Trizen Community",
        heardAboutEventOther: "",
        ticketId: trimStr(ticketId).toLowerCase(),
        formMode: "minimal",
        guests: normalizedGuests,
        event: {
          slug: event.slug.trim(),
          title: event.title.trim(),
          dateISO: event.dateISO.trim(),
          dateLabel: event.dateLabel.trim(),
          time: event.time.trim(),
          venue: event.venue.trim(),
          city: event.city.trim(),
          format: event.format.trim(),
        },
        mapsUrl: typeof event.mapsUrl === "string" ? event.mapsUrl : "",
        localPhoneDigits,
      },
    };
  }

  if (
    !isNonEmptyString(name) ||
    !isNonEmptyString(email) ||
    !isNonEmptyString(phone) ||
    !isNonEmptyString(linkedin) ||
    !isNonEmptyString(role) ||
    !isNonEmptyString(company) ||
    !isNonEmptyString(startupStage) ||
    !isNonEmptyString(industry)
  ) {
    return {
      error:
        "Name, email, phone, LinkedIn, role, startup/company, startup stage, and industry are required.",
    };
  }

  const linkedinUrl = trimStr(linkedin);
  if (linkedinUrl.length > FIELD_LIMITS.linkedin) {
    return { error: "LinkedIn URL is too long." };
  }
  if (
    !/^https?:\/\/(www\.)?linkedin\.com\/.+/i.test(linkedinUrl) &&
    !/^linkedin\.com\/.+/i.test(linkedinUrl)
  ) {
    return { error: "Please provide a valid LinkedIn URL." };
  }

  const localPhoneDigits = trimStr(phone).replace(/\D/g, "");
  if (!/^\d{10}$/.test(localPhoneDigits)) {
    return { error: "Please provide a valid 10-digit mobile number." };
  }

  if (trimStr(name).length > FIELD_LIMITS.name) {
    return { error: "Name is too long." };
  }
  if (trimStr(email).length > FIELD_LIMITS.email) {
    return { error: "Email is too long." };
  }
  if (trimStr(company).length > FIELD_LIMITS.company) {
    return { error: "Company name is too long." };
  }
  if (trimStr(canHelpWith).length > FIELD_LIMITS.canHelpWith) {
    return { error: "Help-others answer is too long." };
  }
  if (trimStr(biggestChallenge).length > FIELD_LIMITS.biggestChallenge) {
    return { error: "Biggest challenge answer is too long." };
  }
  if (trimStr(questions).length > FIELD_LIMITS.questions) {
    return { error: "Questions answer is too long." };
  }

  const heardAbout = trimStr(heardAboutEvent);
  if (!heardAbout || !HEARD_ABOUT_EVENT.has(heardAbout)) {
    return { error: "Please select how you heard about this event." };
  }

  const heardAboutOther = trimStr(heardAboutEventOther);
  if (heardAbout === "Other") {
    if (!heardAboutOther) {
      return { error: "Please tell us how you heard about this event." };
    }
    if (heardAboutOther.length > FIELD_LIMITS.heardAboutEventOther) {
      return { error: "That answer is too long." };
    }
  } else if (heardAboutOther.length > FIELD_LIMITS.heardAboutEventOther) {
    return { error: "That answer is too long." };
  }

  if (!ROLES.has(role.trim())) {
    return { error: "Please select a valid role." };
  }

  const eventSlugForRole = trimStr(event?.slug);
  if (eventSlugForRole && !isRoleAllowed(eventSlugForRole, role)) {
    return { error: "Please select a valid role for this event." };
  }

  if (!STARTUP_STAGES.has(startupStage.trim())) {
    return { error: "Please select a valid startup stage." };
  }

  const gtmList = Array.isArray(gtmChallenges)
    ? gtmChallenges.map((item) => trimStr(item)).filter(Boolean)
    : [];

  if (gtmList.length !== 3) {
    return { error: "Please select exactly 3 go-to-market challenges." };
  }

  if (gtmList.some((item) => !GTM_CHALLENGES.has(item))) {
    return { error: "Please select valid GTM challenge options." };
  }

  const leaveWithList = Array.isArray(leaveWith)
    ? leaveWith.map((item) => trimStr(item)).filter(Boolean)
    : [];

  if (leaveWithList.length === 0) {
    return {
      error: "Please select at least one option for what you hope to leave with.",
    };
  }

  if (leaveWithList.some((item) => !LEAVE_WITH.has(item))) {
    return { error: "Please select valid leave-with options." };
  }

  if (!isValidEmail(email.trim())) {
    return { error: "Please provide a valid email." };
  }

  const lookingForList = Array.isArray(lookingFor)
    ? lookingFor.map((item) => trimStr(item)).filter(Boolean)
    : [];

  if (lookingForList.length === 0) {
    return {
      error: "Please select at least one option for what you are looking for.",
    };
  }

  if (lookingForList.some((item) => !LOOKING_FOR.has(item))) {
    return { error: "Please select valid looking-for options." };
  }

  const offerCommunityList = Array.isArray(offerCommunity)
    ? offerCommunity.map((item) => trimStr(item)).filter(Boolean)
    : [];

  if (offerCommunityList.length === 0) {
    return {
      error: "Please select at least one option for what you can offer the community.",
    };
  }

  if (offerCommunityList.some((item) => !OFFER_COMMUNITY.has(item))) {
    return { error: "Please select valid offer-community options." };
  }

  const wantToMeetList = Array.isArray(wantToMeet)
    ? wantToMeet.map((item) => trimStr(item)).filter(Boolean)
    : [];

  if (wantToMeetList.length === 0) {
    return {
      error: "Please select at least one option for who you would like to meet.",
    };
  }

  if (wantToMeetList.some((item) => !WANT_TO_MEET.has(item))) {
    return { error: "Please select valid want-to-meet options." };
  }

  if (
    !event ||
    !isNonEmptyString(event.slug) ||
    !isNonEmptyString(event.title) ||
    !isNonEmptyString(event.dateISO) ||
    !isNonEmptyString(event.dateLabel) ||
    !isNonEmptyString(event.time) ||
    !isNonEmptyString(event.venue) ||
    !isNonEmptyString(event.city) ||
    !isNonEmptyString(event.format)
  ) {
    return { error: "Complete event details are required." };
  }

  const code = trimStr(countryCode) || "+91";

  return {
    data: {
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: `${code} ${localPhoneDigits}`.trim(),
      countryCode: code,
      linkedin: linkedinUrl,
      role: role.trim(),
      company: company.trim(),
      startupStage: trimStr(startupStage),
      gtmChallenges: gtmList,
      leaveWith: leaveWithList,
      industry: industry.trim(),
      lookingFor: lookingForList,
      offerCommunity: offerCommunityList,
      wantToMeet: wantToMeetList,
      canHelpWith: trimStr(canHelpWith),
      biggestChallenge: trimStr(biggestChallenge),
      joinWhatsapp: Boolean(joinWhatsapp),
      subscribeUpdates: Boolean(subscribeUpdates),
      questions: trimStr(questions),
      heardAboutEvent: heardAbout,
      heardAboutEventOther: heardAbout === "Other" ? heardAboutOther : "",
      ticketId: trimStr(ticketId).toLowerCase(),
      formMode: "full",
      guests: [],
      event: {
        slug: event.slug.trim(),
        title: event.title.trim(),
        dateISO: event.dateISO.trim(),
        dateLabel: event.dateLabel.trim(),
        time: event.time.trim(),
        venue: event.venue.trim(),
        city: event.city.trim(),
        format: event.format.trim(),
      },
      mapsUrl: typeof event.mapsUrl === "string" ? event.mapsUrl : "",
      localPhoneDigits,
    },
  };
}

function duplicateRsvpFilter(data) {
  const filter = { "event.slug": data.event.slug };
  if (data.event.category === "jam") {
    filter.$or = [{ phone: data.phone }];
    if (data.email) filter.$or.push({ email: data.email });
    return filter;
  }
  return { ...filter, email: data.email };
}

function duplicateRegistrationMessage(body) {
  return body?.event?.category === "jam"
    ? "You're already registered for this event with this mobile number or email."
    : "You're already registered for this event with this email. You can still register for other meetups.";
}

router.post("/proof-upload", receiveProofImage, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "Payment proof image is required." });
    }
    const key = await uploadImage({
      bucket: TRANSACTION_PROOF_BUCKET,
      buffer: req.file.buffer,
      contentType: req.file.mimetype,
      prefix: "registrations",
    });
    return res.status(201).json({ key });
  } catch (err) {
    console.error("Payment proof upload failed:", err);
    return res.status(500).json({ error: "Could not upload payment proof." });
  }
});

router.get("/qr/:key", async (req, res) => {
  try {
    const objectName = Buffer.from(req.params.key, "base64url").toString("utf8");
    if (!objectName.startsWith("event-qr/")) {
      return res.status(404).end();
    }
    const { stream, stat } = await getImageObject(QR_PAYMENT_BUCKET, objectName);
    res.setHeader("Content-Type", stat.metaData?.["content-type"] || "image/png");
    res.setHeader("Cache-Control", "public, max-age=86400");
    stream.on("error", () => res.destroy());
    return stream.pipe(res);
  } catch {
    return res.status(404).end();
  }
});

router.get("/config", async (req, res) => {
  try {
    const eventSlug = trimStr(req.query.eventSlug);
    const { payment } = await loadEventPayment(eventSlug);

    let keyId = "";
    if (payment.hasRazorpay || payment.checkoutMode === "razorpay") {
      try {
        const razorpayMethod = payment.methods.find((m) => m.type === "razorpay");
        const client = getRazorpayClient(razorpayMethod?.razorpayKeyId || "");
        keyId = client.keyId;
      } catch {
        if (!payment.hasManualMethods) {
          return res.status(503).json({
            error: "Payment is temporarily unavailable. Please try again later.",
          });
        }
      }
    }

    return res.json({
      keyId,
      amountInr: payment.amountInr,
      amountPaise: payment.amountPaise,
      currency: payment.currency,
      ticketName: "Event Pass",
      checkoutMode: payment.checkoutMode,
      methods: payment.methods.map((method) => ({
        ...method,
        qrImageUrl: method.qrImageUrl?.startsWith("minio:")
          ? `${req.protocol}://${req.get("host")}/api/payments/qr/${Buffer.from(
              method.qrImageUrl.slice(6),
            ).toString("base64url")}`
          : method.qrImageUrl,
      })),
      tickets: payment.tickets || [],
      formMode: payment.formMode || "full",
      hasRazorpay: payment.hasRazorpay,
      hasManualMethods: payment.hasManualMethods,
      enabled: payment.enabled,
    });
  } catch (err) {
    console.error("Payment config failed:", err);
    return res.status(503).json({
      error: "Payment is temporarily unavailable. Please try again later.",
    });
  }
});

router.post("/coupon-quote", async (req, res) => {
  const { eventDoc, payment } = await loadEventPayment(req.body?.eventSlug);
  const ticket = bookingTicket(eventDoc, payment, req.body);
  if (!eventDoc || !ticket || !trimStr(req.body?.couponCode)) {
    return res.status(400).json({ error: "Choose a ticket and enter a coupon code." });
  }
  try {
    const { discountInr, totalInr } = await resolveCoupon(req.body.couponCode, eventDoc.slug, ticket.amountInr);
    if (totalInr < 1) return res.status(400).json({ error: "This pass requires a payable balance of at least ₹1." });
    return res.json({ discountInr, totalInr });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

router.post("/create-order", async (req, res) => {
  try {
    const validated = await validateRegistrationBody(req.body);
    if (validated.error) {
      return res.status(400).json({ error: validated.error });
    }

    const { data } = validated;
    const method = trimStr(req.body?.paymentMethod).toLowerCase();
    if (!PAYMENT_METHODS.has(method)) {
      return res.status(400).json({ error: "Please select a valid payment method." });
    }

    const existing = await Rsvp.findOne(duplicateRsvpFilter(data)).lean();

    if (existing) {
      return res.status(409).json({
        error: duplicateRegistrationMessage(data),
      });
    }

    const { eventDoc, payment } = await loadEventPayment(data.event.slug);
    if (!payment.hasRazorpay && payment.hasManualMethods) {
      return res.status(400).json({
        error:
          "This event uses manual payment. Please complete payment using the listed methods.",
      });
    }

    const razorpayMethod = payment.methods.find((m) => m.type === "razorpay");
    const { keyId, client } = getRazorpayClient(
      razorpayMethod?.razorpayKeyId || "",
    );
    const selectedTicket = bookingTicket(eventDoc, payment, req.body);
    if (!selectedTicket) return res.status(400).json({ error: "Choose valid ticket quantities within the event capacity." });
    const subtotalInr = selectedTicket?.amountInr || payment.amountInr || REGISTRATION_FEE_INR;
    let coupon = null;
    let discountInr = 0;
    if (req.body?.couponCode) {
      try {
        const result = await resolveCoupon(req.body.couponCode, data.event.slug, subtotalInr);
        coupon = result.coupon;
        discountInr = result.discountInr;
      } catch (err) {
        return res.status(400).json({ error: err.message });
      }
    }
    const amountInr = Math.max(0, subtotalInr - discountInr);
    const amountPaise = Math.round(amountInr * 100);
    const receipt = `hfn_${Date.now().toString(36)}`.slice(0, 40);

    const order = await client.orders.create({
      amount: amountPaise,
      currency: payment.currency || "INR",
      receipt,
      notes: {
        eventSlug: data.event.slug,
        email: data.email,
        name: data.name,
        method,
        couponCode: coupon?.code || "",
        discountInr,
        ...(selectedTicket.lines ? { cart: cartFingerprint(selectedTicket) } : {}),
      },
    });

    return res.status(201).json({
      keyId,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      amountInr,
      ticketName: "Event Pass",
      prefill: {
        name: data.name,
        email: data.email,
        contact: data.localPhoneDigits,
      },
    });
  } catch (err) {
    console.error("Create order failed:", err);
    const message =
      err instanceof Error && /not configured/i.test(err.message)
        ? "Payment is not configured yet. Please contact the organizers."
        : "Could not start payment. Please try again.";
    return res.status(500).json({ error: message });
  }
});

router.post("/manual-confirm", async (req, res) => {
  try {
    const validated = await validateRegistrationBody(req.body);
    if (validated.error) {
      return res.status(400).json({ error: validated.error });
    }

    const { data } = validated;
    const provider = trimStr(req.body?.provider).toLowerCase();
    const proofKey = trimStr(req.body?.proofKey);
    const note = trimStr(req.body?.note).slice(0, 120);

    if (!/^registrations\/\d{4}-\d{2}-\d{2}\/[a-f0-9-]+\.(?:jpg|png|webp)$/i.test(proofKey)) {
      return res.status(400).json({
        error: "Upload a valid payment screenshot before submitting.",
      });
    }

    const { eventDoc, payment } = await loadEventPayment(data.event.slug);
    if (!payment.hasManualMethods) {
      return res.status(400).json({
        error: "Manual payment is not enabled for this event.",
      });
    }

    if (provider && !MANUAL_PROVIDERS.has(provider)) {
      return res.status(400).json({ error: "Invalid payment provider." });
    }

    const enabledProviders = payment.methods
      .filter((m) => m.type !== "razorpay")
      .map((m) => m.type);
    if (provider && !enabledProviders.includes(provider)) {
      return res.status(400).json({
        error: "Selected payment method is not available for this event.",
      });
    }

    const existing = await Rsvp.findOne(duplicateRsvpFilter(data)).lean();

    if (existing) {
      return res.status(409).json({
        error: duplicateRegistrationMessage(data),
      });
    }

    const selectedTicket = bookingTicket(eventDoc, payment, req.body);
    if (!selectedTicket) return res.status(400).json({ error: "Choose valid ticket quantities within the event capacity." });
    if ((payment.tickets || []).length > 0 && !selectedTicket) {
      return res.status(400).json({
        error: "Please select a valid ticket option.",
      });
    }
    const requiredGuests = Math.max(0, (selectedTicket?.memberCount || 1) - 1);
    const guests = Array.isArray(data.guests) ? data.guests : [];
    if (data.event.slug !== "casa-goa-new-year-rooftop-experience-2026" && requiredGuests > 0 && guests.length < requiredGuests) {
      return res.status(400).json({
        error: "Please provide details for the second member.",
      });
    }
    const amountInr =
      selectedTicket?.amountInr || payment.amountInr || REGISTRATION_FEE_INR;
    const rsvp = await Rsvp.create({
      name: data.name,
      email: data.email,
      phone: data.phone,
      countryCode: data.countryCode,
      linkedin: data.linkedin,
      role: data.role,
      company: data.company,
      startupStage: data.startupStage,
      gtmChallenges: data.gtmChallenges,
      leaveWith: data.leaveWith,
      industry: data.industry,
      lookingFor: data.lookingFor,
      offerCommunity: data.offerCommunity,
      wantToMeet: data.wantToMeet,
      canHelpWith: data.canHelpWith,
      biggestChallenge: data.biggestChallenge,
      joinWhatsapp: data.joinWhatsapp,
      subscribeUpdates: data.subscribeUpdates,
      questions: data.questions,
      heardAboutEvent: data.heardAboutEvent,
      heardAboutEventOther: data.heardAboutEventOther,
      event: data.event,
      guests: requiredGuests > 0 ? guests.slice(0, requiredGuests) : [],
      payment: {
        status: "pending_review",
        amountInr,
        amountPaise: Math.round(amountInr * 100),
        currency: payment.currency || "INR",
        method: provider || "manual",
        provider: provider || "manual",
        proofUrl: proofKey,
        note,
        ticketItems: selectedTicket.lines,
        ticketId: selectedTicket?.id || "",
        ticketLabel: selectedTicket?.label || "",
        memberCount: selectedTicket?.memberCount || 1,
      },
    });

    void sendPaymentReviewEmail({ rsvp });

    return res.status(201).json({
      ok: true,
      id: rsvp._id,
      paymentStatus: "pending_review",
      message:
        "Registration received. Your payment is pending review by the organizers.",
    });
  } catch (err) {
    console.error("Manual confirm failed:", err);
    if (err?.code === 11000) {
      return res.status(409).json({
        error: duplicateRegistrationMessage(req.body),
      });
    }
    return res.status(500).json({
      error: "Could not submit registration. Please try again.",
    });
  }
});

router.post("/verify", async (req, res) => {
  try {
    const {
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
      paymentMethod = "",
    } = req.body ?? {};

    if (
      !isNonEmptyString(orderId) ||
      !isNonEmptyString(paymentId) ||
      !isNonEmptyString(signature)
    ) {
      return res.status(400).json({ error: "Missing payment verification details." });
    }

    if (!verifyPaymentSignature({ orderId, paymentId, signature })) {
      return res.status(400).json({ error: "Payment verification failed." });
    }

    const validated = await validateRegistrationBody(req.body);
    if (validated.error) {
      return res.status(400).json({ error: validated.error });
    }

    const { data } = validated;
    const method = trimStr(paymentMethod).toLowerCase();
    const { eventDoc, payment } = await loadEventPayment(data.event.slug);
    const selectedTicket = bookingTicket(eventDoc, payment, req.body);
    if (!selectedTicket) return res.status(400).json({ error: "Choose valid ticket quantities within the event capacity." });
    const subtotalInr = selectedTicket?.amountInr || payment.amountInr || REGISTRATION_FEE_INR;
    let coupon = null;
    let discountInr = 0;
    if (req.body?.couponCode) {
      try {
        const result = await resolveCoupon(req.body.couponCode, data.event.slug, subtotalInr);
        coupon = result.coupon;
        discountInr = result.discountInr;
      } catch (err) {
        return res.status(400).json({ error: err.message });
      }
    }
    const amountInr = Math.max(0, subtotalInr - discountInr);
    if (eventDoc?.slug === "casa-goa-new-year-rooftop-experience-2026") {
      const { client } = getRazorpayClient();
      const order = await client.orders.fetch(orderId);
      const expectedCart = selectedTicket.lines ? cartFingerprint(selectedTicket) : "";
      if (Number(order.amount) !== Math.round(amountInr * 100) ||
          order.notes?.eventSlug !== data.event.slug || order.notes?.email !== data.email ||
          (order.notes?.cart || "") !== expectedCart ||
          (order.notes?.couponCode || "") !== (coupon?.code || "")) {
        return res.status(400).json({ error: "The payment order does not match this booking." });
      }
    }
    if (coupon && coupon.usageLimit > 0) {
      const claimed = await Coupon.findOneAndUpdate(
        { _id: coupon._id, active: true, $or: [{ usageLimit: 0 }, { $expr: { $lt: ["$usageCount", "$usageLimit"] } }] },
        { $inc: { usageCount: 1 } },
        { new: true },
      );
      if (!claimed) return res.status(400).json({ error: "This coupon has just reached its usage limit." });
    } else if (coupon) {
      await Coupon.updateOne({ _id: coupon._id }, { $inc: { usageCount: 1 } });
    }

    const rsvp = await Rsvp.create({
      name: data.name,
      email: data.email,
      phone: data.phone,
      countryCode: data.countryCode,
      linkedin: data.linkedin,
      role: data.role,
      company: data.company,
      startupStage: data.startupStage,
      gtmChallenges: data.gtmChallenges,
      leaveWith: data.leaveWith,
      industry: data.industry,
      lookingFor: data.lookingFor,
      offerCommunity: data.offerCommunity,
      wantToMeet: data.wantToMeet,
      canHelpWith: data.canHelpWith,
      biggestChallenge: data.biggestChallenge,
      joinWhatsapp: data.joinWhatsapp,
      subscribeUpdates: data.subscribeUpdates,
      questions: data.questions,
      heardAboutEvent: data.heardAboutEvent,
      heardAboutEventOther: data.heardAboutEventOther,
      event: data.event,
      payment: {
        status: "paid",
        ticketItems: selectedTicket.lines,
        ticketId: selectedTicket.id,
        ticketLabel: selectedTicket.label,
        memberCount: selectedTicket.memberCount,
        amountInr,
        amountPaise: Math.round(amountInr * 100),
        subtotalInr,
        discountInr,
        couponId: coupon?._id,
        couponCode: coupon?.code || "",
        currency: payment.currency || "INR",
        method: PAYMENT_METHODS.has(method) ? method : "",
        provider: "razorpay",
        razorpayOrderId: trimStr(orderId),
        razorpayPaymentId: trimStr(paymentId),
        razorpaySignature: trimStr(signature),
        paidAt: new Date(),
      },
    });

    void sendRsvpConfirmationEmail({
      rsvp,
      mapsUrl: data.mapsUrl,
    });
    void sendInvoiceEmailNotification({ rsvp });

    return res.status(201).json({
      ok: true,
      id: rsvp._id,
      paymentStatus: "paid",
    });
  } catch (err) {
    console.error("Verify payment failed:", err);
    if (err?.code === 11000) {
      return res.status(409).json({
        error: duplicateRegistrationMessage(req.body),
      });
    }
    return res.status(500).json({
      error: "Could not complete registration. Please contact support.",
    });
  }
});

export default router;
