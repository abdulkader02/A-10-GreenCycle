import { emailSchema, passwordSchema, phoneSchema } from "@greencycle/shared";
import { MongoClient } from "mongodb";
import { z } from "zod";
import { parseAuthEnv } from "../src/lib/auth-env";
import { createMongoAuth } from "../src/lib/auth-factory";
import { createTrustedUser, IdentityEmailTakenError } from "../src/lib/identity-admin";
import { loadWebEnvFiles } from "./env";

loadWebEnvFiles();

const adminEnvSchema = z.object({
  ADMIN_EMAIL: emailSchema,
  ADMIN_PASSWORD: passwordSchema,
  ADMIN_NAME: z
    .string()
    .trim()
    .min(2, "ADMIN_NAME must be at least 2 characters")
    .max(100, "ADMIN_NAME must be at most 100 characters"),
  ADMIN_PHONE: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    phoneSchema.optional(),
  ),
});

function parseAdminEnv(input: Record<string, string | undefined>) {
  const result = adminEnvSchema.safeParse(input);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join(".") || "env"))];
    throw new Error(`Invalid admin bootstrap environment configuration: ${fields.join(", ")}`);
  }
  return result.data;
}

async function main(): Promise<void> {
  const authEnv = parseAuthEnv(process.env);
  const client = new MongoClient(authEnv.MONGODB_URI);

  try {
    const existingAdmin = await client
      .db(authEnv.MONGODB_DB)
      .collection("user")
      .findOne({ role: "admin" }, { projection: { _id: 1 } });

    if (existingAdmin) {
      console.log("[bootstrap] An admin account already exists; skipping.");
      return;
    }

    const adminEnv = parseAdminEnv(process.env);
    const auth = createMongoAuth(authEnv, client);
    const created = await createTrustedUser(auth, {
      name: adminEnv.ADMIN_NAME,
      email: adminEnv.ADMIN_EMAIL,
      password: adminEnv.ADMIN_PASSWORD,
      phone: adminEnv.ADMIN_PHONE,
      role: "admin",
    });

    console.log(`[bootstrap] Created admin account ${created.email} (${created.id}).`);
  } finally {
    await client.close();
  }
}

main().catch((error: unknown) => {
  if (error instanceof IdentityEmailTakenError) {
    console.error("[bootstrap] Failed: email is already used by another account.");
  } else {
    console.error(
      `[bootstrap] Failed: ${error instanceof Error ? error.message : "Unknown error"}`,
    );
  }
  process.exitCode = 1;
});
