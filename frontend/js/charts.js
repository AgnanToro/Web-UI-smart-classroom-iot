/**
 * ============================================================================
 * CHARTS MODULE - REALTIME MONITORING ADC LDR & PERSENTASE CAHAYA (DUAL THEME)
 * ============================================================================
 */

const ChartsManager = (() => {
  let adcChart = null;
  let lightChart = null;

  function isDarkMode() {
    return document.documentElement.classList.contains("dark");
  }

  function getThemePalette(dark) {
    return dark
      ? {
          legend: "#cbd5e1",
          ticks: "#94a3b8",
          grid: "rgba(148, 163, 184, 0.10)",
          tooltipBg: "rgba(15, 23, 42, 0.96)",
          tooltipBorder: "rgba(56, 189, 248, 0.35)",
          tooltipTitle: "#f8fafc",
          tooltipBody: "#e2e8f0"
        }
      : {
          legend: "#334155",
          ticks: "#64748b",
          grid: "rgba(15, 23, 42, 0.07)",
          tooltipBg: "rgba(255, 255, 255, 0.96)",
          tooltipBorder: "rgba(37, 99, 235, 0.25)",
          tooltipTitle: "#0f172a",
          tooltipBody: "#334155"
        };
  }

  function areaGradient(r, g, b) {
    return (context) => {
      const { chart } = context;
      const { ctx, chartArea } = chart;
      if (!chartArea) return `rgba(${r}, ${g}, ${b}, 0.18)`;
      const grad = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
      grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.38)`);
      grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0.0)`);
      return grad;
    };
  }

  function buildCommonOptions(palette) {
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 280 },
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          labels: { color: palette.legend, font: { size: 11, family: "JetBrains Mono, monospace" } }
        },
        tooltip: {
          backgroundColor: palette.tooltipBg,
          borderColor: palette.tooltipBorder,
          borderWidth: 1,
          titleColor: palette.tooltipTitle,
          bodyColor: palette.tooltipBody
        }
      },
      scales: {
        x: {
          ticks: { color: palette.ticks, font: { size: 10, family: "JetBrains Mono, monospace" }, maxTicksLimit: 8 },
          grid: { color: palette.grid }
        }
      }
    };
  }

  function initCharts() {
    if (typeof Chart === "undefined") return;
    const palette = getThemePalette(isDarkMode());
    const common = buildCommonOptions(palette);

    const elAdc = document.getElementById("chart-adc");
    if (elAdc) {
      adcChart = new Chart(elAdc.getContext("2d"), {
        type: "line",
        data: {
          labels: [],
          datasets: [
            {
              label: "Nilai ADC LDR",
              data: [],
              borderColor: "#f59e0b",
              backgroundColor: areaGradient(245, 158, 11),
              borderWidth: 2.2,
              pointRadius: 0,
              pointHoverRadius: 5,
              pointBackgroundColor: "#f59e0b",
              tension: 0.35,
              fill: true
            }
          ]
        },
        options: {
          ...common,
          scales: {
            ...common.scales,
            y: {
              min: 0,
              max: 4095,
              ticks: { color: palette.ticks, font: { size: 10, family: "JetBrains Mono, monospace" } },
              grid: { color: palette.grid }
            }
          }
        }
      });
    }

    const elLight = document.getElementById("chart-light");
    if (elLight) {
      lightChart = new Chart(elLight.getContext("2d"), {
        type: "line",
        data: {
          labels: [],
          datasets: [
            {
              label: "Intensitas Cahaya (%)",
              data: [],
              borderColor: "#0ea5e9",
              backgroundColor: areaGradient(14, 165, 233),
              borderWidth: 2.2,
              pointRadius: 0,
              pointHoverRadius: 5,
              pointBackgroundColor: "#0ea5e9",
              tension: 0.35,
              fill: true
            }
          ]
        },
        options: {
          ...common,
          scales: {
            ...common.scales,
            y: {
              min: 0,
              max: 100,
              ticks: {
                color: palette.ticks,
                font: { size: 10, family: "JetBrains Mono, monospace" },
                callback: (v) => v + "%"
              },
              grid: { color: palette.grid }
            }
          }
        }
      });
    }
  }

  function applyTheme(dark) {
    const palette = getThemePalette(dark);
    [adcChart, lightChart].forEach((chart) => {
      if (!chart) return;
      chart.options.plugins.legend.labels.color = palette.legend;
      chart.options.plugins.tooltip.backgroundColor = palette.tooltipBg;
      chart.options.plugins.tooltip.borderColor = palette.tooltipBorder;
      chart.options.plugins.tooltip.titleColor = palette.tooltipTitle;
      chart.options.plugins.tooltip.bodyColor = palette.tooltipBody;
      chart.options.scales.x.ticks.color = palette.ticks;
      chart.options.scales.x.grid.color = palette.grid;
      chart.options.scales.y.ticks.color = palette.ticks;
      chart.options.scales.y.grid.color = palette.grid;
      chart.update("none");
    });
  }

  function updateAllCharts(filteredHistory) {
    const slice = filteredHistory.slice(-80);
    const labels = slice.map((item) => item.timeLabel);
    const adcData = slice.map((item) => item.nilaiLDR);
    const lightData = slice.map((item) => item.persentaseCahaya);

    if (adcChart) {
      adcChart.data.labels = labels;
      adcChart.data.datasets[0].data = adcData;
      adcChart.update("none");
    }

    if (lightChart) {
      lightChart.data.labels = labels;
      lightChart.data.datasets[0].data = lightData;
      lightChart.update("none");
    }
  }

  return {
    init: initCharts,
    update: updateAllCharts,
    applyTheme
  };
})();

window.ChartsManager = ChartsManager;
