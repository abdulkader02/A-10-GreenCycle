import "server-only";
import { MongoClient } from "mongodb";
import { getAuthEnv } from "./auth-env";
import { createMongoAuth } from "./auth-factory";

function createAuth() {
  const env = getAuthEnv();
  const client = globalForAuth.__greenCycleMongoClient ?? new MongoClient(env.MONGODB_URI);
  globalForAuth.__greenCycleMongoClient = client;

  return createMongoAuth(env, client);
}

type GreenCycleAuth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as typeof globalThis & {
  __greenCycleMongoClient?: MongoClient;
  __greenCycleAuth?: GreenCycleAuth;
};

export const auth: GreenCycleAuth =
  globalForAuth.__greenCycleAuth ?? (globalForAuth.__greenCycleAuth = createAuth());
