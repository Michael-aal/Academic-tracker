"use strict";
const express = require("express");
const rateLimit = require("express-rate-limit");
const { requireAuth } = require("../middleware/auth");
const { requireAdmin } = require("../middleware/admin");
const { prisma } = require("../prisma");
const { writeAuditLog } = require("../audit");

const router = express.Router();
const announcementLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many announcements. Please wait before publishing another." } });
const CATEGORIES = new Set(["ANNOUNCEMENT", "UPDATE", "MAINTENANCE"]);

router.use(requireAuth);

async function getUnpublishedAnnouncementIds() {
  if (!prisma.announcement?.findMany) return new Set();
  const rows = await prisma.announcement.findMany({
    where: { status: "UNPUBLISHED" },
    select: { id: true }
  });
  return new Set(rows.map(row => row.id));
}

router.get("/", async (req, res, next) => {
  try {
    const requestedLimit = Number.parseInt(req.query.limit, 10);
    const limit = Number.isInteger(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 40;
    const before = typeof req.query.before === "string" ? new Date(req.query.before) : null;
    const where = { userId: req.userId };
    const context = typeof req.query.context === "string" ? req.query.context : "";
    if (context === "preproom") where.category = "SOCIAL";
    else if (context === "tracker") where.category = { notIn: ["SOCIAL", "PAYMENT", "SUBSCRIPTION", "AI_CREDITS"] };
    if (req.query.unread === "true") where.readAt = null;
    if (before && !Number.isNaN(before.getTime())) where.createdAt = { lt: before };
    const unreadWhere = { userId: req.userId, readAt: null };
    if (context === "preproom") unreadWhere.category = "SOCIAL";
    else if (context === "tracker") unreadWhere.category = { notIn: ["SOCIAL", "PAYMENT", "SUBSCRIPTION", "AI_CREDITS"] };

    const [notifications, unpublishedIds] = await Promise.all([
      prisma.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: limit }),
      getUnpublishedAnnouncementIds()
    ]);

    const visible = unpublishedIds.size
      ? notifications.filter(item => !unpublishedIds.has(item.metadata?.announcementId))
      : notifications;

    let unreadCount;
    if (unpublishedIds.size) {
      const unreadRows = await prisma.notification.findMany({
        where: unreadWhere,
        select: { id: true, metadata: true }
      });
      unreadCount = unreadRows.filter(item => !unpublishedIds.has(item.metadata?.announcementId)).length;
    } else {
      unreadCount = await prisma.notification.count({ where: unreadWhere });
    }

    const safeNotifications = visible.map(notification => {
      const { userId, createdById, ...safeNotification } = notification;
      const metadata = safeNotification.metadata && typeof safeNotification.metadata === "object" ? { ...safeNotification.metadata } : {};
      delete metadata.userId;
      delete metadata.requesterId;
      return { ...safeNotification, metadata };
    });
    res.json({ notifications: safeNotifications, unreadCount });
  } catch (error) { next(error); }
});

router.patch("/:id/read", async (req, res, next) => {
  try {
    const id = typeof req.params.id === "string" ? req.params.id : "";
    const result = await prisma.notification.updateMany({
      where: { id, userId: req.userId, readAt: null },
      data: { readAt: new Date() }
    });
    if (!result.count) {
      const existing = await prisma.notification.findFirst({ where: { id, userId: req.userId }, select: { id: true, readAt: true } });
      if (!existing) return res.status(404).json({ error: "Notification not found." });
    }
    res.json({ ok: true });
  } catch (error) { next(error); }
});

router.post("/read-all", async (req, res, next) => {
  try {
    const where = { userId: req.userId, readAt: null };
    const context = typeof req.body?.context === "string" ? req.body.context : "";
    if (context === "preproom") where.category = "SOCIAL";
    else if (context === "tracker") where.category = { notIn: ["SOCIAL", "PAYMENT", "SUBSCRIPTION", "AI_CREDITS"] };
    const result = await prisma.notification.updateMany({
      where,
      data: { readAt: new Date() }
    });
    res.json({ ok: true, markedRead: result.count });
  } catch (error) { next(error); }
});

// Only the existing server-verified ADMIN role can publish announcements.
router.post("/admin/send", announcementLimiter, requireAdmin, async (req, res, next) => {
  try {
    const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
    const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
    const category = typeof req.body?.category === "string" ? req.body.category.toUpperCase() : "ANNOUNCEMENT";
    const audience = req.body?.audience === "SELECTED" ? "SELECTED" : "ALL";
    const userIds = Array.isArray(req.body?.userIds) ? [...new Set(req.body.userIds.filter(id => typeof id === "string" && id.length > 0))].slice(0, 100) : [];

    if (title.length < 3 || title.length > 120) return res.status(400).json({ error: "Title must be between 3 and 120 characters." });
    if (body.length < 3 || body.length > 4000) return res.status(400).json({ error: "Message must be between 3 and 4,000 characters." });
    if (!CATEGORIES.has(category)) {
      return res.status(400).json({ error: "Choose an announcement, update, or maintenance category." });
    }
    if (audience === "SELECTED" && !userIds.length) return res.status(400).json({ error: "Select at least one recipient." });

    const recipients = await prisma.user.findMany({
      where: audience === "ALL"
        ? { role: { notIn: ["ADMIN", "DEVELOPER", "DEV"] }, status: "ACTIVE" }
        : { id: { in: userIds }, role: { notIn: ["ADMIN", "DEVELOPER", "DEV"] } },
      select: { id: true }
    });
    if (audience === "SELECTED" && recipients.length !== userIds.length) {
      return res.status(400).json({ error: "One or more selected recipients are invalid." });
    }
    if (!recipients.length) return res.status(400).json({ error: "There are no eligible recipients for this announcement." });

    const actor = await prisma.user.findUnique({ where: { id: req.userId }, select: { id: true, email: true, role: true } });
    const announcement = await prisma.announcement.create({
      data: {
        title,
        body,
        category,
        audience,
        targetUserIds: audience === "SELECTED" ? userIds : null,
        status: "PUBLISHED",
        publishedAt: new Date(),
        recipientCount: recipients.length,
        createdById: req.userId
      }
    });

    let sent = 0;
    for (let index = 0; index < recipients.length; index += 500) {
      const batch = recipients.slice(index, index + 500);
      const result = await prisma.notification.createMany({
        data: batch.map(user => ({
          userId: user.id,
          createdById: req.userId,
          title,
          body,
          category,
          metadata: { audience, announcementId: announcement.id }
        }))
      });
      sent += result.count;
    }
    await writeAuditLog(prisma, {
      actor,
      action: "ANNOUNCEMENT_PUBLISHED",
      targetType: "ANNOUNCEMENT",
      targetId: announcement.id,
      summary: `Published "${title}" to ${sent} recipient(s) (${audience}).`,
      metadata: { category, audience, recipientCount: sent }
    });
    res.status(201).json({ ok: true, sent, audience, announcementId: announcement.id });
  } catch (error) { next(error); }
});

module.exports = router;
