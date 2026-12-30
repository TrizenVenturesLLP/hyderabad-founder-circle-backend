/** Sanitize and normalize event payment config from admin payloads. */

const METHOD_TYPES = new Set([
  "razorpay",
  "upi_qr",
  "upi_id",
  "payment_link",
  "qiyu",
  "other",
]);

const CASA_GOA_EVENT_SLUG = "casa-goa-new-year-rooftop-experience-2026";
const CASA_GOA_TICKETS = [
  { id: "female-entry", label: "Female Entry Pass", amountInr: 599, memberCount: 1 },
  { id: "male-entry", label: "Male Entry Pass", amountInr: 799, memberCount: 1 },
  { id: "couple-entry", label: "Couple Entry Pass", amountInr: 1199, memberCount: 2 },
  { id: "female-unlimited", label: "Female Unlimited Pass", amountInr: 1999, memberCount: 1 },
  { id: "male-unlimited", label: "Male Unlimited Pass", amountInr: 2999, memberCount: 1 },
  { id: "couple-unlimited", label: "Couple Unlimited Pass", amountInr: 4999, memberCount: 2 },
];

export function paymentForEvent(eventDoc) {
  if (!eventDoc) return undefined;
  if (eventDoc.slug !== CASA_GOA_EVENT_SLUG) return eventDoc.payment;
  return {
    ...(eventDoc.payment || {}),
    amountInr: CASA_GOA_TICKETS[0].amountInr,
    tickets: CASA_GOA_TICKETS.map((ticket) => ({ ...ticket })),
  };
}

function sanitizeTickets(rawTickets) {
  if (!Array.isArray(rawTickets)) return [];
  return rawTickets
    .map((ticket) => {
      const id = String(ticket?.id || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "-");
      const amountInr = Number(ticket?.amountInr);
      const memberCount = Number(ticket?.memberCount);
      if (!id || !Number.isFinite(amountInr) || amountInr <= 0) return null;
      return {
        id,
        label: String(ticket?.label || "").trim() || id,
        amountInr,
        memberCount:
          Number.isFinite(memberCount) && memberCount > 0
            ? Math.round(memberCount)
            : 1,
      };
    })
    .filter(Boolean);
}

export function sanitizePaymentConfig(raw) {
  if (!raw || typeof raw !== "object") {
    return {
      enabled: true,
      amountInr: 99,
      currency: "INR",
      methods: [],
      tickets: [],
    };
  }

  const methods = Array.isArray(raw.methods)
    ? raw.methods
        .map((m) => {
          const type = String(m?.type || "").trim();
          if (!METHOD_TYPES.has(type)) return null;
          return {
            type,
            enabled: m.enabled !== false,
            label: String(m.label || "").trim(),
            upiId: String(m.upiId || "").trim(),
            paymentNumber: String(m.paymentNumber || "").trim(),
            paymentLink: String(m.paymentLink || "").trim(),
            qrImageUrl: String(m.qrImageUrl || "").trim(),
            razorpayKeyId: String(m.razorpayKeyId || "").trim(),
            qiyuMerchantId: String(m.qiyuMerchantId || "").trim(),
            qiyuApiKey: String(m.qiyuApiKey || "").trim(),
            instructions: String(m.instructions || "").trim(),
          };
        })
        .filter(Boolean)
    : [];

  const tickets = sanitizeTickets(raw.tickets);
  const amountInr = Number(raw.amountInr);
  const defaultAmount =
    tickets[0]?.amountInr ||
    (Number.isFinite(amountInr) && amountInr >= 0 ? amountInr : 99);

  return {
    enabled: raw.enabled !== false,
    amountInr: defaultAmount,
    currency: String(raw.currency || "INR").trim() || "INR",
    methods,
    tickets,
  };
}

export function resolvePaymentTicket(payment, ticketId) {
  const tickets = Array.isArray(payment?.tickets) ? payment.tickets : [];
  if (tickets.length === 0) {
    return {
      id: "",
      label: "Event Pass",
      amountInr: Number(payment?.amountInr) || 0,
      memberCount: 1,
    };
  }
  const id = String(ticketId || "").trim().toLowerCase();
  const ticket = tickets.find((item) => item.id === id);
  return ticket || null;
}

/** Public-safe payment config (no secrets). */
export function publicPaymentConfig(payment, fallbackAmountInr = 99) {
  const tickets = sanitizeTickets(payment?.tickets);
  const amountInr =
    Number(payment?.amountInr) > 0
      ? Number(payment.amountInr)
      : tickets[0]?.amountInr || fallbackAmountInr;
  const methods = Array.isArray(payment?.methods)
    ? payment.methods
        .filter((m) => m && m.enabled !== false)
        .map((m) => ({
          type: m.type,
          label: m.label || "",
          upiId: m.upiId || "",
          paymentNumber: m.paymentNumber || "",
          paymentLink: m.paymentLink || "",
          qrImageUrl: m.qrImageUrl || "",
          razorpayKeyId: m.type === "razorpay" ? m.razorpayKeyId || "" : "",
          qiyuMerchantId: m.qiyuMerchantId || "",
          instructions: m.instructions || "",
        }))
    : [];

  const hasRazorpay = methods.some((m) => m.type === "razorpay");
  const manualMethods = methods.filter((m) => m.type !== "razorpay");

  return {
    enabled: payment?.enabled !== false,
    amountInr,
    amountPaise: Math.round(amountInr * 100),
    currency: payment?.currency || "INR",
    methods,
    tickets,
    formMode: tickets.length > 0 ? "minimal" : "full",
    hasRazorpay,
    hasManualMethods: manualMethods.length > 0,
    checkoutMode: hasRazorpay
      ? "razorpay"
      : manualMethods.length > 0
        ? "manual"
        : "razorpay",
  };
}

/** Resolve quantities against the event's published prices and per-pass guest counts. */
export function resolveTicketCart(payment, items, capacity) {
  if (!Array.isArray(items) || !items.length || items.length > payment.tickets.length) return null;
  const seen = new Set();
  const lines = [];
  let amountInr = 0;
  let memberCount = 0;
  for (const item of items) {
    const ticket = resolvePaymentTicket(payment, item?.ticketId);
    if (!ticket?.id || seen.has(ticket.id) || !Number.isSafeInteger(item.quantity) || item.quantity < 1) return null;
    seen.add(ticket.id);
    memberCount += ticket.memberCount * item.quantity;
    amountInr += ticket.amountInr * item.quantity;
    if (memberCount > capacity || !Number.isSafeInteger(amountInr)) return null;
    lines.push({ ticketId: ticket.id, label: ticket.label, quantity: item.quantity, amountInr: ticket.amountInr, memberCount: ticket.memberCount });
  }
  lines.sort((a, b) => a.ticketId.localeCompare(b.ticketId));
  return { id: lines.length === 1 ? lines[0].ticketId : "", label: lines.map(line => `${line.label} × ${line.quantity}`).join(", "), amountInr, memberCount, lines };
}
