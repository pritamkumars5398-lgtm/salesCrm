/**
 * Optional Next.js custom HTTP server (no telephony bridge).
 *
 * API + WebSockets + cron scheduler run in ./backend (port 4000 by default).
 * This process only serves the Next UI. Prefer `npm run dev` / `npm start`
 * unless you need a custom Node server in front of Next.
 */
require("dotenv").config({ path: ".env" });
const { createServer } = require("http");
const { parse } = require("url");
const next = require("next");

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOST || "0.0.0.0";
const port = parseInt(process.env.PORT || "3000", 10);

if (dev && !process.env.NEXT_DIST_DIR) process.env.NEXT_DIST_DIR = ".next-bridge";
if (!process.env.API_URL) process.env.API_URL = "http://localhost:4000";

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  createServer(async (req, res) => {
    try {
      await handle(req, res, parse(req.url, true));
    } catch (err) {
      console.error("Error handling request:", req.url, err);
      res.statusCode = 500;
      res.end("Internal Server Error");
    }
  }).listen(port, () => {
    console.log(`Next UI on http://${hostname}:${port} (API → ${process.env.API_URL})`);
  });
});
