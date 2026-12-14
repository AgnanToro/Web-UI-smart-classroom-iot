/**
 * ============================================================================
 * CHARTS MODULE - REALTIME MONITORING ADC LDR & PERSENTASE CAHAYA
 * ============================================================================
 * 1. Grafik Nilai ADC LDR terhadap Waktu (0 - 4095)
 * 2. Grafik Persentase Intensitas Cahaya (0% - 100%)
 */

const ChartsManager = (() => {
  let adcChart = null;
  let lightChart = null;

  const commonOptions = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 300 },
    interaction: { mode: "index", intersect: false },
    plugins: {
      legend: {
        labels: { color: "#cbd5e1", font: { size: 11, family: "monospace" } }
      },
      tooltip: {
        backgroundColor: "rgba(15, 23, 42, 0.95)",
        borderColor: "rgba(99, 102, 241, 0.35)",
        borderWidth: 1,
        titleColor: "#f8fafc",
        bodyColor: "#e2e8f0"
      }
    },
    scales: {
      x: {
        ticks: { color: "#64748b", font: { size: 10, family: "monospace" }, maxTicksLimit: 8 },
        grid: { color: "rgba(148, 163, 184, 0.07)" }
      }
    }
  };

  function areaGradient(r, g, b) {
    return (context) => {
      const { chart } = context;
      const { ctx, chartArea } = chart;
      if (!chartArea) return `rgba(${r}, ${g}, ${b}, 0.2)`;
      const grad = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
      grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.5)`);
      grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      return grad;
    };
  }

  function initCharts() {
    if (typeof Chart === "undefined") return;

    // 1. Grafik Nilai ADC LDR (0-4095)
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
              borderWidth: 2,
              pointRadius: 0,
              pointHoverRadius: 5,
              pointBackgroundColor: "#fff",
              tension: 0.35,
              fill: true
            }
          ]
        },
        options: {
          ...commonOptions,
          scales: {
            ...commonOptions.scales,
            y: {
              min: 0,
              max: 4095,
              ticks: { color: "#94a3b8", font: { size: 10, family: "monospace" } },
              grid: { color: "rgba(148, 163, 184, 0.07)" }
            }
          }
        }
      });
    }

    // 2. Grafik Persentase Intensitas Cahaya (%)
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
              borderColor: "#a3e635",
              backgroundColor: areaGradient(163, 230, 53),
              borderWidth: 2,
              pointRadius: 0,
              pointHoverRadius: 5,
              pointBackgroundColor: "#fff",
              tension: 0.35,
              fill: true
            }
          ]
        },
        options: {
          ...commonOptions,
          scales: {
            ...commonOptions.scales,
            y: {
              min: 0,
              max: 100,
              ticks: {
                color: "#94a3b8",
                font: { size: 10, family: "monospace" },
                callback: (v) => v + "%"
              },
              grid: { color: "rgba(148, 163, 184, 0.07)" }
            }
          }
        }
      });
    }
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
    update: updateAllCharts
  };
})();

window.ChartsManager = ChartsManager;
