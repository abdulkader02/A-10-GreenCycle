import "server-only";
import { getAuthEnv } from "./auth-env";
import { createMongoAuth } from "./auth-factory";
import { getMongoClient } from "./mongo-client";

function createAuth() {
  const env = getAuthEnv();
  const client = getMongoClient(env.MONGODB_URI);
  return createMongoAuth(env, client);
}

type GreenCycleAuth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as typeof globalThis & {
  __greenCycleAuth?: GreenCycleAuth;
};

export const auth: GreenCycleAuth =
  globalForAuth.__greenCycleAuth ?? (globalForAuth.__greenCycleAuth = createAuth());
