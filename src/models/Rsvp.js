import mongoose from "mongoose";

const rsvpSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: function () {
        return this.event?.category !== "jam";
      },
      trim: true,
      lowercase: true,
    },
    phone: { type: String, required: true, trim: true },
    countryCode: { type: String, trim: true, default: "+91" },
    linkedin: {
      type: String,
      required: function () {
        return this.event?.category !== "jam";
      },
      trim: true,
    },
    role: {
      type: String,
      required: function () {
        return this.event?.category !== "jam";
      },
      trim: true,
    },
    company: {
      type: String,
      required: function () {
        return this.event?.category !== "jam";
      },
      trim: true,
    },
    startupStage: {
      type: String,
      required: function () {
        return this.event?.category !== "jam";
      },
      trim: true,
    },
    gtmChallenges: {
      type: [String],
      validate: {
        validator: function (v) {
          return (
            this.event?.category === "jam" ||
            (Array.isArray(v) && v.length === 3)
          );
        },
        message: "Select exactly 3 GTM challenges.",
      },
    },
    leaveWith: {
      type: [String],
      validate: {
        validator: function (v) {
          return (
            this.event?.category === "jam" ||
            (Array.isArray(v) && v.length > 0)
          );
        },
        message: "Select at least one leave-with option.",
      },
    },
    industry: {
      type: String,
      required: function () {
        return this.event?.category !== "jam";
      },
      trim: true,
    },
    lookingFor: { type: [String], default: [] },
    offerCommunity: {
      type: [String],
      validate: {
        validator: function (v) {
          return (
            this.event?.category === "jam" ||
            (Array.isArray(v) && v.length > 0)
          );
        },
        message: "Select at least one offer-community option.",
      },
    },
    wantToMeet: {
      type: [String],
      validate: {
        validator: function (v) {
          return (
            this.event?.category === "jam" ||
            (Array.isArray(v) && v.length > 0)
          );
        },
        message: "Select at least one want-to-meet option.",
      },
    },
    canHelpWith: { type: String, trim: true, default: "" },
    biggestChallenge: { type: String, trim: true, default: "" },
    joinWhatsapp: { type: Boolean, default: false },
    subscribeUpdates: { type: Boolean, default: false },
    questions: { type: String, trim: true, default: "" },
    heardAboutEvent: { type: String, trim: true, default: "" },
    heardAboutEventOther: { type: String, trim: true, default: "" },
    event: {
      slug: { type: String, required: true },
      category: { type: String, enum: ["general", "jam"], default: "general" },
      title: { type: String, required: true },
      dateISO: { type: String, required: true },
      dateLabel: { type: String, required: true },
      time: { type: String, required: true },
      venue: { type: String, required: true },
      city: { type: String, required: true },
      format: { type: String, required: true },
    },
    payment: {
      status: {
        type: String,
        enum: ["unpaid", "paid", "failed", "pending_review"],
        default: "unpaid",
      },
      amountInr: { type: Number, default: 0 },
      amountPaise: { type: Number, default: 0 },
      subtotalInr: { type: Number, default: 0 },
      couponId: { type: mongoose.Schema.Types.ObjectId, ref: "Coupon" },
      discountInr: { type: Number, default: 0 },
      couponCode: { type: String, trim: true, uppercase: true, default: "" },
      currency: { type: String, default: "INR" },
      method: { type: String, trim: true, default: "" },
      provider: { type: String, trim: true, default: "" },
      proofUrl: { type: String, trim: true, default: "" },
      note: { type: String, trim: true, default: "" },
      ticketId: { type: String, trim: true, default: "" },
      ticketItems: [{ _id: false, ticketId: String, label: String, quantity: Number, amountInr: Number, memberCount: Number }],
      ticketLabel: { type: String, trim: true, default: "" },
      memberCount: { type: Number, default: 1 },
      razorpayOrderId: { type: String, trim: true, default: "" },
      razorpayPaymentId: { type: String, trim: true, default: "" },
      razorpaySignature: { type: String, trim: true, default: "" },
      paidAt: { type: Date },
    },
    guests: {
      type: [
        {
          name: { type: String, trim: true, default: "" },
          phone: { type: String, trim: true, default: "" },
          email: { type: String, trim: true, lowercase: true, default: "" },
        },
      ],
      default: [],
    },
  },
  { timestamps: true },
);

rsvpSchema.index(
  { email: 1, "event.slug": 1 },
  {
    unique: true,
    name: "email_event_slug_unique",
    partialFilterExpression: { email: { $type: "string", $gt: "" } },
  },
);
rsvpSchema.index(
  { phone: 1, "event.slug": 1 },
  {
    unique: true,
    name: "phone_event_slug_unique",
    partialFilterExpression: { "event.category": "jam" },
  },
);

export const Rsvp = mongoose.model("Rsvp", rsvpSchema);
