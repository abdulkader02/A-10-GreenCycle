import { phoneSchema, registerSchema } from "@greencycle/shared";
import type { BetterAuthOptions } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import type { DBFieldAttribute } from "better-auth/db";
import { nextCookies } from "better-auth/next-js";
import { admin, jwt } from "better-auth/plugins";
import type { AuthEnv } from "./auth-env";
import { isGoogleAuthEnabled } from "./auth-env";

export interface BuildAuthOptionsParams {
  env: AuthEnv;
  database: BetterAuthOptions["database"];
}

const PUBLIC_SIGNUP_PATH = "/sign-up/email";
const PUBLIC_OAUTH_CALLBACK_PREFIX = "/callback/";

const phoneField = {
  type: "string",
  required: false,
  input: true,
  validator: {
    input: phoneSchema,
  },
} satisfies DBFieldAttribute;

function tuple<T extends unknown[]>(...items: T): T {
  return items;
}

/**
 * Defense-in-depth: public email and Google signups are always CUSTOMER accounts.
 * Trusted server-side creates (admin bootstrap / internal bridge) bypass this hook.
 */
export async function beforePublicUserCreate(
  user: Record<string, unknown>,
  context?: { path?: string } | null,
): Promise<{ data: Record<string, unknown> } | undefined> {
  const path = context?.path ?? "";
  const isPublicSignup =
    path === PUBLIC_SIGNUP_PATH || path.startsWith(PUBLIC_OAUTH_CALLBACK_PREFIX);
  if (!isPublicSignup) return undefined;

  return {
    data: {
      ...user,
      name: typeof user.name === "string" ? user.name.trim() : user.name,
      role: "customer",
      banned: false,
      banReason: null,
      banExpires: null,
    },
  };
}

/**
 * Builds the Better Auth configuration independently of the transport so the same
 * trusted identity service can be used from Next.js route handlers and scripts.
 */
export function buildAuthOptions({ env, database }: BuildAuthOptionsParams) {
  const socialProviders: BetterAuthOptions["socialProviders"] = {};
  if (isGoogleAuthEnabled(env) && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
    socialProviders.google = {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    };
  }

  const options = {
    baseURL: env.BETTER_AUTH_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.BETTER_AUTH_URL],
    database,
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    socialProviders,
    account: {
      accountLinking: {
        // Never implicitly merge an OAuth identity into an existing account. Google-created
        // accounts receive their own user row and returning Google users match their linked
        // `account` document by provider account id.
        enabled: true,
        disableImplicitLinking: true,
      },
    },
    user: {
      additionalFields: {
        phone: phoneField,
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: beforePublicUserCreate,
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== PUBLIC_SIGNUP_PATH) return;

        const body = (ctx.body ?? {}) as Record<string, unknown>;
        const parsed = registerSchema.safeParse({
          name: body.name,
          email: body.email,
          phone: body.phone,
          password: body.password,
        });

        if (!parsed.success) {
          const issue = parsed.error.issues[0];
          const field = issue?.path.join(".") || "body";
          const phoneMissing =
            field === "phone" &&
            (body.phone === undefined || body.phone === null || body.phone === "");
          throw APIError.from("BAD_REQUEST", {
            code: phoneMissing ? "PHONE_REQUIRED" : "VALIDATION_ERROR",
            message: issue?.message ?? "Invalid registration details",
          });
        }
      }),
    },
    plugins: tuple(
      admin({ defaultRole: "customer" }),
      jwt({
        jwt: {
          issuer: env.BETTER_AUTH_URL,
          audience: env.BETTER_AUTH_URL,
          expirationTime: "15m",
          definePayload: ({ user }) => ({
            id: user.id,
            role: user.role,
            name: user.name,
            email: user.email,
          }),
        },
      }),
      nextCookies(),
    ),
  };

  return options satisfies BetterAuthOptions;
}
