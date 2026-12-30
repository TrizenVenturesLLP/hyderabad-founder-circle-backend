import assert from "node:assert/strict";
import test from "node:test";
import { paymentForEvent, resolveTicketCart } from "./eventPayment.js";

const payment = {
  tickets: [
    { id: "general", label: "General Entry", amountInr: 500, memberCount: 1 },
    { id: "couple", label: "Couple Entry", amountInr: 900, memberCount: 2 },
  ],
};

test("resolves mixed ticket quantities into the correct total and guest count", () => {
  const cart = resolveTicketCart(
    payment,
    [
      { ticketId: "general", quantity: 2 },
      { ticketId: "couple", quantity: 1 },
    ],
    10,
  );

  assert.equal(cart.amountInr, 1900);
  assert.equal(cart.memberCount, 4);
  assert.equal(cart.label, "Couple Entry × 1, General Entry × 2");
  assert.deepEqual(
    cart.lines.map(({ ticketId, quantity }) => ({ ticketId, quantity })),
    [
      { ticketId: "couple", quantity: 1 },
      { ticketId: "general", quantity: 2 },
    ],
  );
});

test("rejects invalid quantities, duplicate ticket lines, and carts over capacity", () => {
  assert.equal(resolveTicketCart(payment, [{ ticketId: "general", quantity: 0 }], 10), null);
  assert.equal(
    resolveTicketCart(
      payment,
      [
        { ticketId: "general", quantity: 1 },
        { ticketId: "general", quantity: 1 },
      ],
      10,
    ),
    null,
  );
  assert.equal(resolveTicketCart(payment, [{ ticketId: "couple", quantity: 2 }], 3), null);
});

test("publishes only the updated Casa Goa passes and calculates their prices", () => {
  const updated = paymentForEvent({
    slug: "casa-goa-new-year-rooftop-experience-2026",
    payment: { amountInr: 3999, tickets: payment.tickets },
  });

  assert.deepEqual(
    updated.tickets.map(({ id, label, amountInr, memberCount }) => ({
      id,
      label,
      amountInr,
      memberCount,
    })),
    [
      { id: "female-entry", label: "Female Entry Pass", amountInr: 599, memberCount: 1 },
      { id: "male-entry", label: "Male Entry Pass", amountInr: 799, memberCount: 1 },
      { id: "couple-entry", label: "Couple Entry Pass", amountInr: 1199, memberCount: 2 },
      { id: "female-unlimited", label: "Female Unlimited Pass", amountInr: 1999, memberCount: 1 },
      { id: "male-unlimited", label: "Male Unlimited Pass", amountInr: 2999, memberCount: 1 },
      { id: "couple-unlimited", label: "Couple Unlimited Pass", amountInr: 4999, memberCount: 2 },
    ],
  );
  assert.equal(updated.amountInr, 599);
  assert.equal(
    resolveTicketCart(
      updated,
      [
        { ticketId: "female-entry", quantity: 1 },
        { ticketId: "couple-unlimited", quantity: 1 },
      ],
      70,
    ).amountInr,
    5598,
  );
});
