const express = require("express");
const path = require("path");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const { isAllowedOrigin } = require("./config");
const { prisma } = require("./prisma");
const authRoutes = require("./routes/auth");
const subjectRoutes = require("./routes/subjects");
const scoreRoutes = require("./routes/scores");
const supportRoutes = require("./routes/support");
const adminRoutes = require("./routes/admin");
const aiRoutes = require("./routes/ai");
const videoRoutes = require("./routes/videos");
const universityRoutes = require("./routes/university");
const userDataRoutes = require("./routes/user-data");
const accountRoutes = require("./routes/account");
const notificationRoutes = require("./routes/notifications");
const learningRoutes = require("./routes/learning").router;
const communityRoutes = require("./routes/community");

const app = express();
// The frontend is the existing static HTML/CSS/JavaScript application at the
// repository root. Keep the path anchored to this file, not the process CWD.
const frontendRoot = path.resolve(__dirname, "../..");

// The API is hosted behind Render's single reverse-proxy hop. Trust only that
// hop so IP-based rate limits use the originating client address.
app.set("trust proxy", process.env.NODE_ENV === "production" ? 1 : false);
app.disable("x-powered-by");
// Keep Helmet's default Content-Security-Policy on API responses. The existing
// static HTML application is served with Helmet's other security headers but
// without a new CSP that could unexpectedly block its established page scripts.
const apiHelmet = helmet();
const frontendHelmet = helmet({ contentSecurityPolicy: false });
app.use((req, res, next) => {
  const isApiRequest = req.path === "/api" || req.path.startsWith("/api/");
  return (isApiRequest ? apiHelmet : frontendHelmet)(req, res, next);
});
app.use(cors({
  origin(origin, callback) {
    if (!origin || isAllowedOrigin(origin)) return callback(null, true);
    return callback(new Error("This website is not allowed to access the Study Tracer API."));
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key"]
}));
// API responses can contain private academic and account information. Never let
// browsers or intermediary caches reuse them across sessions.
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  res.set("Pragma", "no-cache");
  next();
});

// A coarse IP-level ceiling protects every API route, including endpoints that
// have their own stricter per-account limits. This in-memory limiter is a
// single-instance safeguard; use a shared store if the API is horizontally scaled.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many API requests. Please wait a few minutes and try again." }
});
app.use("/api", apiLimiter);
// Parse JSON only after the coarse request limiter has run, so oversized or
// malformed request floods do not bypass the first protection layer.
app.use(express.json({ limit: "100kb", verify: (req, _res, buffer) => { req.rawBody = Buffer.from(buffer); } }));

// Browsers receive the existing HTML landing page. Keep the JSON response for
// API clients that do not explicitly request HTML, preserving the old API root.
app.get("/", (req, res, next) => {
  const acceptHeader = req.get("accept") || "";
  if (acceptHeader.includes("text/html")) {
    return res.sendFile(path.join(frontendRoot, "index.html"), (error) => {
      if (error) next(error);
    });
  }

  return res.json({
    name: "Study Tracer API",
    ok: true,
    health: "/api/health"
  });
});

app.get("/api/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true, service: "academic-tracker-api", database: "connected" });
  } catch {
    res.status(503).json({ ok: false, service: "academic-tracker-api", database: "unavailable" });
  }
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many authentication attempts. Please try again in a few minutes." }
});
const messageLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many messages. Please wait before sending another." }
});
app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/subjects", subjectRoutes);
app.use("/api/scores", scoreRoutes);
app.use("/api/support", messageLimiter, supportRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/videos", videoRoutes);
app.use("/api/university", universityRoutes);
app.use("/api/user-data", userDataRoutes);
app.use("/api/account", accountRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/learning", learningRoutes);
app.use("/api/community", communityRoutes);

// Never expose the backend source, environment examples, tests, or package
// metadata through the public static-file handler.
app.use(/^\/backend(?:\/|$)/, (_req, res) => {
  res.status(404).json({ error: "Not found." });
});

// Serve the existing multi-page HTML application and its CSS, JavaScript,
// images, and other public assets. API routes above retain precedence.
app.use(express.static(frontendRoot, {
  dotfiles: "ignore",
  index: "index.html",
  redirect: false,
  fallthrough: true
}));

app.use((_req, res) => res.status(404).json({ error: "Route not found." }));

app.use((error, _req, res, _next) => {
  if (error.message && error.message.startsWith("This website is not allowed")) {
    return res.status(403).json({ error: "This website is not allowed to access the API." });
  }
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Request body must be valid JSON." });
  }
  if (error.type === "entity.too.large") {
    return res.status(413).json({ error: "Request body is too large." });
  }
  // Do not log request bodies, SQL details, provider payloads, or raw error messages.
  console.error("API error:", {
    method: _req.method,
    path: _req.originalUrl?.split("?")[0] || _req.path,
    name: error?.name || "Error",
    code: error?.code || error?.type || "INTERNAL_ERROR"
  });
  if (error?.code === "P2021" || error?.code === "P2022") {
    return res.status(503).json({ error: "The database schema is not up to date. The API is applying its migrations; please try again shortly.", code: "DATABASE_SCHEMA_NOT_READY" });
  }
  if (error?.code === "P1001" || error?.code === "P1002" || error?.code === "P1017") {
    return res.status(503).json({ error: "The database is temporarily unavailable. Please try again shortly.", code: "DATABASE_UNAVAILABLE" });
  }
  res.status(500).json({ error: "An unexpected server error occurred. Please retry, and contact support if it continues.", code: "INTERNAL_ERROR" });
});

async function closeDatabase() {
  await prisma.$disconnect();
}

module.exports = { app, closeDatabase };
