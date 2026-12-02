import { Rsvp } from "../models/Rsvp.js";

/**
 * General registrations are unique by email; Jam registrations also use phone
 * because email is optional.
 * Drop any leftover email-only unique index from older schemas.
 */
export async function ensureRsvpIndexes() {
  const collection = Rsvp.collection;
  const indexes = await collection.indexes();

  for (const index of indexes) {
    if (index.name === "_id_") continue;

    const keys = Object.keys(index.key || {});
    const isEmailOnlyUnique =
      Boolean(index.unique) &&
      keys.length === 1 &&
      keys[0] === "email";

    if (isEmailOnlyUnique) {
      await collection.dropIndex(index.name);
      console.log(
        `[rsvp-indexes] Dropped global email unique index "${index.name}" (registration is per-event).`,
      );
    }
  }

  await Rsvp.syncIndexes();
  console.log("[rsvp-indexes] Ensured per-event email and Jam phone indexes.");
}
