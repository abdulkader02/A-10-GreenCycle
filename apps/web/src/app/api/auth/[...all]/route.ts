import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";
import { getAuthEnv } from "@/lib/auth-env";
import { ensureMongoConnected } from "@/lib/mongo-client";

export const runtime = "nodejs";

const handlers = toNextJsHandler(auth);

const ensureDb = async () => {
  await ensureMongoConnected(getAuthEnv().MONGODB_URI);
};

export const GET = async (req: Request) => {
  await ensureDb();
  return handlers.GET(req);
};

export const POST = async (req: Request) => {
  await ensureDb();
  return handlers.POST(req);
};
