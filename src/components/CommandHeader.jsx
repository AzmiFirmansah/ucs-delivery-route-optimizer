import { useEffect, useRef, useState } from "react";
import {
  Bike,
  Car,
  Footprints,
  Info,
  Loader2,
  Motorbike,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  RotateCcw,
  X,
} from "lucide-react";

const VEHICLE_MODE_OPTIONS = [
  { id: "driving", label: "Mobil", icon: Car },
  { id: "motorcycle", label: "Motor", icon: Motorbike },
  { id: "bicycle", label: "Sepeda", icon: Bike },
  { id: "pedestrian", label: "Jalan Kaki", icon: Footprints },
];

const GROUP_MEMBERS = [
  "Restu Azmi",
  "A. Hidayat",
  "Rizki Mulya",
  "Fauzan",
  "Jaed",
  "M. Rizki",
];

export default function CommandHeader({
  activePreset,
  onLoadPreset,
  onResetGraph,
  vehicleMode = "driving",
  onChangeVehicleMode,
  isSyncingRoads = false,
  onRunUCS,
  isAnimating = false,
  onPauseAnimation,
  isRouteStale,
  nodeCount,
  edgeCount,
  inspectorOpen,
  onToggleInspector,
}) {
  const [infoOpen, setInfoOpen] = useState(false);
  const infoRef = useRef(null);

  useEffect(() => {
    if (!infoOpen) return undefined;

    const handleClickOutside = (event) => {
      if (infoRef.current && !infoRef.current.contains(event.target)) {
        setInfoOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setInfoOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [infoOpen]);

  return (
    <header
      aria-label="Pita Komando Utama"
      className="h-14 shrink-0 relative z-[1100] bg-[#991B1B] text-[#FAF8F6] border-b border-[#7F1D1D] px-4 flex items-center justify-between gap-4 select-none"
    >
      {/* Identity & Active Graph Tally */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h1 className="text-[15px] font-bold tracking-tight text-[#FAF8F6] whitespace-nowrap">
            Papan Rute UCS
          </h1>
          <span className="hidden xl:inline text-xs text-[#F5D0D0] truncate">
            Pencarian Jalur Terdekat
          </span>
        </div>

        <span
          aria-hidden="true"
          className="h-4 w-px bg-[#B94A4A] shrink-0 hidden sm:block"
        />

        <div
          className="px-2 py-0.5 rounded-[3px] bg-[#7F1D1D] border border-[#B94A4A]/60 font-mono text-[11px] text-[#FAF8F6] tabular-nums shrink-0"
          title="Jumlah Node dan Edge pada graph aktif"
        >
          {nodeCount}N · {edgeCount}E
        </div>
      </div>

      {/* Preset Scenario Selector & Reset */}
      <div className="flex items-center gap-2 shrink-0">
        <div
          role="group"
          aria-label="Pilih skenario graph"
          className="inline-flex items-center rounded-[4px] bg-[#7F1D1D] p-0.5 border border-[#B94A4A]/50"
        >
          <button
            type="button"
            onClick={() => onLoadPreset("small")}
            aria-pressed={activePreset === "small"}
            className={`h-7 px-3 rounded-[3px] text-xs font-semibold transition-colors duration-150 cursor-pointer inline-flex items-center gap-1.5 ${
              activePreset === "small"
                ? "bg-[#141111] text-[#F5F0EE]"
                : "text-[#F5D0D0] hover:text-[#FAF8F6]"
            }`}
          >
            <span>Skenario Kecil</span>
            <span
              className={`font-mono text-[10px] tabular-nums ${
                activePreset === "small"
                  ? "text-[#FCA5A5]"
                  : "text-[#F5D0D0]/80"
              }`}
            >
              5
            </span>
          </button>

          <button
            type="button"
            onClick={() => onLoadPreset("large")}
            aria-pressed={activePreset === "large"}
            className={`h-7 px-3 rounded-[3px] text-xs font-semibold transition-colors duration-150 cursor-pointer inline-flex items-center gap-1.5 ${
              activePreset === "large"
                ? "bg-[#141111] text-[#F5F0EE]"
                : "text-[#F5D0D0] hover:text-[#FAF8F6]"
            }`}
          >
            <span>Skenario Besar</span>
            <span
              className={`font-mono text-[10px] tabular-nums ${
                activePreset === "large"
                  ? "text-[#FCA5A5]"
                  : "text-[#F5D0D0]/80"
              }`}
            >
              8
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={onResetGraph}
          title="Kosongkan seluruh node dan edge pada peta"
          className="h-8 px-2.5 rounded-[4px] border border-[#B94A4A]/70 bg-transparent hover:bg-[#7F1D1D] text-xs font-medium text-[#FAF8F6] inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span className="hidden md:inline">Reset</span>
        </button>

        <span
          aria-hidden="true"
          className="h-4 w-px bg-[#B94A4A] shrink-0 hidden lg:block"
        />

        <div
          role="group"
          aria-label="Pilih moda kendaraan"
          className="inline-flex items-center rounded-[4px] bg-[#7F1D1D] p-0.5 border border-[#B94A4A]/50"
        >
          {VEHICLE_MODE_OPTIONS.map((mode) => {
            const Icon = mode.icon;
            const isActive = vehicleMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => onChangeVehicleMode?.(mode.id)}
                aria-pressed={isActive}
                title={`Gunakan jalur ${mode.label.toLowerCase()}`}
                className={`h-7 px-2.5 rounded-[3px] text-xs font-semibold transition-colors duration-150 cursor-pointer inline-flex items-center gap-1.5 ${
                  isActive
                    ? "bg-[#141111] text-[#F5F0EE]"
                    : "text-[#F5D0D0] hover:text-[#FAF8F6]"
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isActive ? "text-[#FCA5A5]" : "text-[#F5D0D0]"
                  }`}
                  strokeWidth={1.75}
                />
                <span className="hidden xl:inline">{mode.label}</span>
              </button>
            );
          })}
          {isSyncingRoads && (
            <span
              className="px-1.5 text-[#FCA5A5] inline-flex items-center"
              title="Menyesuaikan ruas jalan..."
              aria-label="Menyesuaikan ruas jalan"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} />
            </span>
          )}
        </div>
      </div>

      {/* Primary Action & Inspector Toggle */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={isAnimating ? onPauseAnimation : onRunUCS}
          title={
            isAnimating
              ? "Jeda simulasi UCS (Spasi)"
              : "Jalankan pencarian jalur terdekat UCS"
          }
          className={`h-9 px-4 rounded-[4px] bg-[#141111] hover:bg-[#1E1919] active:bg-[#0A0808] text-[#F5F0EE] text-xs font-semibold inline-flex items-center gap-2 transition-colors duration-150 cursor-pointer border ${
            isAnimating ? "border-[#DC2626]" : "border-[#F5F0EE]/20"
          }`}
        >
          {isAnimating ? (
            <>
              <Pause
                className="w-3.5 h-3.5 text-[#DC2626]"
                strokeWidth={2.25}
              />
              <span>Jeda Simulasi</span>
            </>
          ) : (
            <>
              <Play
                className="w-3.5 h-3.5 fill-current text-[#DC2626]"
                strokeWidth={1.75}
              />
              <span>
                {isRouteStale ? "Hitung Ulang UCS" : "Jalankan Algoritma UCS"}
              </span>
            </>
          )}
        </button>

        <div ref={infoRef} className="relative">
          <button
            type="button"
            onClick={() => setInfoOpen((prev) => !prev)}
            aria-expanded={infoOpen}
            aria-haspopup="dialog"
            title="Informasi Kelompok 5"
            aria-label="Informasi Kelompok 5"
            className={`w-9 h-9 rounded-[4px] border flex items-center justify-center transition-colors duration-150 cursor-pointer ${
              infoOpen
                ? "bg-[#141111] border-[#141111] text-[#FCA5A5]"
                : "border-[#B94A4A]/70 bg-[#7F1D1D]/50 hover:bg-[#7F1D1D] text-[#FAF8F6]"
            }`}
          >
            <Info className="w-4 h-4" strokeWidth={1.75} />
          </button>

          {infoOpen && (
            <div
              role="dialog"
              aria-label="Anggota Kel. 5 Algoritma UCS"
              className="absolute right-0 top-full mt-2 w-64 rounded-[4px] bg-[#141111] text-[#F5F0EE] border border-[#332B2B] shadow-xl overflow-hidden z-[1200] select-text"
            >
              <div className="px-3.5 py-2.5 bg-[#1E1919] border-b border-[#332B2B] flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-bold text-[#F5F0EE] leading-tight">
                    Kel. 5 Algoritma UCS
                  </h2>
                  <p className="text-[10px] text-[#B3A6A2] mt-0.5">
                    Daftar Anggota Kelompok
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInfoOpen(false)}
                  aria-label="Tutup informasi kelompok"
                  className="p-0.5 rounded text-[#B3A6A2] hover:text-[#F5F0EE] hover:bg-[#332B2B] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>

              <ol className="divide-y divide-[#332B2B] text-xs">
                {GROUP_MEMBERS.map((name, idx) => (
                  <li
                    key={name}
                    className="px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#1E1919] transition-colors"
                  >
                    <span className="font-mono text-[11px] font-semibold text-[#FCA5A5] tabular-nums w-4 shrink-0">
                      {idx + 1}.
                    </span>
                    <span className="font-medium text-[#F5F0EE]">{name}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleInspector}
          aria-expanded={inspectorOpen}
          title={
            inspectorOpen
              ? "Sembunyikan panel inspektor"
              : "Tampilkan panel inspektor"
          }
          aria-label={
            inspectorOpen
              ? "Sembunyikan panel inspektor"
              : "Tampilkan panel inspektor"
          }
          className="w-9 h-9 rounded-[4px] border border-[#B94A4A]/70 bg-[#7F1D1D]/50 hover:bg-[#7F1D1D] text-[#FAF8F6] flex items-center justify-center transition-colors duration-150 cursor-pointer"
        >
          {inspectorOpen ? (
            <PanelRightClose className="w-4 h-4" strokeWidth={1.75} />
          ) : (
            <PanelRightOpen className="w-4 h-4" strokeWidth={1.75} />
          )}
        </button>
      </div>
    </header>
  );
}
