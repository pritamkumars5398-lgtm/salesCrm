import { MongoMemoryServer } from "mongodb-memory-server";
import { setMongoUriForTests } from "@/config/env";
import { connectDB, disconnectDB } from "@/infrastructure/db/connection";
import mongoose from "mongoose";

let memory: MongoMemoryServer | null = null;

/** Start an in-memory MongoDB and point the app at it. */
export async function startTestMongo() {
  memory = await MongoMemoryServer.create();
  const uri = memory.getUri("salesagent-test");
  setMongoUriForTests(uri);
  await disconnectDB();
  // Drop any leftover models from a previous file in the same worker
  for (const name of Object.keys(mongoose.models)) {
    delete mongoose.models[name];
  }
  await connectDB();
  return uri;
}

export async function stopTestMongo() {
  await disconnectDB();
  if (memory) {
    await memory.stop();
    memory = null;
  }
}

export async function clearDatabase() {
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
}
