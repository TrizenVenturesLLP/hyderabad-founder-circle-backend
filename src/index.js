import "dotenv/config";
import dns from "node:dns";
import express from "express";
import mongoose from "mongoose";
import rsvpRouter from "./routes/rsvp.js";
import paymentsRouter from "./routes/payments.js";
import contactRouter from "./routes/contact.js";
import eventsRouter from "./routes/events.js";
import adminAuthRouter from "./routes/admin/auth.js";
import adminRsvpsRouter from "./routes/admin/rsvps.js";
import adminContactsRouter from "./routes/admin/contacts.js";
import adminEventsRouter from "./routes/admin/events.js";
import adminCouponsRouter from "./routes/admin/coupons.js";
import adminHackathonsRouter from "./routes/admin/hackathons.js";
import adminEmailsRouter from "./routes/admin/emails.js";
import adminOrgApplicationsRouter from "./routes/admin/orgApplications.js";
import orgApplicationsRouter from "./routes/orgApplications.js";
import {
  analyticsPublicRouter,
  analyticsAdminRouter,
} from "./routes/analytics.js";
import { seedAdminAndEvents } from "./services/seed.js";
import { ensureRsvpIndexes } from "./services/ensureRsvpIndexes.js";
import { ensureEvaluationRounds } from "./services/ensureEvaluationRounds.js";
import { ensureHackathonCertificateIndexes } from "./services/ensureHackathonCertificateIndexes.js";
import { ensureHackathonLeadEmailIndexes } from "./services/ensureHackathonLeadEmailIndexes.js";
import { Event } from "./models/Event.js";
import hackathonRouter from "./routes/hackathon.js";
import hackathonCertificatesRouter from "./routes/hackathonCertificates.js";
import juryRouter from "./routes/jury.js";

const PORT = Number(process.env.PORT) || 80;
const MONGODB_URI = process.env.MONGODB_URI || "";
const CORS_ORIGIN = process.env.CORS_ORIGIN || "";

function configureDnsFallback() {
  try {
    const servers = process.env.MONGODB_DNS_SERVERS?.split(",").map(s => s.trim()).filter(Boolean);
    if (servers?.length) dns.setServers(servers);
  } catch (error) {
    console.warn(
      "Unable to override DNS servers for MongoDB; continuing with platform defaults.",
      error,
    );
  }

  try {
    dns.setDefaultResultOrder?.("ipv4first");
  } catch (error) {
    console.warn(
      "Unable to set IPv4-first DNS result order; continuing with platform defaults.",
      error,
    );
  }
}

configureDnsFallback();

/** Always allow these production frontends even if CapRover CORS_ORIGIN is outdated. */
const HARDCODED_ORIGINS = [
  "https://community.trizenventures.com",
  "https://ty.trizenventures.com",
  "http://ty.trizenventures.com",
  "http://localhost:8080",
  "http://127.0.0.1:8080",
];

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (HARDCODED_ORIGINS.includes(origin)) return true;

  const allowed = CORS_ORIGIN.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (allowed.includes("*") || allowed.includes(origin)) return true;

  if (
    /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})(:\d+)?$/i.test(
      origin,
    )
  ) {
    return true;
  }

  return /^https:\/\/([a-z0-9-]+\.)*trizenventures\.com$/i.test(origin);
}

const app = express();
app.set("trust proxy", 1);
let mongoReady = false;

// Explicit CORS so OPTIONS preflight always gets headers (even during 5xx)
app.use((req, res, next) => {
  const origin = req.headers.origin;

  if (origin && isAllowedOrigin(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader(
      "Access-Control-Allow-Methods",
      "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    );
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-Requested-With",
    );
    res.setHeader("Access-Control-Max-Age", "86400");
    res.setHeader("Vary", "Origin");
  }

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  next();
});

app.use(express.json({ limit: "8mb" }));

app.get("/", (_req, res) => {
  res.json({
    service: "hfn-rsvp-backend",
    status: "ok",
    mongo: mongoReady ? "connected" : "connecting",
  });
});

app.get("/health", (_req, res) => {
  res.status(mongoReady ? 200 : 503).json({
    ok: mongoReady,
    mongo: mongoReady ? "connected" : "connecting",
  });
});

app.get("/sitemap.xml", async (_req, res) => {
  try {
    const site =
      process.env.WEB_APP_URL?.replace(/\/$/, "") ||
      "https://community.trizenventures.com";
    const staticPaths = ["/", "/events", "/about", "/contact", "/host"];
    let eventPaths = [];
    if (mongoReady) {
      const events = await Event.find({}).select("slug updatedAt").lean();
      eventPaths = events
        .filter((e) => e.slug)
        .map((e) => ({
          loc: `${site}/events/${e.slug}`,
          lastmod: e.updatedAt
            ? new Date(e.updatedAt).toISOString().slice(0, 10)
            : undefined,
        }));
    }
    const urls = [
      ...staticPaths.map((p) => ({ loc: `${site}${p}` })),
      ...eventPaths,
    ];
    const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>${
      u.lastmod ? `\n    <lastmod>${u.lastmod}</lastmod>` : ""
    }
  </url>`,
  )
  .join("\n")}
</urlset>`;
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.send(body);
  } catch (err) {
    console.error("[sitemap]", err);
    return res.status(500).type("text/plain").send("Sitemap unavailable");
  }
});

app.use((req, res, next) => {
  if (!mongoReady && req.path.startsWith("/api/")) {
    return res.status(503).json({
      error: "Database is still connecting. Please try again in a moment.",
    });
  }
  next();
});

app.use("/api/rsvp", rsvpRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/contact", contactRouter);
app.use("/api/events", eventsRouter);
app.use("/api/analytics", analyticsPublicRouter);
app.use("/api/admin/auth", adminAuthRouter);
app.use("/api/admin/rsvps", adminRsvpsRouter);
app.use("/api/admin/contacts", adminContactsRouter);
app.use("/api/admin/events", adminEventsRouter);
app.use("/api/admin/coupons", adminCouponsRouter);
app.use("/api/admin/hackathons", adminHackathonsRouter);
app.use("/api/admin/emails", adminEmailsRouter);
app.use("/api/admin/org-applications", adminOrgApplicationsRouter);
app.use("/api/admin/analytics", analyticsAdminRouter);
app.use("/api/org-applications", orgApplicationsRouter);
app.use("/api/hackathon", hackathonRouter);
app.use("/api/hackathons", hackathonCertificatesRouter);
app.use("/api/jury", juryRouter);

async function connectMongoWithRetry() {
  if (!MONGODB_URI) {
    console.error(
      "Missing MONGODB_URI in environment. Set it in CapRover App Configs.",
    );
    return;
  }

  const maxAttempts = 20;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await mongoose.connect(MONGODB_URI, {
        serverSelectionTimeoutMS: 10000,
        family: 4,
      });
      mongoReady = true;
      console.log("Connected to MongoDB");
      try {
        await ensureRsvpIndexes();
      } catch (indexErr) {
        console.error(
          "[rsvp-indexes] Failed:",
          indexErr instanceof Error ? indexErr.message : indexErr,
        );
      }
      try {
        await ensureEvaluationRounds();
      } catch (roundErr) {
        console.error(
          "[evaluation-rounds] Failed:",
          roundErr instanceof Error ? roundErr.message : roundErr,
        );
      }
      try {
        await ensureHackathonCertificateIndexes();
      } catch (certificateIndexError) {
        console.error(
          "[hackathon-certificate-indexes] Failed:",
          certificateIndexError instanceof Error
            ? certificateIndexError.message
            : certificateIndexError,
        );
      }
      try {
        await ensureHackathonLeadEmailIndexes();
        console.log("[hackathon-indexes] Ensured per-hackathon lead email uniqueness.");
      } catch (hackathonIndexError) {
        console.error(
          "[hackathon-indexes] Failed:",
          hackathonIndexError instanceof Error
            ? hackathonIndexError.message
            : hackathonIndexError,
        );
      }
      /*try {
        // await seedAdminAndEvents();
      } catch (seedErr) {
        console.error(
          "[seed] Failed:",
          seedErr instanceof Error ? seedErr.message : seedErr,
        );
      }*/
      return;
    } catch (err) {
      mongoReady = false;
      console.error(
        `MongoDB connect attempt ${attempt}/${maxAttempts} failed:`,
        err instanceof Error ? err.message : err,
      );
      if (attempt < maxAttempts) {
        await new Promise((r) =>
          setTimeout(r, Math.min(attempt * 1500, 10000)),
        );
      }
    }
  }
  console.error(
    "Could not connect to MongoDB after retries. API will stay degraded.",
  );
}

async function start() {
  // Listen first so CapRover/nginx don't return 502 during Mongo connect
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`RSVP API listening on http://0.0.0.0:${PORT}`);
  });

  await connectMongoWithRetry();
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
