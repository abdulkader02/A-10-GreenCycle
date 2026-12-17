import { randomUUID } from "node:crypto";
import { fileTypeFromBuffer } from "file-type";
import { ALLOWED_IMAGE_MIME_TYPES, IMGBB_CDN_PREFIX, type UploadPurpose } from "@greencycle/shared";
import { AppError } from "../../lib/errors.js";

export const UPLOAD_PURPOSE_ROLE_MAP: Record<UploadPurpose, "any" | "admin" | "customer" | "operator"> = {
  "category-image": "admin",
  "profile-image": "any",
  "waste-image": "customer",
  "collection-proof": "operator",
};

const ALLOWED_MIME_SET = new Set<string>(ALLOWED_IMAGE_MIME_TYPES);

export function getMaxUploadBytes(): number {
  const raw = process.env.MAX_UPLOAD_BYTES;
  if (!raw) return 5 * 1024 * 1024;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) return 5 * 1024 * 1024;
  return Math.min(n, 10 * 1024 * 1024);
}

export function assertPurposeAllowed(purpose: UploadPurpose, role: string): void {
  const allowed = UPLOAD_PURPOSE_ROLE_MAP[purpose];
  if (allowed === "any") return;
  if (role !== allowed) {
    throw new AppError(403, "FORBIDDEN", "You do not have permission to upload this file type");
  }
}

export async function validateImageFile(file: Express.Multer.File | undefined): Promise<{
  buffer: Buffer;
  mime: string;
  ext: string;
  size: number;
}> {
  if (!file) {
    throw new AppError(400, "VALIDATION_ERROR", "Image file is required");
  }
  if (!file.buffer || file.size <= 0) {
    throw new AppError(400, "VALIDATION_ERROR", "Image file is required");
  }

  const declaredMime = (file.mimetype || "").toLowerCase();
  if (!ALLOWED_MIME_SET.has(declaredMime)) {
    throw new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Only JPEG, PNG, and WebP images are allowed");
  }

  const detected = await fileTypeFromBuffer(file.buffer);
  if (!detected || !ALLOWED_MIME_SET.has(detected.mime)) {
    throw new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Only JPEG, PNG, and WebP images are allowed");
  }
  if (detected.mime !== declaredMime) {
    throw new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "File content does not match the declared image type");
  }

  return { buffer: file.buffer, mime: detected.mime, ext: detected.ext, size: file.size };
}

type ImgbbResponse = {
  data?: {
    url?: string;
    display_url?: string;
    id?: string;
    image?: { filename?: string; mime?: string; extension?: string };
    width?: number | string;
    height?: number | string;
    size?: number | string;
  };
  success?: boolean;
};

export async function uploadToImgbb(args: {
  buffer: Buffer;
  purpose: UploadPurpose;
}): Promise<{ url: string; imageId: string; width: number | null; height: number | null; bytes: number | null }> {
  const apiKey = process.env.IMGBB_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    throw new AppError(502, "UPSTREAM_ERROR", "Image upload service is not configured");
  }

  const name = `${args.purpose}-${randomUUID()}`;
  const form = new FormData();
  form.append("image", args.buffer.toString("base64"));
  form.append("name", name);

  const response = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    body: form,
  });

  let payload: ImgbbResponse | null = null;
  try {
    payload = (await response.json()) as ImgbbResponse;
  } catch {
    payload = null;
  }

  if (!response.ok || !payload?.success) {
    throw new AppError(502, "UPSTREAM_ERROR", "Image upload failed, try again");
  }

  const url = payload.data?.display_url || payload.data?.url;
  if (typeof url !== "string" || !url.startsWith(IMGBB_CDN_PREFIX)) {
    throw new AppError(502, "UPSTREAM_ERROR", "Image upload failed, try again");
  }

  const imageId = typeof payload.data?.id === "string" ? payload.data.id : name;
  const width = payload.data?.width != null ? Number(payload.data.width) : null;
  const height = payload.data?.height != null ? Number(payload.data.height) : null;
  const bytes = payload.data?.size != null ? Number(payload.data.size) : null;
  return {
    url,
    imageId,
    width: Number.isFinite(width) ? width : null,
    height: Number.isFinite(height) ? height : null,
    bytes: Number.isFinite(bytes) ? bytes : null,
  };
}
