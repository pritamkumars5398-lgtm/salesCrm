import mongoose from "mongoose";
import { env } from "@/config/env";
import { logger } from "@/shared/logger/logger";

let connecting: Promise<typeof mongoose> | null = null;

/**
 * Connect once per process. main.ts calls this at boot; services copied from the
 * web app still call it before queries, which is a cheap no-op once connected.
 */
export async function connectDB(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) return mongoose;
  if (!connecting) {
    connecting = mongoose
      .connect(env.MONGODB_URI, { bufferCommands: false })
      .then((conn) => {
        logger.info("MongoDB connected");
        return conn;
      })
      .catch((err) => {
        connecting = null;
        throw err;
      });
  }
  return connecting;
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
  connecting = null;
}
