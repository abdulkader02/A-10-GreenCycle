import "server-only";
import { MongoClient } from "mongodb";

const PING_TTL_MS = 30_000;

type GlobalMongo = typeof globalThis & {
  __greenCycleMongoClient?: MongoClient;
  __greenCycleMongoConnectPromise?: Promise<MongoClient>;
};

const globalForMongo = globalThis as GlobalMongo;
let lastPingAt = 0;

export function getMongoClient(uri: string): MongoClient {
  if (!globalForMongo.__greenCycleMongoClient) {
    globalForMongo.__greenCycleMongoClient = new MongoClient(uri, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 10_000,
      maxPoolSize: 5,
    });
  }

  return globalForMongo.__greenCycleMongoClient;
}

export async function ensureMongoConnected(uri: string): Promise<MongoClient> {
  const client = getMongoClient(uri);

  if (lastPingAt > 0 && Date.now() - lastPingAt < PING_TTL_MS) {
    return client;
  }

  if (!globalForMongo.__greenCycleMongoConnectPromise) {
    globalForMongo.__greenCycleMongoConnectPromise = (async () => {
      try {
        await client.db("admin").command({ ping: 1 });
        lastPingAt = Date.now();
        return client;
      } catch {
        // Same-client reconnect: keep the existing MongoClient object so
        // Better Auth's adapter (bound at creation) remains valid.
        await client.connect();
        await client.db("admin").command({ ping: 1 });
        lastPingAt = Date.now();
        return client;
      }
    })().catch((error) => {
      globalForMongo.__greenCycleMongoConnectPromise = undefined;
      lastPingAt = 0;
      throw error;
    });
  }

  return globalForMongo.__greenCycleMongoConnectPromise;
}
