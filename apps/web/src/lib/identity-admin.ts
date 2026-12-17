import { emailSchema, passwordSchema, phoneSchema } from "@greencycle/shared";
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

function isDuplicateEmailError(error: unknown): boolean {
  if (!isAPIError(error)) return false;
  const body = error.body as { code?: unknown } | undefined;
  return (
    body?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" ||
    body?.code === "USER_ALREADY_EXISTS"
  );
}

/**
 * Trusted server-side Better Auth user creation used by the admin bootstrap script
 * and (later) the internal identity bridge. Never exposed directly to the browser.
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
