import "dotenv/config";
import mongoose from "mongoose";
import { Event } from "../models/Event.js";
import { Organization } from "../models/Organization.js";
try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
  const org = await Organization.findOne({ slug: "trizen-ventures" }).orFail();
  const event = await Event.findOne({ slug: "trzn-niat-2027", organizationId: org._id }).orFail();
  if (event.coverImage.startsWith("event-covers/")) {
    event.coverImage = `minio:${event.coverImage}`;
    await event.save();
  }
  console.log(JSON.stringify({ slug: event.slug, coverImage: event.coverImage }));
} finally { await mongoose.disconnect(); }
