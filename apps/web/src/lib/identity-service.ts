import "server-only";

import type { UpdateProfileInput } from "@greencycle/shared";
import { getAuthEnv } from "./auth-env";
import { createMongoAuth } from "./auth-factory";
import { createIdentityAdminService } from "./identity-admin";
import type {
  IdentityAdminStore,
  IdentityBanState,
  TrustedCreateUserInput,
} from "./identity-admin";
import { createMongoIdentityStore } from "./identity-store";
import { ensureMongoConnected } from "./mongo-client";

async function getIdentityDeps() {
  const env = getAuthEnv();
  const client = await ensureMongoConnected(env.MONGODB_URI);
  const auth = createMongoAuth(env, client);
  const store = createMongoIdentityStore(client.db(env.MONGODB_DB));
  return { auth, store };
}

export function getIdentityAdminService() {
  const ready = getIdentityDeps().then(({ auth, store }) =>
    createIdentityAdminService({ auth, store }),
  );
  return {
    createUser: async (input: TrustedCreateUserInput) => (await ready).createUser(input),
    updateProfile: async (userId: string, patch: UpdateProfileInput) =>
      (await ready).updateProfile(userId, patch),
    deactivateOperator: async (userId: string) => (await ready).deactivateOperator(userId),
    activateOperator: async (userId: string) => (await ready).activateOperator(userId),
    deleteOperator: async (userId: string) => (await ready).deleteOperator(userId),
  };
}

export function getIdentityStore(): IdentityAdminStore {
  const ready = getIdentityDeps().then(({ store }) => store);
  return {
    findUserById: async (userId: string) => (await ready).findUserById(userId),
    updateProfile: async (userId: string, patch: UpdateProfileInput) =>
      (await ready).updateProfile(userId, patch),
    setBanState: async (userId: string, state: IdentityBanState) =>
      (await ready).setBanState(userId, state),
    deleteSessionsForUser: async (userId: string) =>
      (await ready).deleteSessionsForUser(userId),
    deleteUserAndAuthData: async (userId: string) =>
      (await ready).deleteUserAndAuthData(userId),
  };
}
