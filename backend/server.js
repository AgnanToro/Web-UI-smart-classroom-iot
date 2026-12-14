/**
 * ============================================================================
 * BACKEND SERVER & BLYNK CLOUD PROXY / HISTORIAN - SMART CLASSROOM IoT
 * ============================================================================
 * Menyajikan file statis frontend, menyediakan endpoint proxy Blynk Cloud API
 * (otomatis mengikuti redirect regional blynk.cloud), serta menyimpan riwayat
 * data sensor ke dalam file JSON lokal (persistence).
 */

const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");
const BLYNK_CONFIG = require("../config/mqtt.config.js");

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, "data");
const HISTORY_FILE = path.join(DATA_DIR, "telemetry_history.json");
const FRONTEND_DIR = path.join(__dirname, "..", "frontend");
const CONFIG_DIR = path.join(__dirname, "..", "config");

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(HISTORY_FILE)) {
  fs.writeFileSync(HISTORY_FILE, JSON.stringify([], null, 2), "utf8");
}

function readHistory() {
  try {
    return JSON.parse(fs.readFileSync(HISTORY_FILE, "utf8"));
  } catch (e) {
    return [];
  }
}

function appendTelemetry(packet) {
  const history = readHistory();
  history.push({
    ...packet,
    timestamp: packet.timestamp || new Date().toISOString()
  });
  const trimmed = history.slice(-5000);
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(trimmed, null, 2), "utf8");
  return trimmed[trimmed.length - 1];
}

// Helper HTTPS GET dengan dukungan auto-redirect (misal blynk.cloud -> sgp1.blynk.cloud)
function httpsGetFollowRedirects(targetUrl, maxRedirects = 4) {
  return new Promise((resolve, reject) => {
    const req = https.get(targetUrl, { timeout: 6000 }, (res) => {
      if (
        res.statusCode >= 300 &&
        res.statusCode < 400 &&
        res.headers.location &&
        maxRedirects > 0
      ) {
        const nextUrl = new URL(res.headers.location, targetUrl).toString();
        res.resume();
        return resolve(httpsGetFollowRedirects(nextUrl, maxRedirects - 1));
      }

      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(body);
        } else {
          reject(new Error(body || `HTTP ${res.statusCode}`));
        }
      });
    });

    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy(new Error("Request timeout ke server Blynk"));
    });
  });
}

// Opsional: Polling otomatis di Backend jika authToken di config/mqtt.config.js sudah diisi
const configuredToken =
  process.env.BLYNK_AUTH_TOKEN ||
  (BLYNK_CONFIG.blynk && BLYNK_CONFIG.blynk.authToken) ||
  "";

if (
  configuredToken &&
  configuredToken.length >= 16 &&
  !configuredToken.includes("ISI_TOKEN_BLYNK")
) {
  const serverHost = (BLYNK_CONFIG.blynk && BLYNK_CONFIG.blynk.server) || "blynk.cloud";
  const intervalMs = (BLYNK_CONFIG.blynk && BLYNK_CONFIG.blynk.pollIntervalMs) || 3000;
  console.log(`[Backend Blynk] Polling aktif ke ${serverHost} setiap ${intervalMs} ms`);

  setInterval(async () => {
    try {
      const enc = encodeURIComponent(configuredToken.trim());
      const url = `https://${serverHost}/external/api/get?token=${enc}&v0&v1&v2&v3&v4`;
      const raw = await httpsGetFollowRedirects(url);
      const data = JSON.parse(raw);
      const v0 = data.v0 !== undefined ? data.v0 : data.V0;
      if (v0 !== undefined) {
        appendTelemetry({
          nilaiLDR: Number(v0),
          persentaseCahaya: Number(data.v1 ?? data.V1 ?? 0),
          kondisi: data.v2 ?? data.V2,
          kuningON: Number(data.v3 ?? data.V3) === 1,
          merahON: Number(data.v4 ?? data.V4) === 1
        });
      }
    } catch (e) {
      // Abaikan jika perangkat belum online
    }
  }, intervalMs);
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml"
};

const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  const parsedUrl = new URL(req.url, `http://localhost:${PORT}`);

  // REST API: Proxy pengambilan datastream V0-V4 dari Blynk Cloud
  if (req.method === "GET" && parsedUrl.pathname === "/api/blynk/status") {
    const token = (parsedUrl.searchParams.get("token") || configuredToken || "").trim();
    const blynkServer = (parsedUrl.searchParams.get("server") || "blynk.cloud")
      .replace(/^https?:\/\//i, "")
      .replace(/\/+$/, "");

    if (!token || token.includes("ISI_TOKEN_BLYNK")) {
      res.writeHead(400, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "Blynk Auth Token belum diisi" }));
    }

    try {
      const enc = encodeURIComponent(token);
      const getUrl = `https://${blynkServer}/external/api/get?token=${enc}&v0&v1&v2&v3&v4`;
      const hwUrl = `https://${blynkServer}/external/api/isHardwareConnected?token=${enc}`;

      const [rawData, rawHw] = await Promise.all([
        httpsGetFollowRedirects(getUrl),
        httpsGetFollowRedirects(hwUrl).catch(() => "false")
      ]);

      const rawJson = JSON.parse(rawData);
      const hwOnline = String(rawHw).trim().toLowerCase() === "true";

      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ rawJson, hwOnline }));
    } catch (err) {
      res.writeHead(502, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: err.message || "Gagal menghubungi Blynk Cloud" }));
    }
  }

  // REST API: Ambil riwayat data sensor
  if (req.method === "GET" && parsedUrl.pathname === "/api/history") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(readHistory()));
  }

  // REST API: Simpan paket telemetri baru
  if (req.method === "POST" && parsedUrl.pathname === "/api/telemetry") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      try {
        const saved = appendTelemetry(JSON.parse(body));
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify(saved));
      } catch (e) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid JSON" }));
      }
    });
    return;
  }

  // Serve file config/mqtt.config.js
  if (parsedUrl.pathname === "/config/mqtt.config.js") {
    const cfgPath = path.join(CONFIG_DIR, "mqtt.config.js");
    res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
    return res.end(fs.readFileSync(cfgPath));
  }

  // Serve file statis frontend
  let reqPath = parsedUrl.pathname;
  if (reqPath === "/") reqPath = "/index.html";
  const filePath = path.join(FRONTEND_DIR, reqPath);

  if (filePath.startsWith(FRONTEND_DIR) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath);
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "text/plain" });
    return res.end(fs.readFileSync(filePath));
  }

  res.writeHead(404, { "Content-Type": "text/plain" });
  res.end("404 Not Found");
});

server.listen(PORT, () => {
  console.log(`========================================================`);
  console.log(` SMART CLASSROOM IoT (Blynk Cloud Edition) berjalan di:`);
  console.log(` http://localhost:${PORT}`);
  console.log(`========================================================`);
});
