const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

// Keep the exact production frontend origins allowed even if the hosting
// provider's FRONTEND_ORIGIN variable is missing or contains an older URL.
const productionOrigins = [
  "https://academic-tracker-nu.vercel.app",
  "https://academic-tracker-iota.vercel.app",
  "https://study-track-lilac.vercel.app",
  "https://study-track-michael-aals-projects.vercel.app",
  "https://study-track-git-main-michael-aals-projects.vercel.app"
];

// Local development may use the Express-served frontend (port 5000), Vite
// (port 5173), or a local static server (port 5500). Keep these out of
// production, and do not let FRONTEND_ORIGIN override the local defaults.
const developmentOrigins = process.env.NODE_ENV === "production"
  ? []
  : [
      "http://localhost:5000",
      "http://127.0.0.1:5000",
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "http://localhost:5500",
      "http://127.0.0.1:5500"
    ];

const configuredOrigins = (process.env.FRONTEND_ORIGIN || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const allowedOrigins = [
  ...new Set([...productionOrigins, ...developmentOrigins, ...configuredOrigins])
];

// Allow preview deployments for this Vercel project only. Do not use a broad
// *.vercel.app rule: that would let unrelated sites call the API from browsers.
const previewOriginPattern = /^https:\/\/(?:academic-tracker|study-track)-[a-z0-9-]+-michael-aals-projects\.vercel\.app$/;
function isAllowedOrigin(origin) {
  return allowedOrigins.includes(origin) || previewOriginPattern.test(origin);
}

function validateEnvironment() {
  const missing = ["DATABASE_URL", "JWT_SECRET"].filter((key) => !process.env[key]);
  if (missing.length) {
    throw new Error("Missing required environment variable(s): " + missing.join(", ") + ". Add them in backend/.env locally or in your hosting provider environment settings.");
  }
  if (process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters long.");
  }
}

module.exports = { allowedOrigins, isAllowedOrigin, validateEnvironment };
