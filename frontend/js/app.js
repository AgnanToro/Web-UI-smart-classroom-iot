/**
 * ============================================================================
 * SMART CLASSROOM DASHBOARD CONTROLLER (app.js)
 * ============================================================================
 * Menghubungkan data sensor aktual ESP32 (via HiveMQ Cloud MQTT atau Mode Simulasi)
 * ke seluruh komponen UI tanpa mengubah logika klasifikasi sensor ESP32:
 *   - ADC < 2000        -> TERANG (Kuning OFF, Merah OFF)
 *   - ADC 2000 s/d 3500 -> REDUP  (Kuning ON,  Merah OFF)
 *   - ADC > 3500        -> GELAP  (Kuning ON,  Merah ON)
 */

const App = (() => {
  const STORAGE_KEY = "smart_classroom_telemetry_history_v1";
  const PAGE_SIZE = 8;

  let historyData = [];
  let timeFilterSeconds = 60; // Default 1 menit
  let searchQuery = "";
  let conditionFilter = "ALL";
  let currentPage = 1;

  let simulationMode = true;
  let autoRandomSim = true;
  let simIntervalId = null;
  let currentSimAdc = 2650;

  // ==========================================================================
  // LOGIKA KLASIFIKASI SENSOR ESP32 (SAMA PERSIS DENGAN KODE ESP32)
  // ==========================================================================
  function classifyFromADC(nilaiLDR) {
    const adc = Math.max(0, Math.min(4095, Math.round(Number(nilaiLDR) || 0)));
    const BATAS_TERANG = window.MQTT_CONFIG.sensorThresholds.BATAS_TERANG; // 2000
    const BATAS_GELAP = window.MQTT_CONFIG.sensorThresholds.BATAS_GELAP;   // 3500

    let kondisi = "TERANG";
    let baris2LCD = "LED: SEMUA OFF  ";
    let kuningON = false;
    let merahON = false;

    if (adc < BATAS_TERANG) {
      kondisi = "TERANG";
      baris2LCD = "LED: SEMUA OFF  ";
      kuningON = false;
      merahON = false;
    } else if (adc <= BATAS_GELAP) {
      kondisi = "REDUP";
      baris2LCD = "LED: KUNING ON  ";
      kuningON = true;
      merahON = false;
    } else {
      kondisi = "GELAP";
      baris2LCD = "LED:KUNING+MERAH";
      kuningON = true;
      merahON = true;
    }

    const baris1LCD = `ADC:${adc} ${kondisi}`.padEnd(16, " ").substring(0, 16);
    const persentaseCahaya = Number((((4095 - adc) / 4095) * 100).toFixed(1));
    const penghematanEnergi = !kuningON && !merahON ? 100 : kuningON && !merahON ? 50 : 0;

    return {
      nilaiLDR: adc,
      persentaseCahaya,
      kondisi,
      kuningON,
      merahON,
      baris1LCD,
      baris2LCD,
      penghematanEnergi
    };
  }

  // Normalisasi paket JSON dari MQTT ESP32 maupun simulator
  function normalizeTelemetryPacket(rawPacket) {
    const base = classifyFromADC(rawPacket.nilaiLDR);
    const tsDate = rawPacket.timestamp ? new Date(rawPacket.timestamp) : new Date();
    const validDate = isNaN(tsDate.getTime()) ? new Date() : tsDate;

    const pad = (n) => String(n).padStart(2, "0");
    const timeLabel = `${pad(validDate.getHours())}:${pad(validDate.getMinutes())}:${pad(validDate.getSeconds())}`;
    const dateLabel = `${validDate.getFullYear()}-${pad(validDate.getMonth() + 1)}-${pad(validDate.getDate())}`;

    return {
      nilaiLDR: base.nilaiLDR,
      persentaseCahaya:
        typeof rawPacket.persentaseCahaya === "number"
          ? Number(rawPacket.persentaseCahaya.toFixed(1))
          : base.persentaseCahaya,
      kondisi: rawPacket.kondisi || base.kondisi,
      kuningON: typeof rawPacket.kuningON === "boolean" ? rawPacket.kuningON : base.kuningON,
      merahON: typeof rawPacket.merahON === "boolean" ? rawPacket.merahON : base.merahON,
      baris1LCD: rawPacket.baris1LCD || base.baris1LCD,
      baris2LCD: rawPacket.baris2LCD || base.baris2LCD,
      penghematanEnergi: base.penghematanEnergi,
      timestamp: validDate.toISOString(),
      epochMs: validDate.getTime(),
      timeLabel,
      dateLabel
    };
  }

  // ==========================================================================
  // PENYIMPANAN HISTORIS (LOCALSTORAGE)
  // ==========================================================================
  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          historyData = parsed;
        }
      }
    } catch (e) {
      console.warn("Gagal memuat riwayat data:", e);
    }
  }

  function saveHistory() {
    try {
      const trimmed = historyData.slice(-2000);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch (e) {
      console.warn("Gagal menyimpan riwayat ke localStorage:", e);
    }
  }

  // ==========================================================================
  // UPDATE SELURUH KOMPONEN UI SECARA REALTIME
  // ==========================================================================
  function processIncomingTelemetry(rawPacket, source = "SIM") {
    if ((source === "BLYNK" || source === "MQTT") && simulationMode) {
      setSimulationState(false);
    }

    const packet = normalizeTelemetryPacket(rawPacket);
    historyData.push(packet);
    saveHistory();

    updateUnifiedLampAndSensorCard(packet);
    refreshChartsAndTable();
  }

  function updateGauge(pct) {
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    const mask = document.getElementById("gauge-mask-arc");
    const needle = document.getElementById("gauge-needle");
    if (mask) mask.setAttribute("stroke-dasharray", `${p} 100`);
    if (needle) {
      const a = Math.PI * (1 - p / 100);
      needle.setAttribute("cx", (100 + 80 * Math.cos(a)).toFixed(1));
      needle.setAttribute("cy", (100 - 80 * Math.sin(a)).toFixed(1));
    }
  }

  function updateUnifiedLampAndSensorCard(pkt) {
    updateGauge(pkt.persentaseCahaya);
    // 1. Nilai ADC LDR & Persentase Intensitas Cahaya
    const adcEl = document.getElementById("kpi-adc");
    const adcBarEl = document.getElementById("kpi-adc-bar");
    const lightPctEl = document.getElementById("kpi-light-pct");
    const lightBarEl = document.getElementById("kpi-light-bar");

    if (adcEl) adcEl.textContent = pkt.nilaiLDR;
    if (adcBarEl) adcBarEl.style.width = `${((pkt.nilaiLDR / 4095) * 100).toFixed(1)}%`;
    if (lightPctEl) lightPctEl.textContent = `${pkt.persentaseCahaya}%`;
    if (lightBarEl) lightBarEl.style.width = `${pkt.persentaseCahaya}%`;

    // 1b. Efisiensi Energi & Layar LCD 16x2 Virtual
    const energyPctEl = document.getElementById("kpi-energy-pct");
    const energyBarEl = document.getElementById("kpi-energy-bar");
    const lcd1 = document.getElementById("lcd-line-1");
    const lcd2 = document.getElementById("lcd-line-2");
    if (energyPctEl) energyPctEl.textContent = `${pkt.penghematanEnergi}%`;
    if (energyBarEl) energyBarEl.style.width = `${pkt.penghematanEnergi}%`;
    if (lcd1) lcd1.textContent = pkt.baris1LCD;
    if (lcd2) lcd2.textContent = pkt.baris2LCD;

    // 2. Kondisi Ruangan (TERANG / REDUP / GELAP)
    const badge = document.getElementById("kpi-kondisi-badge");
    const rangeTxt = document.getElementById("kpi-kondisi-range");
    const actuatorTxt = document.getElementById("actuator-summary-text");

    if (badge) {
      if (pkt.kondisi === "TERANG") {
        badge.className =
          "inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-base font-extrabold tracking-wide bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/35";
        badge.textContent = "TERANG";
        if (rangeTxt) rangeTxt.textContent = "Rentang: < 2000 ADC";
        if (actuatorTxt) actuatorTxt.textContent = "Semua LED Mati (OFF)";
      } else if (pkt.kondisi === "REDUP") {
        badge.className =
          "inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-base font-extrabold tracking-wide bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/35";
        badge.textContent = "REDUP";
        if (rangeTxt) rangeTxt.textContent = "Rentang: 2000 – 3500 ADC";
        if (actuatorTxt) actuatorTxt.textContent = "LED Kuning Menyala";
      } else {
        badge.className =
          "inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-base font-extrabold tracking-wide bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/35";
        badge.textContent = "GELAP";
        if (rangeTxt) rangeTxt.textContent = "Rentang: > 3500 ADC";
        if (actuatorTxt) actuatorTxt.textContent = "LED Kuning & Merah Menyala";
      }
    }

    // 3. Timestamp & Paket Counter
    const tsEl = document.getElementById("kpi-timestamp");
    const dateEl = document.getElementById("kpi-date");
    const countEl = document.getElementById("kpi-packet-count");
    if (tsEl) tsEl.textContent = pkt.timeLabel;
    if (dateEl) dateEl.textContent = `(${pkt.dateLabel})`;
    if (countEl) countEl.textContent = historyData.length;

    // 4. Visualisasi Arena Smart Lamp (LED Kuning GPIO 27 & LED Merah GPIO 25)
    const stage = document.getElementById("lamp-stage");
    const modeBadge = document.getElementById("stage-mode-badge");
    const ambientLabel = document.getElementById("stage-ambient-label");
    const adcPill = document.getElementById("stage-adc-pill");
    const powerSummary = document.getElementById("stage-power-summary");

    if (adcPill) adcPill.textContent = `ADC: ${pkt.nilaiLDR} (${pkt.persentaseCahaya}%)`;

    if (stage) {
      stage.classList.remove("stage-terang", "stage-redup", "stage-gelap");
      if (pkt.kondisi === "TERANG") {
        stage.classList.add("stage-terang");
        if (modeBadge) {
          modeBadge.className =
            "text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30 font-mono font-bold";
          modeBadge.textContent = "TERANG";
        }
        if (ambientLabel) ambientLabel.textContent = "Ruangan Terang • Kedua Lampu Mati";
        if (powerSummary) powerSummary.textContent = "0 / 2 LED Menyala";
      } else if (pkt.kondisi === "REDUP") {
        stage.classList.add("stage-redup");
        if (modeBadge) {
          modeBadge.className =
            "text-[11px] px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 font-mono font-bold";
          modeBadge.textContent = "REDUP";
        }
        if (ambientLabel) ambientLabel.textContent = "Ruangan Redup • Pencahayaan Kuning Hangat";
        if (powerSummary) powerSummary.textContent = "1 / 2 LED Menyala";
      } else {
        stage.classList.add("stage-gelap");
        if (modeBadge) {
          modeBadge.className =
            "text-[11px] px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/30 font-mono font-bold";
          modeBadge.textContent = "GELAP";
        }
        if (ambientLabel) ambientLabel.textContent = "Ruangan Gelap • Pencahayaan Penuh Kuning & Merah";
        if (powerSummary) powerSummary.textContent = "2 / 2 LED Menyala";
      }
    }

    const lampY = document.getElementById("lamp-yellow");
    const lampR = document.getElementById("lamp-red");
    if (lampY) lampY.classList.toggle("on", !!pkt.kuningON);
    if (lampR) lampR.classList.toggle("on", !!pkt.merahON);
    if (stage) {
      stage.classList.toggle("has-yellow", !!pkt.kuningON);
      stage.classList.toggle("has-red", !!pkt.merahON);
    }

    // Visual LED Kuning (GPIO 27)
    const bulbYellow = document.getElementById("svg-bulb-yellow");
    const filYellow = document.getElementById("svg-filament-yellow");
    const coneYellow = document.getElementById("cone-yellow");
    const floorYellow = document.getElementById("floor-yellow");
    const stateYellow = document.getElementById("lamp-card-yellow-state");
    const kDot = document.getElementById("kpi-kuning-dot");

    if (pkt.kuningON) {
      if (bulbYellow) bulbYellow.setAttribute("class", "bulb-glass bulb-yellow-on");
      if (filYellow) filYellow.setAttribute("opacity", "1");
      if (coneYellow) coneYellow.style.opacity = "1";
      if (floorYellow) floorYellow.classList.add("reflection-active");
      if (stateYellow) {
        stateYellow.className = "text-[11px] font-mono text-amber-300 font-semibold";
        stateYellow.textContent = "ON";
      }
      if (kDot) kDot.className = "w-2.5 h-2.5 rounded-full bg-amber-400 shadow-[0_0_10px_#facc15]";
    } else {
      if (bulbYellow) bulbYellow.setAttribute("class", "bulb-glass bulb-yellow-off");
      if (filYellow) filYellow.setAttribute("opacity", "0.2");
      if (coneYellow) coneYellow.style.opacity = "0";
      if (floorYellow) floorYellow.classList.remove("reflection-active");
      if (stateYellow) {
        stateYellow.className = "text-[11px] font-mono text-slate-400";
        stateYellow.textContent = "OFF";
      }
      if (kDot) kDot.className = "w-2.5 h-2.5 rounded-full bg-slate-600";
    }

    // Visual LED Merah (GPIO 25)
    const bulbRed = document.getElementById("svg-bulb-red");
    const filRed = document.getElementById("svg-filament-red");
    const coneRed = document.getElementById("cone-red");
    const floorRed = document.getElementById("floor-red");
    const stateRed = document.getElementById("lamp-card-red-state");
    const mDot = document.getElementById("kpi-merah-dot");

    if (pkt.merahON) {
      if (bulbRed) bulbRed.setAttribute("class", "bulb-glass bulb-red-on");
      if (filRed) filRed.setAttribute("opacity", "1");
      if (coneRed) coneRed.style.opacity = "1";
      if (floorRed) floorRed.classList.add("reflection-active");
      if (stateRed) {
        stateRed.className = "text-[11px] font-mono text-rose-300 font-semibold";
        stateRed.textContent = "ON";
      }
      if (mDot) mDot.className = "w-2.5 h-2.5 rounded-full bg-rose-500 shadow-[0_0_10px_#f43f5e]";
    } else {
      if (bulbRed) bulbRed.setAttribute("class", "bulb-glass bulb-red-off");
      if (filRed) filRed.setAttribute("opacity", "0.2");
      if (coneRed) coneRed.style.opacity = "0";
      if (floorRed) floorRed.classList.remove("reflection-active");
      if (stateRed) {
        stateRed.className = "text-[11px] font-mono text-slate-400";
        stateRed.textContent = "OFF";
      }
      if (mDot) mDot.className = "w-2.5 h-2.5 rounded-full bg-slate-600";
    }
  }

  // ==========================================================================
  // FILTER WAKTU KONSISTEN UNTUK GRAFIK DAN TABEL RIWAYAT
  // ==========================================================================
  function getTimeFilteredData() {
    if (timeFilterSeconds <= 0) return historyData;
    const cutoff = Date.now() - timeFilterSeconds * 1000;
    const withinWindow = historyData.filter((item) => item.epochMs >= cutoff);
    return withinWindow.length > 0 ? withinWindow : historyData.slice(-20);
  }

  function refreshChartsAndTable() {
    const timeFiltered = getTimeFilteredData();
    window.ChartsManager.update(timeFiltered);
    renderHistoryTable(timeFiltered);
  }

  function renderHistoryTable(sourceData) {
    const tbody = document.getElementById("history-table-body");
    const infoEl = document.getElementById("table-pagination-info");
    const pageEl = document.getElementById("page-indicator");
    const btnPrev = document.getElementById("btn-prev-page");
    const btnNext = document.getElementById("btn-next-page");

    const dataset = Array.isArray(sourceData) ? sourceData : getTimeFilteredData();
    const reversed = [...dataset].reverse();
    const filtered = reversed.filter((item) => {
      const matchCond = conditionFilter === "ALL" || item.kondisi === conditionFilter;
      if (!matchCond) return false;
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return (
        String(item.nilaiLDR).includes(q) ||
        String(item.persentaseCahaya).includes(q) ||
        item.kondisi.toLowerCase().includes(q) ||
        item.timeLabel.toLowerCase().includes(q) ||
        item.dateLabel.toLowerCase().includes(q)
      );
    });

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const startIdx = (currentPage - 1) * PAGE_SIZE;
    const pageRows = filtered.slice(startIdx, startIdx + PAGE_SIZE);

    if (pageRows.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="5" class="py-6 text-center text-slate-500">Belum ada data yang cocok dengan filter.</td>
        </tr>
      `;
    } else {
      tbody.innerHTML = pageRows
        .map((row, i) => {
          const num = filtered.length - (startIdx + i);
          const condBadge =
            row.kondisi === "TERANG"
              ? `<span class="px-2.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30 font-bold">TERANG</span>`
              : row.kondisi === "REDUP"
              ? `<span class="px-2.5 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 font-bold">REDUP</span>`
              : `<span class="px-2.5 py-0.5 rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/30 font-bold">GELAP</span>`;

          return `
            <tr>
              <td class="py-2.5 px-4 text-dim">${num}</td>
              <td class="py-2.5 px-4 text-sub">${row.dateLabel} <span class="text-blue-600 dark:text-sky-400 font-semibold">${row.timeLabel}</span></td>
              <td class="py-2.5 px-4 font-bold text-main">${row.nilaiLDR}</td>
              <td class="py-2.5 px-4 text-indigo-600 dark:text-indigo-300 font-semibold">${row.persentaseCahaya}%</td>
              <td class="py-2.5 px-4">${condBadge}</td>
            </tr>
          `;
        })
        .join("");
    }

    infoEl.textContent = `Menampilkan ${pageRows.length} dari ${filtered.length} data`;
    pageEl.textContent = `${currentPage} / ${totalPages}`;
    btnPrev.disabled = currentPage <= 1;
    btnNext.disabled = currentPage >= totalPages;
  }

  // ==========================================================================
  // MODE SIMULASI PENGUJIAN UI (SAAT ESP32 BELUM TERHUBUNG)
  // ==========================================================================
  function setSimulationState(active) {
    simulationMode = active;
    const panel = document.getElementById("sim-control-panel");
    const btn = document.getElementById("btn-sim-toggle");
    const label = document.getElementById("sim-btn-label");
    const dot = document.getElementById("sim-dot");

    if (simulationMode) {
      if (panel) panel.classList.remove("hidden");
      if (btn) {
        btn.className = "ui-chip";
      }
      if (label) label.textContent = "Simulasi: AKTIF";
      if (dot) dot.className = "w-2 h-2 rounded-full bg-emerald-500 animate-ping";
      startSimulationTimer();
    } else {
      if (panel) panel.classList.add("hidden");
      if (btn) {
        btn.className = "ui-chip opacity-60";
      }
      if (label) label.textContent = "Simulasi: NONAKTIF";
      if (dot) dot.className = "w-2 h-2 rounded-full bg-slate-500";
      stopSimulationTimer();
    }
  }

  function startSimulationTimer() {
    stopSimulationTimer();
    simIntervalId = setInterval(() => {
      if (!simulationMode || !autoRandomSim) return;
      const jitter = Math.floor(Math.random() * 70) - 35;
      const simulatedVal = Math.max(0, Math.min(4095, currentSimAdc + jitter));
      processIncomingTelemetry({ nilaiLDR: simulatedVal }, "SIM");
    }, window.MQTT_CONFIG.sensorThresholds.INTERVAL_MS || 3000);
  }

  function stopSimulationTimer() {
    if (simIntervalId) {
      clearInterval(simIntervalId);
      simIntervalId = null;
    }
  }

  function syncThemeUI() {
    const isDark = document.documentElement.classList.contains("dark");
    document.querySelectorAll(".theme-label").forEach((el) => {
      el.textContent = isDark ? "Light Mode" : "Dark Mode";
    });
    if (window.ChartsManager && typeof window.ChartsManager.applyTheme === "function") {
      window.ChartsManager.applyTheme(isDark);
    }
  }

  // ==========================================================================
  // PUBLIC API UNTUK EVENT HANDLERS DI HTML
  // ==========================================================================
  return {
    init() {
      loadHistory();
      window.ChartsManager.init();
      syncThemeUI();

      // Inisialisasi Koneksi Blynk Cloud (interval 3 detik sesuai smart_classroom.ino)
      window.BlynkService.init(
        (blynkPayload) => processIncomingTelemetry(blynkPayload, "BLYNK")
      );

      // Pastikan data awal tersedia dan segar agar grafik & tabel langsung sinkron
      const now = Date.now();
      const hasRecent = historyData.some((item) => now - item.epochMs <= 60000);
      if (historyData.length === 0 || !hasRecent) {
        [1250, 2650, 3840].forEach((sampleAdc, idx) => {
          const pkt = normalizeTelemetryPacket({
            nilaiLDR: sampleAdc,
            timestamp: new Date(now - (2 - idx) * 3000).toISOString()
          });
          historyData.push(pkt);
        });
        saveHistory();
      }

      const latest = historyData[historyData.length - 1];
      currentSimAdc = latest.nilaiLDR;
      const sliderEl = document.getElementById("sim-adc-slider");
      if (sliderEl) sliderEl.value = currentSimAdc;

      updateUnifiedLampAndSensorCard(latest);
      refreshChartsAndTable();
      startSimulationTimer();
    },

    setActiveNav(sectionKey) {
      ["dashboard", "monitoring", "history"].forEach((key) => {
        const el = document.getElementById(`nav-${key}`);
        if (el) {
          if (key === sectionKey) {
            el.classList.add("active");
          } else {
            el.classList.remove("active");
          }
        }
      });
    },

    toggleSimulationMode() {
      setSimulationState(!simulationMode);
    },

    toggleAutoRandomSim(checked) {
      autoRandomSim = checked;
    },

    onManualSliderInput(val) {
      currentSimAdc = parseInt(val, 10);
      processIncomingTelemetry({ nilaiLDR: currentSimAdc }, "SIM");
    },

    injectSimulatedADC(val) {
      currentSimAdc = parseInt(val, 10);
      const sliderEl = document.getElementById("sim-adc-slider");
      if (sliderEl) sliderEl.value = currentSimAdc;
      processIncomingTelemetry({ nilaiLDR: currentSimAdc }, "SIM");
    },

    toggleTheme() {
      const html = document.documentElement;
      const nextDark = !html.classList.contains("dark");
      html.classList.toggle("dark", nextDark);
      localStorage.setItem("smartclass_theme", nextDark ? "dark" : "light");
      syncThemeUI();
    },

    setTimeFilter(seconds) {
      timeFilterSeconds = seconds;
      currentPage = 1;
      [60, 300, 3600, 86400, 0].forEach((s) => {
        const btn = document.getElementById(`filter-${s}`);
        if (btn) {
          btn.className = s === seconds ? "ui-btn-filter active" : "ui-btn-filter";
        }
      });
      refreshChartsAndTable();
    },

    onSearchTable(q) {
      searchQuery = q;
      currentPage = 1;
      renderHistoryTable();
    },

    onFilterCondition(cond) {
      conditionFilter = cond;
      currentPage = 1;
      renderHistoryTable();
    },

    changePage(delta) {
      currentPage += delta;
      renderHistoryTable();
    },

    clearHistory() {
      historyData = [];
      localStorage.removeItem(STORAGE_KEY);
      processIncomingTelemetry({ nilaiLDR: currentSimAdc }, "SIM");
    },

    exportCSV() {
      const dataToExport = getTimeFilteredData();
      if (dataToExport.length === 0) return;
      const headers = [
        "Waktu",
        "ADC_LDR",
        "Persentase_Cahaya_Pct",
        "Kondisi_Ruangan"
      ];
      const rows = dataToExport.map((r) =>
        [
          `${r.dateLabel} ${r.timeLabel}`,
          r.nilaiLDR,
          r.persentaseCahaya,
          r.kondisi
        ].join(",")
      );
      const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows].join("\n");
      const link = document.createElement("a");
      link.setAttribute("href", encodeURI(csvContent));
      link.setAttribute("download", `smart_classroom_history_${Date.now()}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };
})();

window.App = App;
window.addEventListener("DOMContentLoaded", () => App.init());
