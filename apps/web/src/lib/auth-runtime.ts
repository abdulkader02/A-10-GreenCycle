import "server-only";
import { resetAuth } from "./auth";
import { resetMongoClient } from "./mongo-client";

function isMongoConnectionStateError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = "name" in error ? String((error as { name?: unknown }).name ?? "") : "";
  const message = "message" in error ? String((error as { message?: unknown }).message ?? "") : "";
  return (
    name === "MongoTopologyClosedError" ||
    name === "MongoNotConnectedError" ||
    message.includes("Topology is closed") ||
    message.includes("Client must be connected before running operations")
  );
}

function errorName(error: unknown): string {
  if (error && typeof error === "object" && "name" in error) {
    const name = String((error as { name?: unknown }).name ?? "");
    return name || "Error";
  }
  return "UnknownError";
}

export async function withMongoRetry<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (!isMongoConnectionStateError(error)) {
      throw error;
    }

    console.error("[auth-runtime] mongo connection-state error", {
      name: errorName(error),
      attempt: 1,
      reset: true,
    });

    await resetMongoClient();
    resetAuth();

    try {
      return await operation();
    } catch (retryError) {
      console.error("[auth-runtime] mongo connection-state retry failed", {
        name: errorName(retryError),
        attempt: 2,
        reset: false,
      });
      throw new Error("Authentication service is temporarily unavailable. Please try again.", {
        cause: retryError,
      });
    }
  }
}
