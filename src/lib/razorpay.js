import Razorpay from "razorpay";
import crypto from "crypto";

export const REGISTRATION_FEE_INR = 99;
export const REGISTRATION_FEE_PAISE = REGISTRATION_FEE_INR * 100;

export function getRazorpayClient(keyIdOverride = "") {
  // The server environment is the source of truth for the active Razorpay mode.
  // This prevents a stale/live event-level key in MongoDB from overriding a
  // deliberate test key configured for the current deployment.
  const keyId = (process.env.RAZORPAY_KEY_ID || keyIdOverride || "").trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

  if (!keyId || !keySecret) {
    throw new Error(
      "Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.",
    );
  }

  return {
    keyId,
    client: new Razorpay({ key_id: keyId, key_secret: keySecret }),
  };
}

export function verifyPaymentSignature({
  orderId,
  paymentId,
  signature,
}) {
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keySecret) return false;

  const expected = crypto
    .createHmac("sha256", keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  return expected === signature;
}
