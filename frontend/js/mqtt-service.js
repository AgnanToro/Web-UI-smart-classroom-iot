/**
 * ============================================================================
 * BLYNK IoT CLOUD SERVICE (mqtt-service.js)
 * ============================================================================
 * Mengambil data realtime dari Blynk Cloud External HTTP API setiap 3 detik
 * menggunakan BLYNK_AUTH_TOKEN yang diisi langsung di config/mqtt.config.js
 * sesuai dengan datastream esp32/smart_classroom.ino:
 *   - V0 : Nilai ADC LDR (Integer 0 - 4095)
 *   - V1 : Intensitas Cahaya (Double 0.0 - 100.0%)
 *   - V2 : Kondisi Ruangan (String: TERANG / REDUP / GELAP)
 *   - V3 : LED Kuning GPIO 27 (Integer: 0 atau 1)
 *   - V4 : LED Merah  GPIO 25 (Integer: 0 atau 1)
 */

const BlynkService = (() => {
  let pollTimerId = null;
  let isConnected = false;
  let isFetching = false;
  let onMessageCallback = null;
  let onStatusCallback = null;

  function getConfigFromCode() {
    const base = (window.BLYNK_CONFIG && window.BLYNK_CONFIG.blynk) || {
      server: "blynk.cloud",
      templateId: "TMPL6xxxxxxxx",
      templateName: "Smart Classroom",
      authToken: "",
      pollIntervalMs: 3000
    };
    return { ...base };
  }

  function isTokenPlaceholder(token) {
    if (!token || typeof token !== "string") return true;
    const t = token.trim();
    return (
      t.length < 16 ||
      t.includes("ISI_TOKEN_BLYNK") ||
      t.includes("YOUR_BLYNK")
    );
  }

  function notifyStatus(online, label, hwConnected = false) {
    isConnected = online;
    if (onStatusCallback) {
      onStatusCallback(online, label, hwConnected);
    }
  }

  function stopPolling() {
    if (pollTimerId) {
      clearInterval(pollTimerId);
      pollTimerId = null;
    }
  }

  // Ambil datastream V0-V4 dari Blynk Cloud (langsung atau via proxy backend lokal)
  async function fetchBlynkDatastreams(server, token) {
    const cleanServer = (server || "blynk.cloud")
      .replace(/^https?:\/\//i, "")
      .replace(/\/+$/, "");
    const encToken = encodeURIComponent(token.trim());

    const getUrl = `https://${cleanServer}/external/api/get?token=${encToken}&v0&v1&v2&v3&v4`;
    const hwUrl = `https://${cleanServer}/external/api/isHardwareConnected?token=${encToken}`;

    try {
      const [dataRes, hwRes] = await Promise.all([
        fetch(getUrl, { cache: "no-store" }),
        fetch(hwUrl, { cache: "no-store" }).catch(() => null)
      ]);

      if (!dataRes.ok) {
        const errText = await dataRes.text().catch(() => "");
        throw new Error(errText || `HTTP ${dataRes.status}`);
      }

      const rawJson = await dataRes.json();
      let hwOnline = true;
      if (hwRes && hwRes.ok) {
        const hwTxt = (await hwRes.text()).trim().toLowerCase();
        hwOnline = hwTxt === "true";
      }

      return { rawJson, hwOnline };
    } catch (directErr) {
      if (window.location.protocol.startsWith("http")) {
        const proxyUrl = `/api/blynk/status?token=${encToken}&server=${encodeURIComponent(cleanServer)}`;
        const proxyRes = await fetch(proxyUrl, { cache: "no-store" });
        if (proxyRes.ok) {
          return await proxyRes.json();
        }
      }
      throw directErr;
    }
  }

  function parseBlynkPayload(rawJson) {
    if (!rawJson || typeof rawJson !== "object") return null;

    const v0 = rawJson.v0 !== undefined ? rawJson.v0 : rawJson.V0;
    const v1 = rawJson.v1 !== undefined ? rawJson.v1 : rawJson.V1;
    const v2 = rawJson.v2 !== undefined ? rawJson.v2 : rawJson.V2;
    const v3 = rawJson.v3 !== undefined ? rawJson.v3 : rawJson.V3;
    const v4 = rawJson.v4 !== undefined ? rawJson.v4 : rawJson.V4;

    if (v0 === undefined || v0 === null || v0 === "") {
      return null;
    }

    const nilaiLDR = Number(v0);
    if (Number.isNaN(nilaiLDR)) return null;

    const payload = {
      nilaiLDR: Math.max(0, Math.min(4095, Math.round(nilaiLDR)))
    };

    if (v1 !== undefined && v1 !== null && !Number.isNaN(Number(v1))) {
      payload.persentaseCahaya = Number(Number(v1).toFixed(1));
    }

    if (typeof v2 === "string" && v2.trim().length > 0) {
      const upper = v2.trim().toUpperCase();
      if (upper === "TERANG" || upper === "REDUP" || upper === "GELAP") {
        payload.kondisi = upper;
      }
    }

    if (v3 !== undefined && v3 !== null) {
      payload.kuningON = Number(v3) === 1 || v3 === true || v3 === "1" || String(v3).toUpperCase() === "ON";
    }

    if (v4 !== undefined && v4 !== null) {
      payload.merahON = Number(v4) === 1 || v4 === true || v4 === "1" || String(v4).toUpperCase() === "ON";
    }

    return payload;
  }

  async function pollOnce(cfg) {
    if (isFetching) return;
    isFetching = true;

    try {
      const { rawJson, hwOnline } = await fetchBlynkDatastreams(cfg.server, cfg.authToken);
      const parsed = parseBlynkPayload(rawJson);

      if (parsed) {
        notifyStatus(
          true,
          hwOnline ? "ESP32 ONLINE" : "CLOUD AKTIF (ESP32 OFFLINE)",
          hwOnline
        );
        if (onMessageCallback) {
          onMessageCallback(parsed, "BLYNK");
        }
      } else {
        notifyStatus(true, "TERHUBUNG (MENUNGGU V0-V4)", hwOnline);
      }
    } catch (err) {
      console.warn("[Blynk] Gagal mengambil data dari Blynk Cloud:", err.message || err);
      notifyStatus(false, "OFFLINE", false);
    } finally {
      isFetching = false;
    }
  }

  function connect() {
    stopPolling();

    const cfg = getConfigFromCode();
    if (isTokenPlaceholder(cfg.authToken)) {
      notifyStatus(false, "TOKEN BELUM DIISI DI KODE", false);
      return;
    }

    pollOnce(cfg);
    const intervalMs = Number(cfg.pollIntervalMs) || 3000;
    pollTimerId = setInterval(() => pollOnce(cfg), intervalMs);
  }

  return {
    init(onMsg, onStat) {
      onMessageCallback = onMsg;
      onStatusCallback = onStat;
      connect();
    },
    disconnect() {
      stopPolling();
      notifyStatus(false, "TERPUTUS", false);
    },
    getCredentials: getConfigFromCode,
    isOnline: () => isConnected
  };
})();

window.BlynkService = BlynkService;
window.MqttService = BlynkService;
