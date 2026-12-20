import "server-only";
import { MongoClient } from "mongodb";

type GlobalMongo = typeof globalThis & {
  __greenCycleMongoClient?: MongoClient;
  __greenCycleMongoResetPromise?: Promise<void>;
  __greenCycleAuth?: unknown;
};

const globalForMongo = globalThis as GlobalMongo;
let lastPingAt = 0;

export function getMongoClient(uri: string): MongoClient {
  if (!globalForMongo.__greenCycleMongoClient) {
    globalForMongo.__greenCycleMongoClient = new MongoClient(uri, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 10_000,
      maxPoolSize: 5,
      maxIdleTimeMS: 60_000,
    });
  }
  return globalForMongo.__greenCycleMongoClient;
}

export async function ensureMongoConnected(uri: string): Promise<MongoClient> {
  const client = getMongoClient(uri);
  // Ping on every call (no TTL) so a closed/stale client is detected before use.
  await client.db("admin").command({ ping: 1 });
  lastPingAt = Date.now();
  return client;
}

export async function resetMongoClient(): Promise<void> {
  if (!globalForMongo.__greenCycleMongoResetPromise) {
    globalForMongo.__greenCycleMongoResetPromise = (async () => {
      const client = globalForMongo.__greenCycleMongoClient;
      globalForMongo.__greenCycleMongoClient = undefined;
      globalForMongo.__greenCycleAuth = undefined;
      lastPingAt = 0;
      if (client) {
        try {
          await client.close();
        } catch {
          // best-effort close; ignore close errors
        }
      }
    })().finally(() => {
      globalForMongo.__greenCycleMongoResetPromise = undefined;
    });
  }
  return globalForMongo.__greenCycleMongoResetPromise;
}
