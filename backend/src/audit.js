"use strict";

const SENSITIVE_KEY_RE = /password|passhash|secret|token|hash|authorization|cookie|pin|apikey|api_key|privatekey/i;

function clampString(value, max = 500) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

function sanitizeAuditMetadata(value, depth = 0) {
  if (value === null || value === undefined) return null;
  if (depth > 4) return "[truncated]";
  if (typeof value === "string") return value.slice(0, 300);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value.slice(0, 25).map(item => sanitizeAuditMetadata(item, depth + 1));
  }
  if (typeof value === "object") {
    const out = {};
    for (const [key, entry] of Object.entries(value)) {
      if (SENSITIVE_KEY_RE.test(key)) continue;
      out[key.slice(0, 60)] = sanitizeAuditMetadata(entry, depth + 1);
    }
    return out;
  }
  return String(value).slice(0, 200);
}

/**
 * Append an immutable record to admin_audit_logs.
 * Pass a Prisma transaction client (`tx`) when logging inside a transaction so
 * the audit record commits atomically with the underlying mutation.
 */
async function writeAuditLog(client, {
  actor = null,
  action,
  targetType,
  targetId = "",
  summary,
  metadata = null
}) {
  const actorId = actor?.id ? String(actor.id) : null;
  const actorEmail = clampString(actor?.email || "system@study-tracer.local", 254).toLowerCase() || "system@study-tracer.local";
  const actorRole = clampString(actor?.role || "SYSTEM", 20).toUpperCase() || "SYSTEM";
  const safeAction = clampString(String(action || "").toUpperCase(), 60);
  const safeTargetType = clampString(String(targetType || "").toUpperCase(), 40);
  const safeTargetId = clampString(String(targetId || ""), 120);
  const safeSummary = clampString(summary || safeAction, 500);
  const safeMetadata = metadata ? sanitizeAuditMetadata(metadata) : undefined;

  return client.adminAuditLog.create({
    data: {
      actorId,
      actorEmail,
      actorRole,
      action: safeAction,
      targetType: safeTargetType,
      targetId: safeTargetId,
      summary: safeSummary,
      ...(safeMetadata !== undefined ? { metadata: safeMetadata } : {})
    }
  });
}

module.exports = { writeAuditLog, sanitizeAuditMetadata };
