import { Router } from "express";
import rateLimit from "express-rate-limit";
import { sendSuccess } from "../../lib/errors.js";
import { createChatReply, type AiConfig } from "./ai.service.js";

export function createAiRouter(config: AiConfig): Router {
  const router = Router();

  const chatLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: "RATE_LIMITED",
        message: "Too many chat requests. Please try again later.",
      },
    },
  });

  router.post("/api/ai/chat", chatLimiter, async (req, res, next) => {
    try {
      const result = await createChatReply({ body: req.body, config });
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
