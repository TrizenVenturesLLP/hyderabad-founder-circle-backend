import "dotenv/config";
import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import { Event } from "../models/Event.js";
import { Organization } from "../models/Organization.js";
import { uploadImage, EVENT_COVER_BUCKET } from "../lib/minio.js";

try {
  if (!process.argv[2]) throw new Error("Poster path required");
  const buffer = await readFile(process.argv[2]);
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
  const org = await Organization.findOne({ slug: "trizen-ventures" }).orFail();
  const event = await Event.findOne({ slug: "trzn-niat-2027", organizationId: org._id }).orFail();
  const objectName = await uploadImage({ bucket: EVENT_COVER_BUCKET, buffer, contentType: "image/png", prefix: "event-covers" });
  event.coverImage = `minio:${objectName}`;
  await event.save();
  console.log(JSON.stringify({ slug: event.slug, coverImage: event.coverImage, published: event.published }));
} finally { await mongoose.disconnect(); }
