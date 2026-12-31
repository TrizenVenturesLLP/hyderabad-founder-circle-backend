import mongoose from "mongoose";

const hackathonSettingsSchema = new mongoose.Schema(
  {
    hackathonId: { type: mongoose.Schema.Types.ObjectId, ref: "HackathonProgram" },
    releaseAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

export const HackathonSettings = mongoose.model(
  "HackathonSettings",
  hackathonSettingsSchema,
);
