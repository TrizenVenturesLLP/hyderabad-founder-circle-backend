import "dotenv/config";
import mongoose from "mongoose";
import { Event } from "../models/Event.js";
import { HackathonProgram } from "../models/HackathonProgram.js";
import { Organization } from "../models/Organization.js";

const slug = "trzn-niat-2027";
const description = "From AI Users to AI Builders. Trizen Community presents a two-day AI and Emerging Technology Hackathon at NxtWave - NIAT, Maisammaguda, Hyderabad, on 4 and 5 January 2027, 9:00 AM - 5:00 PM each day. Open to undergraduate and postgraduate students in teams of up to 4. Initially planned for 300 students, expandable to 600 subject to venue capacity, infrastructure and mutually agreed operational arrangements. Day 1: all teams develop functional prototypes addressing real-world challenges and submit completed projects and supporting materials for preliminary evaluation. Day 2: the top 10 teams present live demonstrations for technical evaluation and winner announcements. Problem statements will be uploaded later. Registrations coming soon.";
const rubric = [
  {
    id: "problem-identification",
    name: "Problem Identification & Relevance",
    maxMarks: 15,
    order: 1,
  },
  {
    id: "customer-understanding",
    name: "Customer/User Understanding",
    maxMarks: 10,
    order: 2,
  },
  {
    id: "solution-effectiveness",
    name: "Solution Effectiveness",
    maxMarks: 15,
    order: 3,
  },
  {
    id: "innovation-differentiation",
    name: "Innovation & Differentiation",
    maxMarks: 10,
    order: 4,
  },
  { id: "market-potential", name: "Market Potential", maxMarks: 10, order: 5 },
  {
    id: "validation-research",
    name: "Validation / Research",
    maxMarks: 15,
    order: 6,
  },
  {
    id: "business-model",
    name: "Business Model & Revenue",
    maxMarks: 10,
    order: 7,
  },
  {
    id: "prototype-implementation",
    name: "Prototype / Technical Implementation",
    maxMarks: 10,
    order: 8,
  },
  { id: "presentation-qa", name: "Presentation & Q&A", maxMarks: 5, order: 9 },
].map((criterion) => ({ ...criterion, description: "", active: true }));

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
    rubricVersion: 1, rubric,
  } }, { upsert: true, new: true, runValidators: true });
  const activeRubricTotal = program.rubric
    .filter((criterion) => criterion.active)
    .reduce((sum, criterion) => sum + criterion.maxMarks, 0);
  if (activeRubricTotal !== 100) {
    const hasExistingRubric = program.rubric.length > 0;
    program.rubric = rubric;
    program.rubricVersion = hasExistingRubric ? program.rubricVersion + 1 : 1;
    await program.save();
  }
  console.log(
    JSON.stringify({
      slug: event.slug,
      published: event.published,
      status: event.status,
      organization: organization.slug,
      programLinked: String(program.eventId) === String(event._id),
      rubricTotal: program.rubric
        .filter((criterion) => criterion.active)
        .reduce((sum, criterion) => sum + criterion.maxMarks, 0),
    }),
  );
} finally {
  await mongoose.disconnect();
}
