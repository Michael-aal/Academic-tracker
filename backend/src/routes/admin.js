"use strict";

const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const express = require("express");
const rateLimit = require("express-rate-limit");
const { Prisma } = require("@prisma/client");
const { prisma } = require("../prisma");
const { requireAuth } = require("../middleware/auth");
const { requireAdmin } = require("../middleware/admin");
const { cleanString, TERMS } = require("../validation");
const { writeAuditLog } = require("../audit");
const { hasConfiguredProvider } = require("../ai-provider");

const router = express.Router();
router.use(requireAuth, requireAdmin);

const ADMIN_ROLES = ["ADMIN", "DEVELOPER", "DEV"];
const USER_STATUSES = new Set(["ACTIVE", "SUSPENDED"]);
const TRACKS = new Set(["SECONDARY", "HIGHER"]);
const RECOVERY_STATUSES = new Set(["PENDING", "APPROVED", "REJECTED", "USED", "EXPIRED"]);
const ANNOUNCEMENT_CATEGORIES = new Set(["ANNOUNCEMENT", "UPDATE", "MAINTENANCE"]);
const ANNOUNCEMENT_AUDIENCES = new Set(["ALL", "SECONDARY", "HIGHER", "SELECTED"]);
const SEMESTERS = new Set(["Semester 1", "Semester 2"]);
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

const sensitiveWriteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: req => req.userId || req.ip,
  message: { error: "Too many administrative actions. Please wait a few minutes and try again." }
});

const passwordChangeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: req => req.userId || req.ip,
  message: { error: "Too many password change attempts. Please try again later." }
});

const DEFAULT_ACADEMIC_CONFIG = {
  defaultAcademicYear: "2026–2027",
  defaultTerm: "Term 1",
  defaultSemester: "Semester 1",
  secondaryDefaults: { ca1Max: 10, ca2Max: 10, ca3Max: 10, examMax: 70 },
  universityDefaults: { caMax: 30, examMax: 70 }
};

const DEFAULT_ADMIN_PREFS = {
  defaultRangeDays: 30,
  defaultPageSize: 20,
  compactTables: false
};

const SAFE_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  status: true,
  suspendedAt: true,
  suspensionReason: true,
  educationTrack: true,
  institutionName: true,
  programme: true,
  studyLevel: true,
  currentAcademicYear: true,
  currentTerm: true,
  currentSemester: true,
  lastLoginAt: true,
  lastActiveAt: true,
  createdAt: true,
  updatedAt: true
};

function parsePagination(query, defaultSize = 20, maxSize = 100) {
  const pageRaw = Number.parseInt(query.page, 10);
  const sizeRaw = Number.parseInt(query.pageSize, 10);
  const page = Number.isInteger(pageRaw) && pageRaw > 0 ? Math.min(pageRaw, 10000) : 1;
  const pageSize = Number.isInteger(sizeRaw) && sizeRaw > 0 ? Math.min(sizeRaw, maxSize) : defaultSize;
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

function isAdminRole(role) {
  return ADMIN_ROLES.includes(String(role || "").toUpperCase());
}

function issueToken(userId, sessionVersion = 0) {
  return jwt.sign({ sv: sessionVersion }, process.env.JWT_SECRET, {
    subject: userId,
    algorithm: "HS256",
    issuer: "academic-tracker-api",
    audience: "academic-tracker-client",
    expiresIn: "7d"
  });
}

async function getActor(userId) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, role: true, status: true, sessionVersion: true, lastLoginAt: true, lastActiveAt: true, createdAt: true }
  });
}

function buildDailyBuckets(days, timestamps) {
  const buckets = new Map();
  const now = new Date();
  const endUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(endUtc - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    buckets.set(key, 0);
  }
  for (const ts of timestamps) {
    if (!ts) continue;
    const key = new Date(ts).toISOString().slice(0, 10);
    if (buckets.has(key)) buckets.set(key, buckets.get(key) + 1);
  }
  return Array.from(buckets.entries()).map(([date, count]) => ({ date, count }));
}

async function getAcademicConfig() {
  const row = await prisma.platformSetting.findUnique({ where: { key: "academic.defaults" } });
  const stored = row?.value && typeof row.value === "object" ? row.value : {};
  return {
    defaultAcademicYear: typeof stored.defaultAcademicYear === "string" && stored.defaultAcademicYear.trim()
      ? stored.defaultAcademicYear.trim()
      : DEFAULT_ACADEMIC_CONFIG.defaultAcademicYear,
    defaultTerm: TERMS.has(stored.defaultTerm) ? stored.defaultTerm : DEFAULT_ACADEMIC_CONFIG.defaultTerm,
    defaultSemester: SEMESTERS.has(stored.defaultSemester) ? stored.defaultSemester : DEFAULT_ACADEMIC_CONFIG.defaultSemester,
    secondaryDefaults: {
      ...DEFAULT_ACADEMIC_CONFIG.secondaryDefaults,
      ...(stored.secondaryDefaults && typeof stored.secondaryDefaults === "object" ? stored.secondaryDefaults : {})
    },
    universityDefaults: {
      ...DEFAULT_ACADEMIC_CONFIG.universityDefaults,
      ...(stored.universityDefaults && typeof stored.universityDefaults === "object" ? stored.universityDefaults : {})
    },
    updatedAt: row?.updatedAt || null
  };
}

async function resolveAnnouncementRecipients(audience, targetUserIds = [], client = prisma) {
  if (audience === "SELECTED") {
    const ids = [...new Set(
      (Array.isArray(targetUserIds) ? targetUserIds : [])
        .filter(id => typeof id === "string" && id.trim().length > 0)
    )].slice(0, 200);
    if (!ids.length) return { error: "Select at least one valid recipient." };
    const users = await client.user.findMany({
      where: { id: { in: ids }, role: { notIn: ADMIN_ROLES }, status: "ACTIVE" },
      select: { id: true }
    });
    if (users.length !== ids.length) return { error: "One or more selected recipients are invalid." };
    return { recipients: users, normalizedIds: ids };
  }
  const where = { role: { notIn: ADMIN_ROLES }, status: "ACTIVE" };
  if (audience === "SECONDARY") where.educationTrack = "SECONDARY";
  if (audience === "HIGHER") where.educationTrack = "HIGHER";
  const users = await client.user.findMany({ where, select: { id: true } });
  return { recipients: users, normalizedIds: null };
}

/* -------------------------------------------------------------------------- */
/* Backwards-compatible endpoint used by admin-support.html (support.js)       */
/* -------------------------------------------------------------------------- */
router.get("/users", async (_req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      where: { role: { notIn: ADMIN_ROLES } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, name: true, email: true, status: true, createdAt: true,
        supportConversation: {
          select: {
            id: true, status: true, updatedAt: true,
            messages: {
              orderBy: { createdAt: "desc" }, take: 1,
              select: { body: true, senderId: true, createdAt: true }
            }
          }
        }
      }
    });
    const mapped = await Promise.all(users.map(async (user) => {
      const conversation = user.supportConversation;
      const lastMessage = conversation?.messages?.[0] || null;
      const unreadCount = conversation
        ? await prisma.supportMessage.count({
            where: { conversationId: conversation.id, senderId: user.id, readAt: null }
          })
        : 0;
      return {
        id: user.id, name: user.name, email: user.email, accountStatus: user.status,
        createdAt: user.createdAt,
        conversationId: conversation?.id || null,
        status: conversation?.status || "NO CONVERSATION",
        updatedAt: conversation?.updatedAt || null,
        lastMessage: lastMessage ? { body: lastMessage.body, senderId: lastMessage.senderId, createdAt: lastMessage.createdAt } : null,
        unreadCount
      };
    }));
    res.json({ users: mapped });
  } catch (error) { next(error); }
});

/* -------------------------------------------------------------------------- */
/* 1. Overview                                                                 */
/* -------------------------------------------------------------------------- */
router.get("/overview", async (req, res, next) => {
  try {
    const daysRaw = Number.parseInt(req.query.days, 10);
    const days = [7, 14, 30, 90].includes(daysRaw) ? daysRaw : 14;
    const now = Date.now();
    const d7 = new Date(now - 7 * 86400000);
    const d30 = new Date(now - 30 * 86400000);
    const trendStart = new Date(now - days * 86400000);

    const [
      totalUsers,
      activeUsers,
      suspendedUsers,
      newRegistrations7d,
      newRegistrations30d,
      activeLast7d,
      activeLast30d,
      secondaryCount,
      higherCount,
      pendingRecoveries,
      publishedAnnouncements,
      unreadSupportMessages,
      trendRows,
      recentUsers,
      recentAuditLogs
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { status: "ACTIVE" } }),
      prisma.user.count({ where: { status: "SUSPENDED" } }),
      prisma.user.count({ where: { createdAt: { gte: d7 } } }),
      prisma.user.count({ where: { createdAt: { gte: d30 } } }),
      prisma.user.count({ where: { lastActiveAt: { gte: d7 } } }),
      prisma.user.count({ where: { lastActiveAt: { gte: d30 } } }),
      prisma.user.count({ where: { educationTrack: "SECONDARY" } }),
      prisma.user.count({ where: { educationTrack: "HIGHER" } }),
      prisma.passwordRecoveryRequest.count({ where: { status: "PENDING" } }),
      prisma.announcement.count({ where: { status: "PUBLISHED" } }),
      prisma.supportMessage.count({ where: { readAt: null, sender: { role: { notIn: ADMIN_ROLES } } } }),
      prisma.user.findMany({ where: { createdAt: { gte: trendStart } }, select: { createdAt: true } }),
      prisma.user.findMany({ orderBy: { createdAt: "desc" }, take: 6, select: SAFE_USER_SELECT }),
      prisma.adminAuditLog.findMany({ orderBy: { createdAt: "desc" }, take: 8 })
    ]);

    res.json({
      stats: {
        totalUsers,
        activeUsers,
        suspendedUsers,
        newRegistrations7d,
        newRegistrations30d,
        activeLast7d,
        activeLast30d,
        pendingRecoveries,
        publishedAnnouncements,
        unreadSupportMessages
      },
      trackDistribution: { SECONDARY: secondaryCount, HIGHER: higherCount },
      days,
      registrationTrend: buildDailyBuckets(days, trendRows.map(r => r.createdAt)),
      recentUsers,
      recentAuditLogs
    });
  } catch (error) { next(error); }
});

/* -------------------------------------------------------------------------- */
/* 2. User Management                                                          */
/* -------------------------------------------------------------------------- */
router.get("/manage/users", async (req, res, next) => {
  try {
    const { page, pageSize, skip, take } = parsePagination(req.query, 20, 100);
    const q = cleanString(req.query.q, 120);
    const status = String(req.query.status || "ALL").toUpperCase();
    const track = String(req.query.track || "ALL").toUpperCase();
    const role = String(req.query.role || "ALL").toUpperCase();
    const sort = String(req.query.sort || "createdAt_desc");

    const where = {};
    if (USER_STATUSES.has(status)) where.status = status;
    if (TRACKS.has(track)) where.educationTrack = track;
    if (role === "ADMIN") where.role = { in: ADMIN_ROLES };
    else if (role === "USER") where.role = { notIn: ADMIN_ROLES };

    if (q) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { institutionName: { contains: q, mode: "insensitive" } },
        { programme: { contains: q, mode: "insensitive" } }
      ];
    }

    const orderBy = sort === "createdAt_asc"
      ? { createdAt: "asc" }
      : sort === "name_asc"
        ? { name: "asc" }
        : sort === "lastActiveAt_desc"
          ? { lastActiveAt: "desc" }
          : { createdAt: "desc" };

    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        orderBy,
        skip,
        take,
        select: {
          ...SAFE_USER_SELECT,
          _count: { select: { subjects: true, universityCourses: true, aiQuizAttempts: true } }
        }
      })
    ]);

    res.json({
      users,
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) }
    });
  } catch (error) { next(error); }
});

router.get("/manage/users/:id", async (req, res, next) => {
  try {
    const id = cleanString(req.params.id, 64);
    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        ...SAFE_USER_SELECT,
        supportConversation: { select: { id: true, status: true, updatedAt: true } },
        _count: {
          select: {
            subjects: true,
            assessmentScores: true,
            universityCourses: true,
            universityResults: true,
            aiQuizAttempts: true,
            aiUsageRecords: true,
            notifications: true
          }
        }
      }
    });
    if (!user) return res.status(404).json({ error: "User not found." });

    const [recentRecoveries, auditHistory] = await Promise.all([
      prisma.passwordRecoveryRequest.findMany({
        where: { userId: id },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true, requestedEmail: true, status: true, verificationMethod: true,
          adminNote: true, reviewedAt: true, resetTokenExpiresAt: true, usedAt: true, createdAt: true
        }
      }),
      prisma.adminAuditLog.findMany({
        where: { targetType: "USER", targetId: id },
        orderBy: { createdAt: "desc" },
        take: 15
      })
    ]);

    res.json({ user, recentRecoveries, auditHistory });
  } catch (error) { next(error); }
});

router.patch("/manage/users/:id/status", sensitiveWriteLimiter, async (req, res, next) => {
  try {
    const targetId = cleanString(req.params.id, 64);
    const nextStatus = String(req.body?.status || "").toUpperCase();
    const reason = cleanString(req.body?.reason, 500) || null;
    if (!USER_STATUSES.has(nextStatus)) {
      return res.status(400).json({ error: "Status must be ACTIVE or SUSPENDED." });
    }
    if (nextStatus === "SUSPENDED" && targetId === req.userId) {
      return res.status(400).json({ error: "You cannot suspend your own administrator account." });
    }

    const actor = await getActor(req.userId);
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${targetId} FOR UPDATE`;
      const target = await tx.user.findUnique({ where: { id: targetId }, select: SAFE_USER_SELECT });
      if (!target) return { errorStatus: 404, error: "User not found." };
      if (target.status === nextStatus) return { unchanged: true, user: target };

      if (nextStatus === "SUSPENDED" && isAdminRole(target.role)) {
        const activeAdmins = await tx.user.count({
          where: { role: { in: ADMIN_ROLES }, status: "ACTIVE" }
        });
        if (activeAdmins <= 1) {
          return { errorStatus: 409, error: "Cannot suspend the last remaining active administrator." };
        }
      }

      const updateData = nextStatus === "SUSPENDED"
        ? { status: "SUSPENDED", suspendedAt: new Date(), suspensionReason: reason, sessionVersion: { increment: 1 } }
        : { status: "ACTIVE", suspendedAt: null, suspensionReason: null };

      const updated = await tx.user.update({ where: { id: targetId }, data: updateData, select: SAFE_USER_SELECT });

      await writeAuditLog(tx, {
        actor,
        action: nextStatus === "SUSPENDED" ? "USER_SUSPENDED" : "USER_ACTIVATED",
        targetType: "USER",
        targetId: updated.id,
        summary: nextStatus === "SUSPENDED"
          ? `Suspended account ${updated.email}${reason ? `: ${reason}` : "."}`
          : `Reactivated account ${updated.email}.`,
        metadata: { previousStatus: target.status, nextStatus, reason, sessionsRevoked: nextStatus === "SUSPENDED" }
      });

      return { user: updated };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (result.errorStatus) return res.status(result.errorStatus).json({ error: result.error });
    return res.json({ ok: true, user: result.user, unchanged: Boolean(result.unchanged) });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return res.status(409).json({ error: "Account status update conflicted with another change. Please retry." });
    }
    next(error);
  }
});

/* -------------------------------------------------------------------------- */
/* 3. Password Recovery (Admin-assisted, no external email API)                */
/* -------------------------------------------------------------------------- */
router.get("/recovery-requests", async (req, res, next) => {
  try {
    const { page, pageSize, skip, take } = parsePagination(req.query, 20, 100);
    const status = String(req.query.status || "ALL").toUpperCase();
    const where = {};
    if (RECOVERY_STATUSES.has(status)) where.status = status;

    const [total, pendingCount, rows] = await Promise.all([
      prisma.passwordRecoveryRequest.count({ where }),
      prisma.passwordRecoveryRequest.count({ where: { status: "PENDING" } }),
      prisma.passwordRecoveryRequest.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take,
        select: {
          id: true,
          requestedEmail: true,
          status: true,
          requesterNote: true,
          verificationMethod: true,
          adminNote: true,
          reviewedAt: true,
          resetTokenExpiresAt: true,
          usedAt: true,
          createdAt: true,
          updatedAt: true,
          user: { select: { id: true, name: true, email: true, role: true, status: true, educationTrack: true, createdAt: true } },
          reviewedBy: { select: { id: true, name: true, email: true } }
        }
      })
    ]);

    res.json({
      requests: rows,
      pendingCount,
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) }
    });
  } catch (error) { next(error); }
});

router.post("/recovery-requests/:id/approve", sensitiveWriteLimiter, async (req, res, next) => {
  try {
    const id = cleanString(req.params.id, 64);
    const verificationConfirmed = req.body?.verificationConfirmed === true;
    const verificationMethod = cleanString(req.body?.verificationMethod, 80);
    const adminNote = cleanString(req.body?.adminNote, 500) || null;

    if (!verificationConfirmed) {
      return res.status(400).json({ error: "Confirm that you verified the requester's identity before approving." });
    }
    if (verificationMethod.length < 3) {
      return res.status(400).json({ error: "Specify how identity was verified (for example: in-person ID check or verified school phone)." });
    }

    const actor = await getActor(req.userId);
    const rawToken = crypto.randomBytes(32).toString("base64url");
    const tokenHash = crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

    const outcome = await prisma.$transaction(async tx => {
      const existing = await tx.passwordRecoveryRequest.findUnique({
        where: { id },
        include: { user: { select: { id: true, name: true, email: true, status: true } } }
      });
      if (!existing) return { errorStatus: 404, error: "Recovery request not found." };
      if (existing.status !== "PENDING") {
        return { errorStatus: 409, error: `This request is already ${existing.status.toLowerCase()}.` };
      }
      if (!existing.userId || !existing.user) {
        return { errorStatus: 400, error: "No matching registered account exists for this recovery request. Reject it instead." };
      }
      if (existing.user.status === "SUSPENDED") {
        return { errorStatus: 409, error: "Reactivate this suspended account before issuing a password reset link." };
      }

      // Invalidate any previously approved unused tokens for the same user.
      await tx.passwordRecoveryRequest.updateMany({
        where: { userId: existing.userId, status: "APPROVED", usedAt: null, id: { not: id } },
        data: { status: "EXPIRED", resetTokenHash: null }
      });

      const updated = await tx.passwordRecoveryRequest.update({
        where: { id },
        data: {
          status: "APPROVED",
          verificationMethod,
          adminNote,
          reviewedById: req.userId,
          reviewedAt: new Date(),
          resetTokenHash: tokenHash,
          resetTokenExpiresAt: expiresAt
        },
        select: {
          id: true, requestedEmail: true, status: true, verificationMethod: true,
          adminNote: true, reviewedAt: true, resetTokenExpiresAt: true, createdAt: true,
          user: { select: { id: true, name: true, email: true, status: true } },
          reviewedBy: { select: { id: true, name: true, email: true } }
        }
      });

      await writeAuditLog(tx, {
        actor,
        action: "PASSWORD_RECOVERY_APPROVED",
        targetType: "RECOVERY_REQUEST",
        targetId: updated.id,
        summary: `Approved password recovery for ${existing.user.email} (${verificationMethod}).`,
        metadata: { userId: existing.user.id, verificationMethod, expiresAt: expiresAt.toISOString() }
      });

      return { request: updated };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (outcome.errorStatus) return res.status(outcome.errorStatus).json({ error: outcome.error });

    res.set("Cache-Control", "no-store");
    return res.json({
      ok: true,
      request: outcome.request,
      // Returned exactly once; only its SHA-256 hash is stored in PostgreSQL.
      resetToken: rawToken,
      resetPath: `reset-password.html#token=${rawToken}`,
      expiresAt: expiresAt.toISOString()
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return res.status(409).json({ error: "Recovery approval conflicted with another request. Please retry." });
    }
    next(error);
  }
});

router.post("/recovery-requests/:id/reject", sensitiveWriteLimiter, async (req, res, next) => {
  try {
    const id = cleanString(req.params.id, 64);
    const adminNote = cleanString(req.body?.adminNote, 500) || null;
    const actor = await getActor(req.userId);

    const outcome = await prisma.$transaction(async tx => {
      const existing = await tx.passwordRecoveryRequest.findUnique({ where: { id } });
      if (!existing) return { errorStatus: 404, error: "Recovery request not found." };
      if (existing.status !== "PENDING") {
        return { errorStatus: 409, error: `This request is already ${existing.status.toLowerCase()}.` };
      }
      const updated = await tx.passwordRecoveryRequest.update({
        where: { id },
        data: {
          status: "REJECTED",
          adminNote,
          reviewedById: req.userId,
          reviewedAt: new Date(),
          resetTokenHash: null,
          resetTokenExpiresAt: null
        },
        select: {
          id: true, requestedEmail: true, status: true, adminNote: true,
          reviewedAt: true, createdAt: true,
          reviewedBy: { select: { id: true, name: true, email: true } }
        }
      });

      await writeAuditLog(tx, {
        actor,
        action: "PASSWORD_RECOVERY_REJECTED",
        targetType: "RECOVERY_REQUEST",
        targetId: updated.id,
        summary: `Rejected password recovery request for ${existing.requestedEmail}.`,
        metadata: { userId: existing.userId || null, adminNote }
      });

      return { request: updated };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (outcome.errorStatus) return res.status(outcome.errorStatus).json({ error: outcome.error });
    return res.json({ ok: true, request: outcome.request });
  } catch (error) { next(error); }
});

/* -------------------------------------------------------------------------- */
/* 4. Academic Management (Read-only records overview + defaults config)       */
/* -------------------------------------------------------------------------- */
router.get("/academics", async (req, res, next) => {
  try {
    const q = cleanString(req.query.q, 100);
    const { page, pageSize, skip, take } = parsePagination(req.query, 15, 50);

    const subjectWhere = q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { user: { name: { contains: q, mode: "insensitive" } } },
            { user: { email: { contains: q, mode: "insensitive" } } }
          ]
        }
      : {};

    const [
      config,
      totalSubjects,
      totalScores,
      totalCourses,
      totalUniversityResults,
      totalQuizAttempts,
      targetAgg,
      subjects,
      subjectsCount,
      termSessions,
      semesterSessions,
      userRecords
    ] = await Promise.all([
      getAcademicConfig(),
      prisma.subject.count(),
      prisma.assessmentScore.count(),
      prisma.universityCourse.count(),
      prisma.universityCourseResult.count(),
      prisma.aiQuizAttempt.count(),
      prisma.subject.aggregate({ _avg: { targetPercentage: true } }),
      prisma.subject.findMany({
        where: subjectWhere,
        orderBy: { updatedAt: "desc" },
        skip,
        take,
        select: {
          id: true,
          name: true,
          targetPercentage: true,
          createdAt: true,
          updatedAt: true,
          user: { select: { id: true, name: true, email: true, educationTrack: true } },
          _count: { select: { assessmentScores: true } }
        }
      }),
      prisma.subject.count({ where: subjectWhere }),
      prisma.assessmentScore.groupBy({
        by: ["academicYear", "term"],
        _count: { _all: true },
        orderBy: [{ academicYear: "desc" }, { term: "asc" }],
        take: 24
      }),
      prisma.universityCourseResult.groupBy({
        by: ["academicYear", "semester"],
        _count: { _all: true },
        orderBy: [{ academicYear: "desc" }, { semester: "asc" }],
        take: 24
      }),
      prisma.user.findMany({
        where: { role: { notIn: ADMIN_ROLES } },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true, name: true, email: true, educationTrack: true,
          currentAcademicYear: true, currentTerm: true, currentSemester: true,
          _count: { select: { subjects: true, assessmentScores: true, universityCourses: true, universityResults: true, aiQuizAttempts: true } }
        }
      })
    ]);

    res.json({
      config,
      summary: {
        totalSubjects,
        totalScores,
        totalCourses,
        totalUniversityResults,
        totalQuizAttempts,
        averageSubjectTarget: targetAgg._avg.targetPercentage !== null ? Math.round(targetAgg._avg.targetPercentage * 10) / 10 : null
      },
      subjects,
      subjectsPagination: { page, pageSize, total: subjectsCount, totalPages: Math.max(1, Math.ceil(subjectsCount / pageSize)) },
      sessions: {
        secondary: termSessions.map(s => ({ academicYear: s.academicYear, period: s.term, records: s._count._all })),
        higher: semesterSessions.map(s => ({ academicYear: s.academicYear, period: s.semester, records: s._count._all }))
      },
      userRecords
    });
  } catch (error) { next(error); }
});

router.patch("/academics/config", sensitiveWriteLimiter, async (req, res, next) => {
  try {
    const defaultAcademicYear = cleanString(req.body?.defaultAcademicYear, 30);
    const defaultTerm = cleanString(req.body?.defaultTerm, 20);
    const defaultSemester = cleanString(req.body?.defaultSemester, 20);
    const sec = req.body?.secondaryDefaults || {};
    const uni = req.body?.universityDefaults || {};

    if (!defaultAcademicYear) return res.status(400).json({ error: "Default academic year is required." });
    if (!TERMS.has(defaultTerm)) return res.status(400).json({ error: "Choose Term 1, Term 2, or Term 3." });
    if (!SEMESTERS.has(defaultSemester)) return res.status(400).json({ error: "Choose Semester 1 or Semester 2." });

    const parseMax = (val, label) => {
      const n = Number(val);
      if (!Number.isFinite(n) || n <= 0 || n > 100) return { error: `${label} must be between 1 and 100.` };
      return { value: Math.round(n * 100) / 100 };
    };

    const ca1Max = parseMax(sec.ca1Max, "CA1 max");
    const ca2Max = parseMax(sec.ca2Max, "CA2 max");
    const ca3Max = parseMax(sec.ca3Max, "CA3 max");
    const examMax = parseMax(sec.examMax, "Secondary exam max");
    const uCaMax = parseMax(uni.caMax, "University CA max");
    const uExamMax = parseMax(uni.examMax, "University exam max");
    for (const check of [ca1Max, ca2Max, ca3Max, examMax, uCaMax, uExamMax]) {
      if (check.error) return res.status(400).json({ error: check.error });
    }

    const value = {
      defaultAcademicYear,
      defaultTerm,
      defaultSemester,
      secondaryDefaults: { ca1Max: ca1Max.value, ca2Max: ca2Max.value, ca3Max: ca3Max.value, examMax: examMax.value },
      universityDefaults: { caMax: uCaMax.value, examMax: uExamMax.value }
    };

    const actor = await getActor(req.userId);
    const saved = await prisma.platformSetting.upsert({
      where: { key: "academic.defaults" },
      create: { key: "academic.defaults", value, updatedById: req.userId },
      update: { value, updatedById: req.userId }
    });

    await writeAuditLog(prisma, {
      actor,
      action: "ACADEMIC_CONFIG_UPDATED",
      targetType: "SETTING",
      targetId: "academic.defaults",
      summary: `Updated academic defaults (${defaultAcademicYear}, ${defaultTerm}, ${defaultSemester}).`,
      metadata: value
    });

    res.json({ ok: true, config: { ...value, updatedAt: saved.updatedAt } });
  } catch (error) { next(error); }
});

/* -------------------------------------------------------------------------- */
/* 5. Reports & Analytics                                                      */
/* -------------------------------------------------------------------------- */
router.get("/analytics", async (req, res, next) => {
  try {
    const daysRaw = Number.parseInt(req.query.days, 10);
    const days = [7, 30, 90].includes(daysRaw) ? daysRaw : 30;
    const since = new Date(Date.now() - days * 86400000);

    const [
      regRows,
      activeRows,
      statusGroups,
      trackGroups,
      scoresInWindow,
      resultsInWindow,
      quizzesInWindow,
      aiInWindow,
      aiActionGroups,
      supportStatusGroups
    ] = await Promise.all([
      prisma.user.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true } }),
      prisma.user.findMany({ where: { lastActiveAt: { gte: since } }, select: { lastActiveAt: true } }),
      prisma.user.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.user.groupBy({ by: ["educationTrack"], _count: { _all: true } }),
      prisma.assessmentScore.count({ where: { updatedAt: { gte: since } } }),
      prisma.universityCourseResult.count({ where: { updatedAt: { gte: since } } }),
      prisma.aiQuizAttempt.count({ where: { createdAt: { gte: since } } }),
      prisma.aiUsageRecord.count({ where: { createdAt: { gte: since } } }),
      prisma.aiUsageRecord.groupBy({ by: ["action"], where: { createdAt: { gte: since } }, _count: { _all: true } }),
      prisma.supportConversation.groupBy({ by: ["status"], _count: { _all: true } })
    ]);

    res.json({
      days,
      registrationsSeries: buildDailyBuckets(days, regRows.map(r => r.createdAt)),
      activeUsersSeries: buildDailyBuckets(days, activeRows.map(r => r.lastActiveAt)),
      statusDistribution: statusGroups.map(g => ({ status: g.status, count: g._count._all })),
      trackDistribution: trackGroups.map(g => ({ track: g.educationTrack, count: g._count._all })),
      academicActivity: {
        assessmentScoresUpdated: scoresInWindow,
        universityResultsUpdated: resultsInWindow,
        quizAttemptsCreated: quizzesInWindow,
        aiRequestsRecorded: aiInWindow
      },
      aiActions: aiActionGroups.map(g => ({ action: g.action, count: g._count._all })).sort((a, b) => b.count - a.count),
      supportBreakdown: supportStatusGroups.map(g => ({ status: g.status, count: g._count._all }))
    });
  } catch (error) { next(error); }
});

/* -------------------------------------------------------------------------- */
/* 6. Announcements (backed by existing Notification model, non-destructive)   */
/* -------------------------------------------------------------------------- */
router.get("/announcements", async (_req, res, next) => {
  try {
    const announcements = await prisma.announcement.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { createdBy: { select: { id: true, name: true, email: true } } }
    });
    res.json({ announcements });
  } catch (error) { next(error); }
});

router.post("/announcements", sensitiveWriteLimiter, async (req, res, next) => {
  try {
    const title = cleanString(req.body?.title, 120);
    const body = cleanString(req.body?.body, 4000);
    const category = String(req.body?.category || "ANNOUNCEMENT").toUpperCase();
    const audience = String(req.body?.audience || "ALL").toUpperCase();
    const targetUserIds = req.body?.targetUserIds;

    if (title.length < 3) return res.status(400).json({ error: "Title must be between 3 and 120 characters." });
    if (body.length < 3) return res.status(400).json({ error: "Message must be between 3 and 4,000 characters." });
    if (!ANNOUNCEMENT_CATEGORIES.has(category)) return res.status(400).json({ error: "Choose announcement, update, or maintenance." });
    if (!ANNOUNCEMENT_AUDIENCES.has(audience)) return res.status(400).json({ error: "Choose a valid audience." });

    let normalizedIds = null;
    if (audience === "SELECTED") {
      const check = await resolveAnnouncementRecipients(audience, targetUserIds);
      if (check.error) return res.status(400).json({ error: check.error });
      normalizedIds = check.normalizedIds;
    }

    const actor = await getActor(req.userId);
    const announcement = await prisma.announcement.create({
      data: { title, body, category, audience, targetUserIds: normalizedIds, status: "DRAFT", createdById: req.userId },
      include: { createdBy: { select: { id: true, name: true, email: true } } }
    });

    await writeAuditLog(prisma, {
      actor,
      action: "ANNOUNCEMENT_CREATED",
      targetType: "ANNOUNCEMENT",
      targetId: announcement.id,
      summary: `Created announcement draft "${title}".`,
      metadata: { category, audience }
    });

    res.status(201).json({ announcement });
  } catch (error) { next(error); }
});

router.patch("/announcements/:id", sensitiveWriteLimiter, async (req, res, next) => {
  try {
    const id = cleanString(req.params.id, 64);
    const existing = await prisma.announcement.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: "Announcement not found." });

    const data = {};
    if (req.body?.title !== undefined) {
      const title = cleanString(req.body.title, 120);
      if (title.length < 3) return res.status(400).json({ error: "Title must be between 3 and 120 characters." });
      data.title = title;
    }
    if (req.body?.body !== undefined) {
      const body = cleanString(req.body.body, 4000);
      if (body.length < 3) return res.status(400).json({ error: "Message must be between 3 and 4,000 characters." });
      data.body = body;
    }
    if (req.body?.category !== undefined) {
      const category = String(req.body.category).toUpperCase();
      if (!ANNOUNCEMENT_CATEGORIES.has(category)) return res.status(400).json({ error: "Invalid category." });
      data.category = category;
    }
    if (req.body?.audience !== undefined) {
      const audience = String(req.body.audience).toUpperCase();
      if (!ANNOUNCEMENT_AUDIENCES.has(audience)) return res.status(400).json({ error: "Invalid audience." });
      data.audience = audience;
      if (audience === "SELECTED") {
        const check = await resolveAnnouncementRecipients(audience, req.body?.targetUserIds);
        if (check.error) return res.status(400).json({ error: check.error });
        data.targetUserIds = check.normalizedIds;
      } else {
        data.targetUserIds = null;
      }
    }
    if (!Object.keys(data).length) return res.status(400).json({ error: "No valid announcement fields supplied." });

    const actor = await getActor(req.userId);
    const updated = await prisma.announcement.update({
      where: { id },
      data,
      include: { createdBy: { select: { id: true, name: true, email: true } } }
    });

    await writeAuditLog(prisma, {
      actor,
      action: "ANNOUNCEMENT_UPDATED",
      targetType: "ANNOUNCEMENT",
      targetId: updated.id,
      summary: `Updated announcement "${updated.title}".`,
      metadata: { category: updated.category, audience: updated.audience, status: updated.status }
    });

    res.json({ announcement: updated });
  } catch (error) { next(error); }
});

router.post("/announcements/:id/publish", sensitiveWriteLimiter, async (req, res, next) => {
  try {
    const id = cleanString(req.params.id, 64);
    const actor = await getActor(req.userId);

    // Lock and re-read the announcement inside one transaction. This prevents
    // concurrent publish requests from creating duplicate notification rows.
    const outcome = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "announcements" WHERE "id" = ${id} FOR UPDATE`;
      const existing = await tx.announcement.findUnique({ where: { id } });
      if (!existing) return { errorStatus: 404, error: "Announcement not found." };
      if (existing.status === "PUBLISHED") {
        return { alreadyPublished: true, announcement: existing };
      }

      const resolved = await resolveAnnouncementRecipients(existing.audience, existing.targetUserIds, tx);
      if (resolved.error) return { errorStatus: 400, error: resolved.error };
      if (!resolved.recipients.length) {
        return { errorStatus: 400, error: "No eligible recipients match the selected audience." };
      }

      const alreadySent = existing.publishedAt !== null;
      let sent = existing.recipientCount;
      if (!alreadySent) {
        sent = 0;
        for (let i = 0; i < resolved.recipients.length; i += 500) {
          const batch = resolved.recipients.slice(i, i + 500);
          const created = await tx.notification.createMany({
            data: batch.map(user => ({
              userId: user.id,
              createdById: req.userId,
              title: existing.title,
              body: existing.body,
              category: existing.category,
              metadata: { audience: existing.audience, announcementId: existing.id }
            }))
          });
          sent += created.count;
        }
      }

      const updated = await tx.announcement.update({
        where: { id },
        data: {
          status: "PUBLISHED",
          publishedAt: existing.publishedAt || new Date(),
          unpublishedAt: null,
          recipientCount: sent
        },
        include: { createdBy: { select: { id: true, name: true, email: true } } }
      });

      await writeAuditLog(tx, {
        actor,
        action: "ANNOUNCEMENT_PUBLISHED",
        targetType: "ANNOUNCEMENT",
        targetId: updated.id,
        summary: `${alreadySent ? "Republished" : "Published"} announcement "${updated.title}" (${sent} recipients).`,
        metadata: {
          audience: updated.audience,
          category: updated.category,
          recipientCount: sent,
          republished: alreadySent
        }
      });

      return { announcement: updated };
    }, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 5000,
      timeout: 30000
    });

    if (outcome.errorStatus) return res.status(outcome.errorStatus).json({ error: outcome.error });
    if (outcome.alreadyPublished) {
      return res.status(409).json({ error: "This announcement is already published." });
    }
    return res.json({ ok: true, announcement: outcome.announcement });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return res.status(409).json({ error: "Publishing conflicted with another update. Please refresh and retry." });
    }
    next(error);
  }
});

router.post("/announcements/:id/unpublish", sensitiveWriteLimiter, async (req, res, next) => {
  try {
    const id = cleanString(req.params.id, 64);
    const existing = await prisma.announcement.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: "Announcement not found." });
    if (existing.status !== "PUBLISHED") return res.status(409).json({ error: "Only published announcements can be unpublished." });

    const actor = await getActor(req.userId);
    const updated = await prisma.announcement.update({
      where: { id },
      data: { status: "UNPUBLISHED", unpublishedAt: new Date() },
      include: { createdBy: { select: { id: true, name: true, email: true } } }
    });

    await writeAuditLog(prisma, {
      actor,
      action: "ANNOUNCEMENT_UNPUBLISHED",
      targetType: "ANNOUNCEMENT",
      targetId: updated.id,
      summary: `Unpublished announcement "${updated.title}" (historical notification rows preserved).`,
      metadata: { audience: updated.audience, recipientCount: updated.recipientCount }
    });

    res.json({ ok: true, announcement: updated });
  } catch (error) { next(error); }
});

/* -------------------------------------------------------------------------- */
/* 7. Audit Logs (Strictly append-only / read-only)                            */
/* -------------------------------------------------------------------------- */
router.get("/audit-logs", async (req, res, next) => {
  try {
    const { page, pageSize, skip, take } = parsePagination(req.query, 30, 100);
    const action = cleanString(req.query.action, 60).toUpperCase();
    const targetType = cleanString(req.query.targetType, 40).toUpperCase();
    const q = cleanString(req.query.q, 120);

    const where = {};
    if (action && action !== "ALL") where.action = action;
    if (targetType && targetType !== "ALL") where.targetType = targetType;
    if (q) {
      where.OR = [
        { summary: { contains: q, mode: "insensitive" } },
        { actorEmail: { contains: q, mode: "insensitive" } },
        { targetId: { contains: q, mode: "insensitive" } }
      ];
    }

    const [total, logs, actions] = await Promise.all([
      prisma.adminAuditLog.count({ where }),
      prisma.adminAuditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
      prisma.adminAuditLog.findMany({ distinct: ["action"], select: { action: true }, orderBy: { action: "asc" } })
    ]);

    res.json({
      logs,
      availableActions: actions.map(a => a.action),
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) }
    });
  } catch (error) { next(error); }
});

/* -------------------------------------------------------------------------- */
/* 8. Settings (Profile, Password, Session, Preferences — NO secrets)          */
/* -------------------------------------------------------------------------- */
router.get("/settings", async (req, res, next) => {
  try {
    const actor = await getActor(req.userId);
    if (!actor) return res.status(404).json({ error: "Administrator account not found." });
    const prefKey = `admin.preferences.${req.userId}`;
    const prefRow = await prisma.platformSetting.findUnique({ where: { key: prefKey } });
    const storedPreferences = prefRow?.value && typeof prefRow.value === "object" ? prefRow.value : {};
    const preferences = {
      defaultRangeDays: [7, 14, 30, 90].includes(Number(storedPreferences.defaultRangeDays))
        ? Number(storedPreferences.defaultRangeDays)
        : DEFAULT_ADMIN_PREFS.defaultRangeDays,
      defaultPageSize: [10, 20, 50, 100].includes(Number(storedPreferences.defaultPageSize))
        ? Number(storedPreferences.defaultPageSize)
        : DEFAULT_ADMIN_PREFS.defaultPageSize,
      compactTables: storedPreferences.compactTables === true
    };
    res.json({
      profile: {
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        status: actor.status,
        lastLoginAt: actor.lastLoginAt,
        lastActiveAt: actor.lastActiveAt,
        createdAt: actor.createdAt
      },
      session: {
        sessionVersion: actor.sessionVersion,
        tokenExpiresAt: req.tokenExp ? new Date(req.tokenExp * 1000).toISOString() : null
      },
      preferences,
      runtime: {
        environment: process.env.NODE_ENV || "development",
        aiProviderConfigured: hasConfiguredProvider(),
        databaseStatus: "connected"
      }
    });
  } catch (error) { next(error); }
});

router.patch("/settings/profile", sensitiveWriteLimiter, async (req, res, next) => {
  try {
    const name = cleanString(req.body?.name, 80);
    if (name.length < 2) return res.status(400).json({ error: "Display name must be at least 2 characters." });
    const updated = await prisma.user.update({
      where: { id: req.userId },
      data: { name },
      select: { id: true, name: true, email: true, role: true, status: true, lastLoginAt: true, lastActiveAt: true, createdAt: true }
    });
    await writeAuditLog(prisma, {
      actor: updated,
      action: "ADMIN_PROFILE_UPDATED",
      targetType: "USER",
      targetId: updated.id,
      summary: `Updated administrator display name to "${name}".`
    });
    res.json({ ok: true, profile: updated });
  } catch (error) { next(error); }
});

router.patch("/settings/preferences", sensitiveWriteLimiter, async (req, res, next) => {
  try {
    const defaultRangeDays = [7, 14, 30, 90].includes(Number(req.body?.defaultRangeDays)) ? Number(req.body.defaultRangeDays) : 30;
    const defaultPageSize = [10, 20, 50, 100].includes(Number(req.body?.defaultPageSize)) ? Number(req.body.defaultPageSize) : 20;
    const compactTables = req.body?.compactTables === true;
    const preferences = { defaultRangeDays, defaultPageSize, compactTables };
    const actor = await getActor(req.userId);
    const key = `admin.preferences.${req.userId}`;
    await prisma.platformSetting.upsert({
      where: { key },
      create: { key, value: preferences, updatedById: req.userId },
      update: { value: preferences, updatedById: req.userId }
    });
    await writeAuditLog(prisma, {
      actor,
      action: "ADMIN_PREFERENCES_UPDATED",
      targetType: "SETTING",
      targetId: key,
      summary: "Updated administrator dashboard preferences.",
      metadata: preferences
    });
    res.json({ ok: true, preferences });
  } catch (error) { next(error); }
});

router.post("/settings/password", passwordChangeLimiter, async (req, res, next) => {
  try {
    const currentPassword = req.body?.currentPassword;
    const newPassword = req.body?.newPassword;
    if (typeof currentPassword !== "string" || !currentPassword) {
      return res.status(400).json({ error: "Enter your current password." });
    }
    if (typeof newPassword !== "string" || newPassword.length < 10 || Buffer.byteLength(newPassword, "utf8") > 72) {
      return res.status(400).json({ error: "New password must be at least 10 characters and no more than 72 UTF-8 bytes." });
    }
    if (currentPassword === newPassword) {
      return res.status(400).json({ error: "Choose a new password different from your current password." });
    }

    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user) return res.status(404).json({ error: "Administrator account not found." });
    const matches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!matches) return res.status(401).json({ error: "Your current password is incorrect." });

    const passwordHash = await bcrypt.hash(newPassword, 12);
    const updated = await prisma.$transaction(async tx => {
      const saved = await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, sessionVersion: { increment: 1 } },
        select: { id: true, name: true, email: true, role: true, sessionVersion: true }
      });
      await writeAuditLog(tx, {
        actor: saved,
        action: "ADMIN_PASSWORD_CHANGED",
        targetType: "USER",
        targetId: saved.id,
        summary: "Administrator changed account password; all prior sessions were revoked."
      });
      return saved;
    });

    res.set("Cache-Control", "no-store");
    return res.json({
      ok: true,
      token: issueToken(updated.id, updated.sessionVersion),
      sessionVersion: updated.sessionVersion,
      message: "Password updated. All other sessions have been signed out."
    });
  } catch (error) { next(error); }
});

module.exports = router;
