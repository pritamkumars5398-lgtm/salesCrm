#!/usr/bin/env node
/**
 * Local reverse proxy so ONE ngrok URL can serve both:
 *   /api/*, /ws/*, /health  → Express API :4000
 *   everything else         → Next UI :3000
 *
 * WebSocket upgrades are forwarded (required for /ws/plivo and /ws/listen).
 */
import http from "http";
import httpProxy from "http-proxy";

const PORT = Number(process.env.PROXY_PORT || 8080);
const API = process.env.API_URL || "http://127.0.0.1:4000";
const WEB = process.env.WEB_URL || "http://127.0.0.1:3000";

const proxy = httpProxy.createProxyServer({
  ws: true,
  xfwd: true,
  changeOrigin: true,
});

proxy.on("error", (err, _req, res) => {
  console.error("[proxy]", err.message);
  if (res && !res.headersSent && typeof res.writeHead === "function") {
    res.writeHead(502, { "Content-Type": "text/plain" });
    res.end("Bad gateway");
  }
});

function toApi(url = "") {
  return (
    url.startsWith("/api") ||
    url.startsWith("/ws") ||
    url === "/health" ||
    url.startsWith("/health?")
  );
}

const server = http.createServer((req, res) => {
  const target = toApi(req.url || "") ? API : WEB;
  proxy.web(req, res, { target });
});

server.on("upgrade", (req, socket, head) => {
  const target = toApi(req.url || "") ? API : WEB;
  proxy.ws(req, socket, head, { target });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[proxy] http://0.0.0.0:${PORT}`);
  console.log(`[proxy]   /api /ws /health → ${API}`);
  console.log(`[proxy]   /*               → ${WEB}`);
});
