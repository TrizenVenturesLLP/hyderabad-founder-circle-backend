import test from "node:test";
import assert from "node:assert/strict";

import { Rsvp } from "../models/Rsvp.js";

const eventDetails = {
  slug: "community-jam",
  title: "Community Jam",
  dateISO: "2026-11-28",
  dateLabel: "Sat · 28 Nov",
  time: "6 PM",
  venue: "Community Hall",
  city: "Hyderabad",
  format: "Offline",
};

test("Jam RSVP accepts name and phone without email or profile answers", () => {
  const rsvp = new Rsvp({
    name: "Jam attendee",
    phone: "+91 9876543210",
    email: "",
    event: { ...eventDetails, category: "jam" },
  });

  assert.equal(rsvp.validateSync(), undefined);
});

test("General RSVP still requires email and profile answers", () => {
  const rsvp = new Rsvp({
    name: "General attendee",
    phone: "+91 9876543210",
    event: { ...eventDetails, category: "general" },
  });

  const error = rsvp.validateSync();
  assert.ok(error);
  assert.ok(error.errors.email);
  assert.ok(error.errors.linkedin);
  assert.ok(error.errors.industry);
});
