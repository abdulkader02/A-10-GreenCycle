import {
  emailSchema,
  passwordSchema,
  phoneSchema,
  updateProfileSchema,
  type UpdateProfileInput,
} from "@greencycle/shared";
import { isAPIError } from "better-auth/api";
import { z } from "zod";

export type TrustedCreateRole = "operator" | "admin";

const trustedCreateUserSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(100, "Name must be at most 100 characters"),
    email: emailSchema,
    password: passwordSchema,
    phone: phoneSchema.optional(),
    role: z.enum(["operator", "admin"]),
  })
  .strict();

export interface TrustedCreateUserInput {
  name: string;
  email: string;
  password: string;
  phone?: string;
  role: TrustedCreateRole;
}

export interface BridgeUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  image: string | null;
  role: string;
  banned: boolean;
  banExpires: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface CreateUserApiResult {
  user: {
    id: string;
    name: string;
    email: string;
    phone?: string | null;
    image?: string | null;
    role?: string | null;
    banned?: boolean | null;
    banExpires?: Date | null;
    createdAt: Date;
    updatedAt: Date;
  };
}

export interface IdentityAdminAuth {
  api: {
    // Keep this opaque: Better Auth's admin-plugin types constrain role to configured
    // access-control roles ("user" | "admin"), while runtime accepts arbitrary role strings.
    createUser: unknown;
  };
}

type TrustedCreateUserFn = (input: {
  body: {
    name: string;
    email: string;
    password: string;
    role: TrustedCreateRole;
    data?: Record<string, unknown>;
  };
}) => Promise<CreateUserApiResult>;

export class IdentityEmailTakenError extends Error {
  readonly code = "EMAIL_TAKEN";
  constructor() {
    super("A user with this email already exists");
    this.name = "IdentityEmailTakenError";
  }
}

export class IdentityRoleNotAllowedError extends Error {
  readonly code = "ROLE_NOT_ALLOWED";
  constructor() {
    super("This role is not allowed for this operation");
    this.name = "IdentityRoleNotAllowedError";
  }
}

export class IdentityNotFoundError extends Error {
  readonly code = "NOT_FOUND";
  constructor() {
    super("User not found");
    this.name = "IdentityNotFoundError";
  }
}

export interface StoredIdentityUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  image: string | null;
  role: string;
  banned: boolean;
  banExpires: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IdentityBanState {
  banned: boolean;
  banReason: string | null;
  banExpires: Date | null;
}

/**
 * Narrow persistence seam over Better Auth's own collections. The Mongo
 * implementation uses only the documented Better Auth user/session/account
 * fields; tests use an in-memory adapter.
 */
export interface IdentityAdminStore {
  findUserById(userId: string): Promise<StoredIdentityUser | null>;
  updateProfile(
    userId: string,
    patch: UpdateProfileInput,
  ): Promise<StoredIdentityUser | null>;
  setBanState(userId: string, state: IdentityBanState): Promise<StoredIdentityUser | null>;
  deleteSessionsForUser(userId: string): Promise<void>;
  deleteUserAndAuthData(userId: string): Promise<void>;
}

export interface IdentityAdminService {
  createUser(input: TrustedCreateUserInput): Promise<BridgeUser>;
  updateProfile(userId: string, patch: UpdateProfileInput): Promise<BridgeUser>;
  deactivateOperator(userId: string): Promise<BridgeUser>;
  activateOperator(userId: string): Promise<BridgeUser>;
  deleteOperator(userId: string): Promise<void>;
}

function isDuplicateEmailError(error: unknown): boolean {
  if (!isAPIError(error)) return false;
  const body = error.body as { code?: unknown } | undefined;
  return (
    body?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" ||
    body?.code === "USER_ALREADY_EXISTS"
  );
}

function toBridgeUser(user: StoredIdentityUser): BridgeUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    image: user.image,
    role: user.role,
    banned: user.banned,
    banExpires: user.banExpires,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/**
 * Trusted server-side Better Auth user creation used by the admin bootstrap script
 * and Stage 6 admin-only server actions (Better Auth session-checked). Never exposed
 * directly to the browser.
 */
export async function createTrustedUser(
  auth: IdentityAdminAuth,
  input: TrustedCreateUserInput,
): Promise<BridgeUser> {
  const parsed = trustedCreateUserSchema.parse(input);
  const data: Record<string, unknown> = {};
  if (parsed.phone !== undefined) data.phone = parsed.phone;

  let result: CreateUserApiResult;
  try {
    const createUser = auth.api.createUser as TrustedCreateUserFn;
    result = await createUser({
      body: {
        name: parsed.name,
        email: parsed.email,
        password: parsed.password,
        role: parsed.role,
        ...(Object.keys(data).length > 0 ? { data } : {}),
      },
    });
  } catch (error) {
    if (isDuplicateEmailError(error)) throw new IdentityEmailTakenError();
    throw error;
  }

  const user = result.user;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone ?? null,
    image: user.image ?? null,
    role: user.role ?? "",
    banned: Boolean(user.banned),
    banExpires: user.banExpires ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function toBridgeUserFromStored(user: StoredIdentityUser): BridgeUser {
  return toBridgeUser({
    ...user,
    phone: user.phone ?? null,
    image: user.image ?? null,
    banned: Boolean(user.banned),
    banExpires: user.banExpires ?? null,
  });
}

async function requireOperator(
  store: IdentityAdminStore,
  userId: string,
): Promise<StoredIdentityUser> {
  const user = await store.findUserById(userId);
  if (!user) throw new IdentityNotFoundError();
  if (user.role !== "operator") throw new IdentityRoleNotAllowedError();
  return user;
}

export function createIdentityAdminService(deps: {
  auth: IdentityAdminAuth;
  store: IdentityAdminStore;
}): IdentityAdminService {
  const { auth, store } = deps;

  return {
    async createUser(input) {
      return createTrustedUser(auth, input);
    },

    async updateProfile(userId, patch) {
      const parsed = updateProfileSchema.parse(patch);
      const existing = await store.findUserById(userId);
      if (!existing) throw new IdentityNotFoundError();
      const updated = await store.updateProfile(userId, parsed);
      if (!updated) throw new IdentityNotFoundError();
      return toBridgeUserFromStored(updated);
    },

    async deactivateOperator(userId) {
      await requireOperator(store, userId);
      const updated = await store.setBanState(userId, {
        banned: true,
        banReason: "Deactivated by admin",
        banExpires: null,
      });
      if (!updated) throw new IdentityNotFoundError();
      await store.deleteSessionsForUser(userId);
      return toBridgeUserFromStored(updated);
    },

    async activateOperator(userId) {
      await requireOperator(store, userId);
      const updated = await store.setBanState(userId, {
        banned: false,
        banReason: null,
        banExpires: null,
      });
      if (!updated) throw new IdentityNotFoundError();
      return toBridgeUserFromStored(updated);
    },

    async deleteOperator(userId) {
      await requireOperator(store, userId);
      await store.deleteUserAndAuthData(userId);
    },
  };
}
