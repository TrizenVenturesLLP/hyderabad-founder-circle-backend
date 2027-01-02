import assert from "node:assert/strict";
import test from "node:test";
import { niatRegistrationAmountPaise } from "../lib/hackathonRegistrationPayment.js";

test("calculates NIAT registration at ₹100 per participant", () => {
  assert.equal(niatRegistrationAmountPaise(1), 10000);
  assert.equal(niatRegistrationAmountPaise(2), 20000);
  assert.equal(niatRegistrationAmountPaise(4), 40000);
});

test("rejects participant counts outside the team limit", () => {
  assert.throws(() => niatRegistrationAmountPaise(0), RangeError);
  assert.throws(() => niatRegistrationAmountPaise(5), RangeError);
  assert.throws(() => niatRegistrationAmountPaise(1.5), RangeError);
});
