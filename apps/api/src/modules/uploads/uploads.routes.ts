import { Router } from "express";
import multer from "multer";
import { uploadPurposeSchema, type UploadPurpose } from "@greencycle/shared";
import type { AppAuth } from "../../app.js";
import { AppError, sendSuccess } from "../../lib/errors.js";
import { assertPurposeAllowed, getMaxUploadBytes, uploadToImgbb, validateImageFile } from "./uploads.service.js";

export function createUploadsRouter(auth: AppAuth): Router {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: getMaxUploadBytes(), files: 1 },
  });

  router.post("/api/uploads/image", auth.requireAuth, (req, res, next) => {
    upload.single("file")(req, res, (err: unknown) => {
      if (!err) return next();
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return next(new AppError(413, "PAYLOAD_TOO_LARGE", "Image file is too large"));
        }
        return next(new AppError(400, "VALIDATION_ERROR", err.message));
      }
      return next(err);
    });
  }, async (req, res, next) => {
    try {
      const parsed = uploadPurposeSchema.safeParse({ purpose: req.body?.purpose });
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "A valid upload purpose is required");
      }
      const purpose = parsed.data.purpose as UploadPurpose;
      assertPurposeAllowed(purpose, req.auth!.role);

      const file = await validateImageFile(req.file);
      const uploaded = await uploadToImgbb({ buffer: file.buffer, purpose });

      sendSuccess(res, {
        url: uploaded.url,
        imageId: uploaded.imageId,
        purpose,
        format: file.mime === "image/jpeg" ? "jpeg" : file.mime === "image/png" ? "png" : "webp",
        width: uploaded.width,
        height: uploaded.height,
        bytes: uploaded.bytes ?? file.size,
      }, 201);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
