import type { ErrorRequestHandler, RequestHandler } from "express";
import { AppError } from "@/shared/errors/app-error";
import { logger } from "@/shared/logger/logger";

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({ error: `No route for ${req.method} ${req.path}` });
};

// Express 5 forwards rejected promises from async handlers here automatically.
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: err.message, ...err.details });
    return;
  }
  // Malformed JSON body from express.json()
  if (err?.type === "entity.parse.failed") {
    res.status(400).json({ error: "Invalid JSON body." });
    return;
  }
  if (err?.type === "entity.too.large") {
    res.status(413).json({ error: "Request body is too large." });
    return;
  }
  logger.error(`${req.method} ${req.originalUrl} failed`, err);
  res.status(500).json({ error: "Internal server error." });
};
