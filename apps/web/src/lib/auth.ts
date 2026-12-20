import "server-only";
import { getAuthEnv } from "./auth-env";
import { createMongoAuth } from "./auth-factory";
import { getMongoClient } from "./mongo-client";

type GreenCycleAuth = ReturnType<typeof createMongoAuth>;

export type auth = GreenCycleAuth;

type GlobalAuth = typeof globalThis & {
  __greenCycleAuth?: GreenCycleAuth;
};

const globalForAuth = globalThis as GlobalAuth;

export function getAuth(): GreenCycleAuth {
  if (!globalForAuth.__greenCycleAuth) {
    const env = getAuthEnv();
    const client = getMongoClient(env.MONGODB_URI);
    globalForAuth.__greenCycleAuth = createMongoAuth(env, client);
  }
  return globalForAuth.__greenCycleAuth;
}

export function resetAuth(): void {
  globalForAuth.__greenCycleAuth = undefined;
}
