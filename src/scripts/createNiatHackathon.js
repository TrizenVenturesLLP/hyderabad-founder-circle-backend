import "dotenv/config";
import mongoose from "mongoose";
import { Event } from "../models/Event.js";
import { HackathonProgram } from "../models/HackathonProgram.js";
import { Organization } from "../models/Organization.js";

const slug = "trzn-niat-2027";
const description = "From AI Users to AI Builders. Trizen Community presents a two-day AI and Emerging Technology Hackathon at NxtWave - NIAT, Maisammaguda, Hyderabad, on 4 and 5 January 2027, 9:00 AM - 5:00 PM each day. Open to undergraduate and postgraduate students in teams of up to 4. Initially planned for 300 students, expandable to 600 subject to venue capacity, infrastructure and mutually agreed operational arrangements. Day 1: all teams develop functional prototypes addressing real-world challenges and submit completed projects and supporting materials for preliminary evaluation. Day 2: the top 10 teams present live demonstrations for technical evaluation and winner announcements. Problem statements will be uploaded later. Registrations coming soon.";

try {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not configured");
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
  const organization = await Organization.findOne({ slug: "trizen-ventures" });
  if (!organization) throw new Error("Trizen Ventures organization not found");
  const existing = await Event.findOne({ slug });
  if (existing && String(existing.organizationId) !== String(organization._id)) throw new Error("Existing event belongs to another organization");
  const event = await Event.findOneAndUpdate({ slug }, { $setOnInsert: {
    slug, title: "TRZN NIAT 2027", kind: "hackathon", organizationId: organization._id,
    dateISO: "2027-01-04", endDateISO: "2027-01-05", dateLabel: "4 & 5 January 2027", dateConfirmed: true,
    time: "9:00 AM - 5:00 PM each day", venue: "NxtWave - NIAT", area: "Maisammaguda",
    address: "NxtWave of Innovation in Advanced Technologies (NIAT), Maisammaguda, Hyderabad, Telangana",
    city: "Hyderabad", seats: 300, format: "Offline", status: "coming-soon", published: true,
    blurb: description, payment: { enabled: false, amountInr: 0, currency: "INR", methods: [], tickets: [] },
  } }, { upsert: true, new: true, runValidators: true });
  const program = await HackathonProgram.findOneAndUpdate({ slug }, { $setOnInsert: {
    slug, name: "TRZN NIAT 2027", eventId: event._id, organizationId: organization._id,
    description, status: "upcoming", startDate: new Date("2027-01-04T09:00:00+05:30"), endDate: new Date("2027-01-05T17:00:00+05:30"),
  } }, { upsert: true, new: true, runValidators: true });
  console.log(JSON.stringify({ slug: event.slug, published: event.published, status: event.status, organization: organization.slug, programLinked: String(program.eventId) === String(event._id) }));
} finally {
  await mongoose.disconnect();
}
