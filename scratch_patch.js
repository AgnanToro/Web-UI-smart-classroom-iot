const fs = require("fs");
const p = "frontend/index.html";
let h = fs.readFileSync(p, "utf8");
const a = h.indexOf('<div id="lamp-stage"');
const b = h.indexOf("<!-- Data LDR -->");
if (a < 0 || b < 0) throw new Error("markers");

const wood = `<linearGradient id="wood" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8a5f38"/><stop offset="0.5" stop-color="#c4915c"/><stop offset="1" stop-color="#8a5f38"/></linearGradient>
                    <linearGradient id="shade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#101216"/><stop offset="0.45" stop-color="#2a2d34"/><stop offset="1" stop-color="#101216"/></linearGradient>`;

const stage = `<div id="lamp-stage" class="lamp-stage stage-redup has-yellow h-full flex flex-col">
            <div class="flex items-start justify-between p-5 pb-0 relative z-20">
              <div>
                <div class="text-lg font-semibold text-white leading-tight">Smart Lamp</div>
                <div id="stage-power-summary" class="text-xs text-slate-400 mt-0.5">1 / 2 LED Menyala</div>
              </div>
              <div class="stage-toggle" aria-hidden="true"><span></span></div>
            </div>

            <div class="flex-1 flex items-start justify-center gap-10 sm:gap-20 px-4 pt-3 pb-4 relative">
              <div class="ceiling-rail"></div>

              <!-- LED Kuning (GPIO 27) -->
              <div id="lamp-yellow" class="lamp lamp-yellow on">
                <div id="cone-yellow" class="lamp-cone light-cone-yellow" style="opacity:1"></div>
                <div class="lamp-swing">
                  <svg class="w-28 sm:w-32 overflow-visible" viewBox="0 0 160 190">
                    <defs>
                      ${wood}
                    </defs>
                    <line x1="80" y1="0" x2="80" y2="52" stroke="#6b7280" stroke-width="2.5" />
                    <rect x="72" y="48" width="16" height="9" rx="2" fill="#1b1d23" />
                    <rect x="46" y="57" width="68" height="34" rx="5" fill="url(#shade)" />
                    <rect x="46" y="91" width="68" height="30" rx="3" fill="url(#wood)" />
                    <ellipse cx="80" cy="121" rx="34" ry="5" fill="#3b2a1a" />
                    <circle id="svg-bulb-yellow" cx="80" cy="124" r="11" class="bulb-glass bulb-yellow-on" stroke-width="2" />
                    <path id="svg-filament-yellow" d="M75 124 Q80 116 85 124" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" opacity="1" />
                  </svg>
                </div>
                <div id="floor-yellow" class="floor-reflection reflection-active w-24 sm:w-28 bg-amber-400/60"></div>
                <div class="mt-3 flex items-center gap-2 text-xs">
                  <span id="kpi-kuning-dot" class="w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_8px_#facc15]"></span>
                  <span class="font-semibold text-amber-300">Kuning</span>
                  <span class="text-slate-500 font-mono">GPIO 27</span>
                </div>
                <div id="lamp-card-yellow-state" class="text-[11px] font-mono text-amber-300 mt-0.5">ON</div>
              </div>

              <!-- LED Merah (GPIO 25) -->
              <div id="lamp-red" class="lamp lamp-red">
                <div id="cone-red" class="lamp-cone light-cone-red" style="opacity:0"></div>
                <div class="lamp-swing">
                  <svg class="w-28 sm:w-32 overflow-visible" viewBox="0 0 160 190">
                    <defs></defs>
                    <line x1="80" y1="0" x2="80" y2="84" stroke="#6b7280" stroke-width="2.5" />
                    <rect x="71" y="80" width="18" height="14" rx="2" fill="url(#wood)" />
                    <path d="M80 94 C62 94 56 112 44 134 L116 134 C104 112 98 94 80 94 Z" fill="url(#shade)" />
                    <ellipse cx="80" cy="134" rx="36" ry="5" fill="#0b0c0f" />
                    <circle id="svg-bulb-red" cx="80" cy="141" r="14" class="bulb-glass bulb-red-off" stroke-width="2" />
                    <path id="svg-filament-red" d="M74 142 Q80 132 86 142" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" opacity="0.2" />
                  </svg>
                </div>
                <div id="floor-red" class="floor-reflection w-24 sm:w-28 bg-rose-500/60"></div>
                <div class="mt-3 flex items-center gap-2 text-xs">
                  <span id="kpi-merah-dot" class="w-2 h-2 rounded-full bg-slate-600"></span>
                  <span class="font-semibold text-rose-300">Merah</span>
                  <span class="text-slate-500 font-mono">GPIO 25</span>
                </div>
                <div id="lamp-card-red-state" class="text-[11px] font-mono text-slate-500 mt-0.5">OFF</div>
              </div>
            </div>

            <!-- Pill bawah (ADC) -->
            <div class="m-4 mt-0 relative z-20 flex items-center gap-3 px-4 h-12 rounded-2xl bg-black/35 border border-white/10">
              <svg class="w-5 h-5 text-amber-300 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/></svg>
              <span class="text-xs text-slate-400">LDR</span>
              <span id="stage-adc-pill" class="ml-auto text-sm font-mono font-semibold text-white">ADC: 2650 (35.3%)</span>
            </div>
          </div>
        </div>

        `;
h = h.slice(0, a) + stage + h.slice(b);
fs.writeFileSync(p, h);
console.log("ok");
