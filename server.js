/**
 * Susee Bike Gallery Backend (minimal, no dependencies)
 * - Serves static files from this folder
 * - POST /api/contact  -> stores submissions in data/contact.jsonl
 * - POST /api/tickets  -> stores bookings in data/tickets.jsonl
 *
 * Run:
 *   node server.js
 * Then open:
 *   http://localhost:3000
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function jsonResponse(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".html":
      return "text/html; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".js":
      return "application/javascript; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".svg":
      return "image/svg+xml; charset=utf-8";
    case ".webp":
      return "image/webp";
    case ".ico":
      return "image/x-icon";
    default:
      return "application/octet-stream";
  }
}

function safeResolveStatic(requestPath) {
  // Prevent path traversal by resolving within ROOT
  const resolved = path.resolve(ROOT, "." + requestPath);
  if (!resolved.startsWith(ROOT)) return null;
  return resolved;
}

function readBodyJson(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let bytes = 0;
    let raw = "";
    req.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      raw += chunk.toString("utf8");
    });
    req.on("end", () => {
      if (!raw) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        resolve(parsed);
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
  });
}

function appendJsonLine(filePath, obj) {
  ensureDataDir();
  const line = JSON.stringify(obj) + "\n";
  fs.appendFileSync(filePath, line, { encoding: "utf8" });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = url.pathname;

  // --- API ---
  if (req.method === "GET" && pathname === "/api/health") {
    return jsonResponse(res, 200, { ok: true, service: "susee-bike-gallery" });
  }

  if (req.method === "POST" && pathname === "/api/contact") {
    try {
      const body = await readBodyJson(req);
      const name = String(body.name || "").trim();
      const email = String(body.email || "").trim();
      const message = String(body.message || "").trim();
      const source = String(body.source || "website").trim();

      if (!name || !email || !message) return jsonResponse(res, 400, { ok: false, error: "Missing fields" });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonResponse(res, 400, { ok: false, error: "Invalid email" });

      appendJsonLine(path.join(DATA_DIR, "contact.jsonl"), {
        ...body,
        name,
        email,
        message,
        source,
        createdAt: new Date().toISOString(),
      });

      return jsonResponse(res, 201, { ok: true });
    } catch (err) {
      return jsonResponse(res, 500, { ok: false, error: String(err.message || err) });
    }
  }

  if (req.method === "POST" && pathname === "/api/tickets") {
    try {
      const body = await readBodyJson(req);
      const name = String(body.name || "").trim();
      const email = String(body.email || "").trim();
      const phone = String(body.phone || "").trim();
      const event = String(body.event || "").trim();
      const quantity = Number(body.quantity);
      const source = String(body.source || "website").trim();

      if (!name || !email || !phone || !event || !quantity) {
        return jsonResponse(res, 400, { ok: false, error: "Missing fields" });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonResponse(res, 400, { ok: false, error: "Invalid email" });
      if (!Number.isFinite(quantity) || quantity < 1 || quantity > 8) {
        return jsonResponse(res, 400, { ok: false, error: "Invalid quantity" });
      }

      appendJsonLine(path.join(DATA_DIR, "tickets.jsonl"), {
        ...body,
        name,
        email,
        phone,
        event,
        quantity,
        source,
        createdAt: new Date().toISOString(),
      });

      return jsonResponse(res, 201, { ok: true });
    } catch (err) {
      return jsonResponse(res, 500, { ok: false, error: String(err.message || err) });
    }
  }

  // --- Static assets ---
  if (["GET", "HEAD"].includes(req.method)) {
    try {
      let requestPath = pathname;
      if (requestPath === "/") requestPath = "/index.html";
      const resolved = safeResolveStatic(requestPath);
      if (!resolved) return jsonResponse(res, 403, { ok: false, error: "Forbidden" });

      // Default SPA-like behavior: fallback to index.html for unknown routes
      const isFile = fs.existsSync(resolved) && fs.statSync(resolved).isFile();
      const finalPath = isFile ? resolved : path.join(ROOT, "index.html");

      const contentType = getMimeType(finalPath);
      const stat = fs.statSync(finalPath);
      res.writeHead(req.method === "HEAD" ? 200 : 200, {
        "Content-Type": contentType,
        "Content-Length": stat.size,
      });
      if (req.method === "HEAD") return res.end();
      fs.createReadStream(finalPath).pipe(res);
    } catch (err) {
      jsonResponse(res, 404, { ok: false, error: "Not found" });
    }
    return;
  }

  jsonResponse(res, 405, { ok: false, error: "Method not allowed" });
});

server.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`[Susee] Server running at http://localhost:${PORT}`);
});

