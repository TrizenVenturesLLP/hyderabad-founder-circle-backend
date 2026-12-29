import { Coupon } from "../models/Coupon.js";

export async function resolveCoupon(code, eventSlug, subtotalInr) {
  const normalized = String(code || "").trim().toUpperCase();
  if (!normalized) return { coupon: null, discountInr: 0, totalInr: subtotalInr };
  const coupon = await Coupon.findOne({ code: normalized, active: true }).lean();
  if (!coupon) throw new Error("Invalid or inactive coupon code.");
  if (coupon.expiresAt && new Date(coupon.expiresAt) <= new Date()) {
    throw new Error("This coupon has expired.");
  }
  if (coupon.usageLimit > 0 && coupon.usageCount >= coupon.usageLimit) {
    throw new Error("This coupon has reached its usage limit.");
  }
  if (coupon.eventSlugs.length && !coupon.eventSlugs.includes(eventSlug)) {
    throw new Error("This coupon is not valid for this event.");
  }
  const discountInr = coupon.discountType === "percentage"
    ? Math.min(subtotalInr, Math.round(subtotalInr * coupon.discountValue) / 100)
    : Math.min(subtotalInr, coupon.discountValue);
  return { coupon, discountInr, totalInr: Math.max(0, subtotalInr - discountInr) };
}
