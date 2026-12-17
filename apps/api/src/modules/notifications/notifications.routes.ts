import { Router } from "express";
import type { AppAuth } from "../../app.js";
import { sendSuccess } from "../../lib/errors.js";
import { parsePagination, parseBooleanQuery } from "../../lib/request.js";
import { getUnreadCount, listNotifications, markAllNotificationsRead, markNotificationRead } from "./notifications.service.js";

export function createNotificationsRouter(auth: AppAuth): Router {
  const router = Router();

  router.get("/api/notifications", auth.requireAuth, async (req, res, next) => {
    try {
      const q = req.query as Record<string, unknown>;
      const { page, limit } = parsePagination(q, 50); // cap limit at 50
      const unreadOnly = parseBooleanQuery(q.unreadOnly, "unreadOnly") ?? false;
      const result = await listNotifications({ userId: req.auth!.userId, page, limit, unreadOnly });
      sendSuccess(res, { items: result.items, meta: result.meta, unreadCount: result.unreadCount });
    } catch (err) { next(err); }
  });

  router.get("/api/notifications/unread-count", auth.requireAuth, async (req, res, next) => {
    try {
      const result = await getUnreadCount(req.auth!.userId);
      sendSuccess(res, result);
    } catch (err) { next(err); }
  });

  router.patch("/api/notifications/:id/read", auth.requireAuth, async (req, res, next) => {
    try {
      const doc = await markNotificationRead({ userId: req.auth!.userId, notificationId: String(req.params.id) });
      sendSuccess(res, doc);
    } catch (err) { next(err); }
  });

  router.post("/api/notifications/read-all", auth.requireAuth, async (req, res, next) => {
    try {
      const result = await markAllNotificationsRead(req.auth!.userId);
      sendSuccess(res, result);
    } catch (err) { next(err); }
  });

  return router;
}
