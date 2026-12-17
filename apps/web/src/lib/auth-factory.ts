import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import type { MongoClient } from "mongodb";
import type { AuthEnv } from "./auth-env";
import { buildAuthOptions } from "./auth-options";

/**
 * Creates the Better Auth server instance bound to a specific MongoDB client.
 * Shared by the Next.js singleton (`auth.ts`) and trusted server scripts.
 */
export function createMongoAuth(env: AuthEnv, client: MongoClient) {
  return betterAuth(
    buildAuthOptions({
      env,
      database: mongodbAdapter(client.db(env.MONGODB_DB), { client }),
    }),
  );
}
