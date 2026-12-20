import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth";
import { withMongoRetry } from "@/lib/auth-runtime";

export const runtime = "nodejs";

export const GET = async (req: Request) => {
  return withMongoRetry(() => toNextJsHandler(getAuth()).GET(req));
};

export const POST = async (req: Request) => {
  return withMongoRetry(() => toNextJsHandler(getAuth()).POST(req));
};
