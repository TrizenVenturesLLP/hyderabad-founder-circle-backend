import { Hackathon } from "../models/Hackathon.js";

export async function ensureHackathonLeadEmailIndexes() {
  await Hackathon.createIndexes();

  const collection = Hackathon.collection;
  for (const index of await collection.indexes()) {
    const keys = Object.keys(index.key || {});
    const isGlobalEmailUnique =
      Boolean(index.unique) &&
      keys.length === 1 &&
      keys[0] === "email";

    if (isGlobalEmailUnique) {
      await collection.dropIndex(index.name);
      console.log(
        `[hackathon-indexes] Dropped global email unique index "${index.name}"; team lead email uniqueness is per hackathon.`,
      );
    }
  }
}
