import mongoose from "mongoose";

export type DbConnectionState = "disconnected" | "connected" | "connecting" | "disconnecting";

const READY_STATE_MAP: Record<number, DbConnectionState> = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

export async function connectDb(uri: string, dbName: string): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  return mongoose.connect(uri, {
    dbName,
    serverSelectionTimeoutMS: 5000,
  });
}

export async function disconnectDb(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function getDbStatus(): DbConnectionState {
  return READY_STATE_MAP[mongoose.connection.readyState] ?? "disconnected";
}
