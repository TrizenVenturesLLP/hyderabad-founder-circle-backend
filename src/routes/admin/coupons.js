import { Router } from "express";
import { Coupon } from "../../models/Coupon.js";
import { isPlatformAdmin, requireAdmin } from "../../middleware/auth.js";
import { Rsvp } from "../../models/Rsvp.js";

const router = Router();
router.use(requireAdmin);
router.use((req, res, next) => isPlatformAdmin(req) ? next() : res.sendStatus(403));

router.get("/:id/redemptions", async (req, res) => {
  const coupon = await Coupon.findById(req.params.id).lean();
  if (!coupon) return res.status(404).json({ error: "Coupon not found." });
  const records = await Rsvp.find({
    "payment.status": "paid",
    $or: [
      { "payment.couponId": coupon._id },
      { "payment.couponId": null, "payment.couponCode": coupon.code, createdAt: { $gte: coupon.createdAt } },
    ],
  }).select("name event.title payment.paidAt").sort({ "payment.paidAt": -1 }).lean();
  return res.json(records);
});

router.get("/", async (_req, res) => res.json(await Coupon.find().sort({ createdAt: -1 }).lean()));

router.post("/", async (req, res) => {
  try {
    const body = req.body || {};
    const code = String(body.code || "").trim().toUpperCase();
    const discountType = body.discountType === "fixed" ? "fixed" : "percentage";
    const discountValue = Number(body.discountValue);
    if (!/^[A-Z0-9_-]{3,40}$/.test(code) || !Number.isFinite(discountValue) || discountValue <= 0 || (discountType === "percentage" && discountValue > 100)) {
      return res.status(400).json({ error: "Enter a valid coupon code and discount." });
    }
    const coupon = await Coupon.create({
      code,
      discountType,
      discountValue,
      eventSlugs: Array.isArray(body.eventSlugs) ? body.eventSlugs.map(String) : [],
      usageLimit: Math.max(0, Number(body.usageLimit) || 0),
      expiresAt: body.expiresAt || null,
      active: body.active !== false,
    });
    return res.status(201).json(coupon);
  } catch (err) {
    if (err?.code === 11000) return res.status(409).json({ error: "Coupon code already exists." });
    return res.status(500).json({ error: "Could not create coupon." });
  }
});

router.patch("/:id", async (req, res) => {
  const body = req.body || {};
  const update = {};
  if (body.code !== undefined) update.code = String(body.code).trim().toUpperCase();
  if (body.discountType !== undefined) update.discountType = body.discountType === "fixed" ? "fixed" : "percentage";
  if (body.discountValue !== undefined) update.discountValue = Number(body.discountValue);
  if (body.eventSlugs !== undefined) update.eventSlugs = Array.isArray(body.eventSlugs) ? body.eventSlugs.map(String) : [];
  if (body.usageLimit !== undefined) update.usageLimit = Math.max(0, Number(body.usageLimit) || 0);
  if (body.expiresAt !== undefined) update.expiresAt = body.expiresAt || null;
  if (body.active !== undefined) update.active = body.active !== false;
  if (update.discountType === "percentage" && update.discountValue > 100) return res.status(400).json({ error: "Percentage discount cannot exceed 100." });
  const coupon = await Coupon.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
  if (!coupon) return res.status(404).json({ error: "Coupon not found." });
  return res.json(coupon);
});

router.delete("/:id", async (req, res) => {
  const deleted = await Coupon.findByIdAndDelete(req.params.id);
  if (!deleted) return res.status(404).json({ error: "Coupon not found." });
  return res.json({ ok: true });
});

export default router;
