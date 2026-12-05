// Runs before every test file. Must not import app code (env is read at import time).
process.env.NODE_ENV = "test";
process.env.AUTH_SECRET = "test-secret-at-least-32-characters-long";
process.env.MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/salesagent-vitest-placeholder";
process.env.SUPERADMIN_EMAILS = "admin@salesagent.ai";
