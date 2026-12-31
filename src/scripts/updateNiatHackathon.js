import "dotenv/config";
import mongoose from "mongoose";
import { Event } from "../models/Event.js";
import { HackathonProgram } from "../models/HackathonProgram.js";
import { Organization } from "../models/Organization.js";

const content = {
  theme: "From AI Users to AI Builders",
  duration: "2 days · 9:00 AM – 5:00 PM each day",
  prizePoolInr: 20000, maxTeamSize: 4, potentialCapacity: 600, finalistTeams: 10,
  eligibility: "Undergraduate and postgraduate students",
  problemStatementsNotice: "Problem statements will be available to registered teams after release in the participant dashboard.",
  organizers: [{ name: "Trizen Community", role: "Organizer and event execution" }, { name: "NxtWave – NIAT", role: "Host institution" }],
  committeeNotice: "Organizing committee members and coordinator contacts will be announced soon.",
  juryNotice: "The jury panel will be announced soon.",
  perks: [
    { title: "₹20,000 prize pool", description: "Compete for the announced prize pool. Award distribution will be shared by the organizers." },
    { title: "Hands-on building", description: "Develop a functional prototype using AI and emerging technologies." },
    { title: "Team collaboration", description: "Work with fellow students to solve real-world challenges." },
    { title: "Finalist showcase", description: "The top 10 teams present live demonstrations for technical evaluation." },
  ],
  domains: [
    { id: "artificial-intelligence", name: "Artificial Intelligence & Intelligent Applications", description: "Generative AI, Agentic AI, LLMs, AI chatbots, voicebots, video AI, intelligent automation and industry-specific AI solutions." },
    { id: "cybersecurity", name: "Cybersecurity & Digital Security", description: "Cyber threat detection, ethical hacking, network security, data privacy, fraud prevention and AI security." },
    { id: "emerging-technologies", name: "Emerging Technologies & Innovation", description: "Blockchain, Web3, IoT, AR/VR, robotics, quantum computing and other next-generation technologies." },
  ],
  schedule: [
    { title: "Day 1 · 6 January · 9 AM – 5 PM", description: "All registered teams build functional prototypes and submit their completed projects and supporting materials for preliminary evaluation." },
    { title: "Day 2 · 7 January · 9 AM – 5 PM", description: "The top 10 teams present their projects and live demonstrations, followed by technical evaluation and winner announcements." },
  ],
};
const description = "From AI Users to AI Builders. A two-day AI & Emerging Technology Hackathon by Trizen Community, proposed for NxtWave – NIAT. 6 & 7 January 2027, 9:00 AM – 5:00 PM each day. Prize pool: ₹20,000. Venue to be announced. Undergraduate and postgraduate students build functional prototypes in teams of up to 4, with the top 10 teams advancing to Day 2. Initially planned for 300 students, expandable to 600 subject to venue capacity, infrastructure and operational arrangements. Problem statements will be uploaded later.";
try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
  const org = await Organization.findOne({ slug: "trizen-ventures" }).orFail();
  const event = await Event.findOneAndUpdate({ slug: "trzn-niat-2027", organizationId: org._id }, { $set: {
    dateISO: "2027-01-06", endDateISO: "2027-01-07", dateLabel: "6 & 7 January 2027", dateConfirmed: true,
    time: "9:00 AM – 5:00 PM each day", venue: "Venue to be announced", area: "", address: "", mapsUrl: "", mapsEmbedUrl: "",
    blurb: description, hackathonContent: content,
  } }, { new: true, runValidators: true }).orFail();
  await HackathonProgram.findOneAndUpdate({ slug: event.slug, organizationId: org._id }, { $set: {
    description, startDate: new Date("2027-01-06T09:00:00+05:30"), endDate: new Date("2027-01-07T17:00:00+05:30"),
  } }, { runValidators: true }).orFail();
  const saved = await Event.findById(event._id).lean();
  console.log(JSON.stringify({ slug: saved.slug, dates: [saved.dateISO, saved.endDateISO], time: saved.time, venue: saved.venue, prizePoolInr: saved.hackathonContent.prizePoolInr, domains: saved.hackathonContent.domains.length, published: saved.published, status: saved.status }));
} finally { await mongoose.disconnect(); }
