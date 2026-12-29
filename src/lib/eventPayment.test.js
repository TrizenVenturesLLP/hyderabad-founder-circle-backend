import assert from "node:assert/strict";
import test from "node:test";
import { resolveTicketCart } from "./eventPayment.js";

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
