import "server-only";

import { MongoClient } from "mongodb";
import { getAuthEnv } from "./auth-env";
import { createMongoAuth } from "./auth-factory";
import { createIdentityAdminService } from "./identity-admin";
import { createMongoIdentityStore } from "./identity-store";

const globalForIdentity = globalThis as typeof globalThis & {
  __greenCycleIdentityMongoClient?: MongoClient;
};

export function getIdentityAdminService() {
  const env = getAuthEnv();
  const client = globalForIdentity.__greenCycleIdentityMongoClient ?? new MongoClient(env.MONGODB_URI);
  globalForIdentity.__greenCycleIdentityMongoClient = client;
  const auth = createMongoAuth(env, client);
  const store = createMongoIdentityStore(client.db(env.MONGODB_DB));
  return createIdentityAdminService({ auth, store });
}
