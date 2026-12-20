"use client";

import { adminClient, inferAdditionalFields, jwtClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import type { getAuth } from "./auth";

/**
 * Browser Better Auth client. Admin methods injected by `adminClient` are not used by
 * the UI (operator management goes through the Express admin API + internal bridge);
 * the plugin is included for role/user type inference only.
 */
export const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_WEB_URL ?? "http://localhost:3000",
  plugins: [inferAdditionalFields<ReturnType<typeof getAuth>>(), adminClient(), jwtClient()],
});

export type AuthClient = typeof authClient;
