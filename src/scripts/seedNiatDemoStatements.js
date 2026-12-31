import "dotenv/config";
import mongoose from "mongoose";
import { HackathonProgram } from "../models/HackathonProgram.js";
import { ProblemStatement } from "../models/ProblemStatement.js";

const demos = [
  {
    id: "NIAT-DEMO-01",
    domainId: "artificial-intelligence",
    title: "Campus Information Assistant",
    description: "Build an assistant that answers campus questions using a small set of sample notices. Cite the notice behind each answer and say when the available information is insufficient.",
    deliverables: ["Working prototype", "Ten example questions with expected answers"],
  },
  {
    id: "NIAT-DEMO-02",
    domainId: "cybersecurity",
    title: "Privacy Check for Student Forms",
    description: "Build a tool that reviews sample registration forms and flags unnecessary personal data. Explain each flag and suggest a less sensitive alternative.",
    deliverables: ["Working form review prototype", "Three synthetic forms and their review reports"],
  },
  {
    id: "NIAT-DEMO-03",
    domainId: "emerging-technologies",
    title: "Smart Classroom Energy Monitor",
    description: "Use simulated occupancy and energy readings to identify empty classrooms with equipment left running. Show energy trends and explain when an alert fires.",
    deliverables: ["Dashboard with simulated readings", "Demo of normal use and an energy-waste alert"],
  },
];

try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  const program = await HackathonProgram.findOne({ slug: "trzn-niat-2027" }).orFail();
  for (const demo of demos) {
    await ProblemStatement.updateOne(
      { id: demo.id, hackathonId: program._id },
      { $setOnInsert: { ...demo, domainIds: [demo.domainId], category: "Demo", status: "pending_approval" } },
      { upsert: true, runValidators: true },
    );
  }
  const count = await ProblemStatement.countDocuments({
    hackathonId: program._id,
    id: { $in: demos.map(({ id }) => id) },
  });
  console.log(`Verified ${count} demo statements for TRZN NIAT 2027.`);
} finally {
  await mongoose.disconnect();
}
