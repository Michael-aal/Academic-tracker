const jwt = require("jsonwebtoken");
const { prisma } = require("../prisma");

const ACTIVE_TOUCH_INTERVAL_MS = 5 * 60 * 1000;

async function requireAuth(req, res, next) {
  const header = req.get("authorization") || "";
  // Match actual HTTP whitespace between the Bearer scheme and token.
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return res.status(401).json({ error: "Please log in to continue." });

  let payload;
  try {
    payload = jwt.verify(match[1], process.env.JWT_SECRET, {
      algorithms: ["HS256"],
      issuer: "academic-tracker-api",
      audience: "academic-tracker-client"
    });
  } catch {
    return res.status(401).json({ error: "Your session has expired or is invalid. Please log in again." });
  }
  if (typeof payload.sub !== "string" || !payload.sub || !Number.isInteger(payload.sv)) {
    return res.status(401).json({ error: "Your session is invalid. Please log in again." });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { sessionVersion: true, status: true, role: true, lastActiveAt: true }
    });
    if (!user || user.sessionVersion !== payload.sv) {
      return res.status(401).json({ error: "This session has been signed out. Please log in again." });
    }
    if (String(user.status || "ACTIVE").toUpperCase() === "SUSPENDED") {
      return res.status(403).json({
        error: "This account has been suspended. Please contact an administrator.",
        code: "ACCOUNT_SUSPENDED"
      });
    }
    req.userId = payload.sub;
    req.userRole = user.role || "USER";
    req.tokenExp = typeof payload.exp === "number" ? payload.exp : null;
    res.set("Cache-Control", "private, no-store");
    res.set("Pragma", "no-cache");

    // Track real account activity without slowing down or breaking requests.
    const lastActiveMs = user.lastActiveAt ? new Date(user.lastActiveAt).getTime() : 0;
    if (typeof prisma.user.update === "function" && (!lastActiveMs || Date.now() - lastActiveMs > ACTIVE_TOUCH_INTERVAL_MS)) {
      Promise.resolve(
        prisma.user.update({
          where: { id: payload.sub },
          data: { lastActiveAt: new Date() }
        })
      ).catch(() => {});
    }
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = { requireAuth };
