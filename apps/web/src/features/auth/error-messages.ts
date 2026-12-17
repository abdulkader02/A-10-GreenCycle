export interface AuthClientErrorShape {
  code?: string;
  message?: string;
  status?: number;
}

/**
 * Maps Better Auth client errors to friendly, non-enumerating messages.
 * Never echoes raw upstream/server details to the user.
 */
export function getAuthErrorMessage(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  if (!error || typeof error !== "object") return fallback;
  const { code, status, message } = error as AuthClientErrorShape;

  if (status === 429 || code === "RATE_LIMITED" || code === "TOO_MANY_REQUESTS") {
    return "Too many attempts. Please wait a moment and try again.";
  }

  if (
    status === 401 ||
    code === "INVALID_EMAIL_OR_PASSWORD" ||
    code === "INVALID_PASSWORD" ||
    code === "CREDENTIAL_ACCOUNT_NOT_FOUND"
  ) {
    return "Invalid email or password.";
  }

  if (
    code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" ||
    code === "USER_ALREADY_EXISTS" ||
    status === 422
  ) {
    return "An account with this email already exists.";
  }

  if (code === "PHONE_REQUIRED") {
    return "A valid phone number is required to create an account.";
  }

  if (code === "BANNED_USER" || code === "ACCOUNT_DISABLED") {
    return "This account has been disabled. Please contact support.";
  }

  if (typeof status === "number" && status >= 500) {
    return "Something went wrong on our side. Please try again.";
  }

  if (code === "VALIDATION_ERROR" && typeof message === "string" && message.length <= 160) {
    return message;
  }

  return fallback;
}
