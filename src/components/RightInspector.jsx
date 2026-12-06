import { Fragment, useMemo } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ListTree,
  MapPinCheck,
  SlidersHorizontal,
  TableProperties,
  Trash2,
  Undo2,
} from "lucide-react";

const ROUTE_END_OPTIONS = [
  { value: false, label: "Berhenti di Tujuan", icon: MapPinCheck },
  { value: true, label: "Kembali ke Depot", icon: Undo2 },
];

const WEIGHT_CONTROLS = [
  { key: "w1", symbol: "w1", label: "Jarak", unit: "km" },
  { key: "w2", symbol: "w2", label: "Waktu", unit: "mnt" },
  { key: "w3", symbol: "w3", label: "Paket", unit: "pkt" },
];

const TABS = [
  { id: "summary", label: "Hasil & Metrik", icon: Activity },
  { id: "trace", label: "Log Open/Closed", icon: ListTree },
  { id: "benchmark", label: "Benchmark", icon: TableProperties },
];

export default function RightInspector({
  weights,
  onWeightChange,
  onResetWeights,
  returnToDepot = true,
  onReturnToDepotChange,
  isRouteStale,
  activeTab,
  onSelectTab,
  ucsResult,
  benchmarkHistory = [],
  onClearBenchmark,
}) {
  const totalWeight = weights.w1 + weights.w2 + weights.w3;
  const isDefaultWeights =
    Math.abs(weights.w1 - 0.4) < 0.001 &&
    Math.abs(weights.w2 - 0.4) < 0.001 &&
    Math.abs(weights.w3 - 0.2) < 0.001;

  return (
    <aside
      aria-label="Inspektor Bobot dan Analisis UCS"
      className="w-[430px] shrink-0 h-full bg-[#141111] border-l border-[#332B2B] flex flex-col select-none"
    >
      {/* Top Section: Composite Cost Weights */}
      <section
        aria-labelledby="section-weights"
        className="px-4 py-3.5 border-b border-[#332B2B] shrink-0"
      >
        <div className="flex items-center justify-between mb-2.5">
          <h2
            id="section-weights"
            className="text-xs font-bold text-[#F5F0EE] flex items-center gap-1.5"
          >
            <SlidersHorizontal
              className="w-3.5 h-3.5 text-[#F87171]"
              strokeWidth={1.75}
            />
            Bobot Composite Cost
          </h2>
          <div className="flex items-center gap-2.5">
            {!isDefaultWeights && onResetWeights && (
              <button
                type="button"
                onClick={onResetWeights}
                className="text-[11px] font-semibold text-[#FCA5A5] hover:text-[#FECACA] cursor-pointer"
              >
                Default
              </button>
            )}
            <span className="font-mono text-[11px] text-[#B3A6A2] tabular-nums">
              Σ = {totalWeight.toFixed(2)}
            </span>
          </div>
        </div>

        <div className="space-y-2">
          {WEIGHT_CONTROLS.map(({ key, symbol, label, unit }) => {
            const val = weights[key];
            return (
              <div
                key={key}
                className="grid grid-cols-[124px_1fr_40px] items-center gap-2.5"
              >
                <label
                  htmlFor={`slider-${key}`}
                  className="text-xs text-[#F5F0EE] flex items-center gap-1.5 truncate"
                >
                  <span className="font-mono text-[11px] font-semibold text-[#FCA5A5] w-5 shrink-0">
                    {symbol}
                  </span>
                  <span className="font-medium truncate">{label}</span>
                  <span className="font-mono text-[10px] text-[#B3A6A2]">
                    ({unit})
                  </span>
                </label>
                <input
                  id={`slider-${key}`}
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={val}
                  onChange={(e) =>
                    onWeightChange(key, parseFloat(e.target.value))
                  }
                  className="weight-slider w-full block"
                />
                <span className="font-mono text-xs font-semibold text-[#F5F0EE] tabular-nums text-right">
                  {val.toFixed(2)}
                </span>
              </div>
            );
          })}
        </div>

        {totalWeight <= 0 && (
          <p className="mt-2 px-2.5 py-1.5 rounded-[3px] bg-[#2D1415] border border-[#7F1D1D] text-[11px] text-[#FCA5A5]">
            Minimal satu bobot harus lebih besar dari 0.00 agar biaya edge valid.
          </p>
        )}

        {/* Active Cost Formula Strip */}
        <div className="mt-3 px-2.5 py-2 rounded-[3px] bg-[#1E1919] border border-[#332B2B]">
          <div className="flex items-center justify-between gap-2 mb-0.5">
            <span className="text-[10px] font-semibold text-[#B3A6A2]">
              Rumus Biaya per Edge
            </span>
            {isRouteStale && (
              <span className="text-[10px] font-semibold text-[#FCA5A5]">
                Parameter berubah — hitung ulang
              </span>
            )}
          </div>
          <code className="block font-mono text-[11px] leading-snug text-[#F5F0EE] tabular-nums break-words">
            Cost(u, v) = ({weights.w1.toFixed(2)} × normJarak) + (
            {weights.w2.toFixed(2)} × normWaktu) + ({weights.w3.toFixed(2)} ×
            rasioMuatan × normJarak)
          </code>
        </div>

        {/* Route Ending Mode */}
        <fieldset className="mt-3">
          <legend className="text-[11px] font-semibold text-[#F5F0EE] mb-1.5">
            Akhir Rute Kurir
          </legend>
          <div
            role="radiogroup"
            aria-label="Akhir rute kurir"
            className="grid grid-cols-2 rounded-[3px] border border-[#332B2B] overflow-hidden"
          >
            {ROUTE_END_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const isActive = returnToDepot === opt.value;
              return (
                <button
                  key={opt.label}
                  type="button"
                  role="radio"
                  aria-checked={isActive}
                  onClick={() => onReturnToDepotChange?.(opt.value)}
                  className={`h-8 px-2 text-[11px] inline-flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#EF4444] ${
                    isActive
                      ? "bg-[#991B1B] text-[#FAF8F6] font-semibold"
                      : "bg-[#1E1919] text-[#B3A6A2] hover:bg-[#282222] hover:text-[#F5F0EE] font-medium"
                  } ${opt.value ? "" : "border-r border-[#332B2B]"}`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-[10px] leading-snug text-[#B3A6A2]">
            {returnToDepot
              ? "Goal: semua lokasi terkunjungi dan kurir sudah tiba lagi di Depot."
              : "Goal: semua lokasi terkunjungi; rute berakhir di lokasi terakhir."}
          </p>
        </fieldset>
      </section>

      {/* Bottom Section: Tabbed Ledger */}
      <div className="flex-1 flex flex-col min-h-0">
        {/* Tab Bar */}
        <div
          role="tablist"
          aria-label="Tab analisis UCS"
          className="h-10 px-2 bg-[#1E1919] border-b border-[#332B2B] flex items-stretch gap-1 shrink-0"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isSelected = activeTab === tab.id;
            const countBadge =
              tab.id === "benchmark" && benchmarkHistory.length > 0
                ? benchmarkHistory.length
                : tab.id === "trace" && ucsResult?.traceLogs?.length > 0
                  ? ucsResult.traceLogs.length
                  : null;

            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => onSelectTab(tab.id)}
                className={`px-2.5 text-xs inline-flex items-center gap-1.5 border-b-2 transition-colors duration-150 cursor-pointer ${
                  isSelected
                    ? "border-[#EF4444] text-[#F5F0EE] font-semibold bg-[#141111]"
                    : "border-transparent text-[#B3A6A2] hover:text-[#F5F0EE] font-medium"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>{tab.label}</span>
                {countBadge !== null && (
                  <span
                    className={`px-1.5 py-0.2 rounded-[2px] font-mono text-[10px] tabular-nums ${
                      isSelected
                        ? "bg-[#2D1415] text-[#FCA5A5] font-semibold"
                        : "bg-[#282222] text-[#B3A6A2]"
                    }`}
                  >
                    {countBadge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Active Tab Content */}
        <div
          role="tabpanel"
          className="flex-1 overflow-y-auto px-4 py-3.5 bg-[#141111]"
        >
          {activeTab === "summary" && (
            <SummaryTab ucsResult={ucsResult} isRouteStale={isRouteStale} />
          )}
          {activeTab === "trace" && <TraceTab ucsResult={ucsResult} />}
          {activeTab === "benchmark" && (
            <BenchmarkTab
              benchmarkHistory={benchmarkHistory}
              onClearBenchmark={onClearBenchmark}
            />
          )}
        </div>
      </div>
    </aside>
  );
}

/* ============================================================================
 * TAB 1: HASIL & METRIK
 * ========================================================================== */
function SummaryTab({ ucsResult, isRouteStale = false }) {
  if (!ucsResult) {
    return <SummaryEmptyState />;
  }

  if (!ucsResult.success) {
    return (
      <div
        role="alert"
        className="p-3.5 rounded-[4px] bg-[#2D1415] border border-[#7F1D1D] text-[#FCA5A5] flex items-start gap-2.5"
      >
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
        <div className="text-xs leading-relaxed">
          <h3 className="font-bold text-[#FECACA]">
            Rute Tidak Dapat Dihitung
          </h3>
          <p className="mt-1">{ucsResult.error}</p>
        </div>
      </div>
    );
  }

  const { route, metrics, scenarioName } = ucsResult;
  const firstVisitOrder = new Map();
  route.visitedStopsOrder.forEach((id, idx) =>
    firstVisitOrder.set(id, idx + 1),
  );

  const expansionPct =
    metrics.theoreticalStateSpace > 0
      ? Math.min(
          100,
          (metrics.expandedNodes / metrics.theoreticalStateSpace) * 100,
        )
      : 0;

  return (
    <div className="space-y-3.5">
      {/* Scenario Title & Status */}
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-bold text-[#F5F0EE] truncate">
          {scenarioName || "Hasil Rute UCS"}
        </h3>
        <span
          className={`px-2 py-0.5 rounded-[3px] border text-[10px] font-semibold shrink-0 ${
            isRouteStale
              ? "bg-[#1E1919] border-[#332B2B] text-[#B3A6A2]"
              : "bg-[#2D1415] border-[#7F1D1D] text-[#FCA5A5]"
          }`}
        >
          {isRouteStale ? "Perlu Hitung Ulang" : "Optimal"}
        </span>
      </div>

      {/* Route Sequence Strip */}
      <div>
        <div className="text-[11px] font-semibold text-[#B3A6A2] mb-1.5">
          Urutan Kunjungan
        </div>
        <div className="p-2.5 rounded-[4px] bg-[#1E1919] border border-[#332B2B] flex items-center flex-wrap gap-1.5">
          {route.pathNodes.map((node, index) => {
            const isDepot = node.type === "depot";
            const orderNum = firstVisitOrder.get(node.id);
            return (
              <Fragment key={`${node.id}-${index}`}>
                {index > 0 && (
                  <ArrowRight
                    className="w-3 h-3 text-[#8C7E7A] shrink-0"
                    strokeWidth={1.75}
                  />
                )}
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] text-[11px] font-medium border ${
                    isDepot
                      ? "bg-[#282222] border-[#453B3B] text-[#F5F0EE]"
                      : "bg-[#141111] border-[#332B2B] text-[#F5F0EE]"
                  }`}
                >
                  {!isDepot && orderNum && (
                    <span className="font-mono text-[10px] font-bold text-[#F87171]">
                      #{orderNum}
                    </span>
                  )}
                  <span>{node.name}</span>
                </span>
              </Fragment>
            );
          })}
        </div>
      </div>

      {/* Route Summary Ledger */}
      <div className="border border-[#332B2B] rounded-[4px] overflow-hidden bg-[#141111]">
        <div className="px-3 py-1.5 bg-[#1E1919] border-b border-[#332B2B] text-[11px] font-semibold text-[#F5F0EE]">
          Ringkasan Rute
        </div>
        <div className="grid grid-cols-2 divide-x divide-y divide-[#332B2B]">
          <MetricCell
            label="Total Cost"
            value={route.totalCost.toFixed(4)}
            accent
          />
          <MetricCell
            label="Total Jarak"
            value={`${route.totalDistanceKm.toFixed(2)} km`}
          />
          <MetricCell
            label="Total Waktu"
            value={`${route.totalDurationMin.toFixed(1)} mnt`}
          />
          <MetricCell
            label="Total Muatan"
            value={`${route.totalPackages} paket`}
          />
        </div>
      </div>

      {/* Visited Node Counts */}
      <div className="border border-[#332B2B] rounded-[4px] overflow-hidden bg-[#141111]">
        <div className="px-3 py-1.5 bg-[#1E1919] border-b border-[#332B2B] text-[11px] font-semibold text-[#F5F0EE]">
          Node yang Dikunjungi
        </div>
        <div className="grid grid-cols-3 divide-x divide-[#332B2B]">
          <MetricCell
            label="Node pada Rute"
            value={route.nodesOnRouteCount}
            emphasis
          />
          <MetricCell label="Node Unik" value={route.uniqueNodesOnRoute} />
          <MetricCell label="Segmen Edge" value={route.segmentCount} />
        </div>
        <p className="px-3 py-2 border-t border-[#332B2B] text-[10px] leading-snug text-[#B3A6A2]">
          {route.revisitCount > 0
            ? `${route.revisitCount} kali node dilewati ulang sebagai jalur penghubung (lebih murah atau tidak ada edge langsung). `
            : ""}
          {route.returnToDepot
            ? "Rute ditutup kembali ke Depot. "
            : "Rute berakhir di lokasi pengantaran terakhir. "}
          Angka Closed List di bawah adalah jumlah <em>state</em> (node,
          bitmask) yang diekspansi UCS, bukan node fisik.
        </p>
      </div>

      {/* Per-Segment Cost Breakdown */}
      <SegmentCostTable route={route} />

      {/* State-Space Burden (UCS Weakness Proof) */}
      <div className="border border-[#7F1D1D] rounded-[4px] overflow-hidden bg-[#141111]">
        <div className="px-3 py-1.5 bg-[#2D1415] border-b border-[#7F1D1D] flex items-center justify-between">
          <span className="text-[11px] font-bold text-[#FCA5A5]">
            Beban State-Space · Blind Search
          </span>
          <span className="font-mono text-[10px] font-semibold text-[#FECACA]">
            O(N · 2^N)
          </span>
        </div>

        <div className="grid grid-cols-3 divide-x divide-[#332B2B]">
          <MetricCell
            label="Closed List (State)"
            value={metrics.expandedNodes.toLocaleString("id-ID")}
            emphasis
          />
          <MetricCell
            label="Max Open List"
            value={metrics.maxQueueSize.toLocaleString("id-ID")}
            accent
          />
          <MetricCell
            label="Waktu"
            value={`${metrics.executionTimeMs.toFixed(2)} ms`}
          />
        </div>

        {/* Geometric Expansion Ratio Bar */}
        <div className="px-3 py-2.5 border-t border-[#332B2B] bg-[#1E1919]/70">
          <div className="flex items-baseline justify-between gap-2 font-mono text-[11px] tabular-nums mb-1.5">
            <span className="font-sans text-[11px] font-medium text-[#B3A6A2]">
              Rasio Ekspansi Ruang State
            </span>
            <span className="font-semibold text-[#F5F0EE]">
              {metrics.expandedNodes.toLocaleString("id-ID")} /{" "}
              {metrics.theoreticalStateSpace.toLocaleString("id-ID")} (
              {expansionPct.toFixed(1)}%)
            </span>
          </div>
          <div
            className="h-2 w-full rounded-[2px] bg-[#282222] overflow-hidden"
            role="progressbar"
            aria-valuenow={Math.round(expansionPct)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Persentase ruang state yang diekspansi"
          >
            <div
              className="h-full bg-[#DC2626] transition-all duration-200"
              style={{ width: `${Math.max(2, expansionPct)}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function SegmentCostTable({ route }) {
  const nameById = new Map(route.pathNodes.map((n) => [n.id, n.name]));

  return (
    <div className="border border-[#332B2B] rounded-[4px] overflow-hidden bg-[#141111]">
      <div className="px-3 py-1.5 bg-[#1E1919] border-b border-[#332B2B] flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-[#F5F0EE]">
          Rincian Cost per Segmen
        </span>
        <span className="font-mono text-[10px] text-[#B3A6A2]">
          Σ Cost = Total Cost
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-[11px] tabular-nums">
          <thead>
            <tr className="text-left text-[10px] text-[#B3A6A2] border-b border-[#332B2B]">
              <th scope="col" className="px-2 py-1 font-medium w-6">
                #
              </th>
              <th scope="col" className="px-2 py-1 font-medium">
                Segmen
              </th>
              <th scope="col" className="px-2 py-1 font-medium text-right">
                km
              </th>
              <th scope="col" className="px-2 py-1 font-medium text-right">
                mnt
              </th>
              <th
                scope="col"
                className="px-2 py-1 font-medium text-right"
                title="Sisa paket yang dibawa kurir saat melintasi segmen"
              >
                Muatan
              </th>
              <th scope="col" className="px-2 py-1 font-medium text-right">
                Cost
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#332B2B]">
            {route.pathEdges.map((seg, idx) => (
              <tr key={`${seg.edgeId}-${idx}`} className="text-[#F5F0EE]">
                <td className="px-2 py-1 font-mono text-[#B3A6A2]">
                  {idx + 1}
                </td>
                <td className="px-2 py-1 leading-snug">
                  {nameById.get(seg.from) ?? seg.from}
                  <ArrowRight
                    className="inline w-3 h-3 mx-1 text-[#8C7E7A] align-[-2px]"
                    strokeWidth={1.75}
                    aria-label="ke"
                  />
                  {nameById.get(seg.to) ?? seg.to}
                </td>
                <td className="px-2 py-1 font-mono text-right">
                  {seg.distanceKm.toFixed(2)}
                </td>
                <td className="px-2 py-1 font-mono text-right">
                  {seg.durationMin.toFixed(1)}
                </td>
                <td className="px-2 py-1 font-mono text-right">
                  {seg.loadPackages}
                </td>
                <td className="px-2 py-1 font-mono text-right font-semibold">
                  {seg.stepCost.toFixed(4)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-[#332B2B] bg-[#1E1919] font-semibold text-[#F5F0EE]">
              <td className="px-2 py-1" colSpan={2}>
                Total
              </td>
              <td className="px-2 py-1 font-mono text-right">
                {route.totalDistanceKm.toFixed(2)}
              </td>
              <td className="px-2 py-1 font-mono text-right">
                {route.totalDurationMin.toFixed(1)}
              </td>
              <td className="px-2 py-1" />
              <td className="px-2 py-1 font-mono text-right text-[#F87171]">
                {route.totalCost.toFixed(4)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function MetricCell({ label, value, accent = false, emphasis = false }) {
  return (
    <div className="px-3 py-2">
      <div className="text-[10px] font-medium text-[#B3A6A2] leading-tight truncate">
        {label}
      </div>
      <div
        className={`font-mono text-[13px] font-bold tabular-nums mt-0.5 ${
          accent
            ? "text-[#F87171]"
            : emphasis
              ? "text-[#F5F0EE]"
              : "text-[#DFD5D1]"
        }`}
      >
        {value}
      </div>
    </div>
  );
}

function SummaryEmptyState() {
  return (
    <div className="space-y-3.5">
      <div className="p-3 rounded-[4px] bg-[#1E1919] border border-[#332B2B]">
        <h3 className="text-xs font-bold text-[#F5F0EE]">
          Belum Ada Perhitungan Rute
        </h3>
        <p className="text-xs text-[#B3A6A2] mt-1 leading-relaxed">
          Pilih skenario pada pita merah di atas atau susun titik di peta, lalu
          klik{" "}
          <strong className="font-semibold text-[#F5F0EE]">
            Jalankan Algoritma UCS
          </strong>
          .
        </p>
      </div>

      <div className="border border-[#332B2B] rounded-[4px] overflow-hidden">
        <div className="px-3 py-1.5 bg-[#1E1919] border-b border-[#332B2B] text-[11px] font-semibold text-[#B3A6A2]">
          Metrik yang Akan Dicatat
        </div>
        <div className="grid grid-cols-2 divide-x divide-y divide-[#332B2B] bg-[#141111]">
          <MetricCell label="Total Cost" value="—" />
          <MetricCell label="Total Jarak" value="— km" />
          <MetricCell label="Closed List" value="—" />
          <MetricCell label="Max Open List" value="—" />
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * TAB 2: LOG OPEN/CLOSED
 * ========================================================================== */
function TraceTab({ ucsResult }) {
  const logs = ucsResult?.traceLogs ?? [];

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between mb-2 shrink-0">
        <h3 className="text-xs font-bold text-[#F5F0EE]">
          20 Iterasi Awal &amp; Final
        </h3>
        <span className="font-mono text-[10px] text-[#B3A6A2]">
          (node, bitmask)
        </span>
      </div>

      <div className="flex-1 border border-[#332B2B] rounded-[4px] overflow-auto bg-[#141111]">
        {logs.length === 0 ? (
          <div className="h-full flex items-center justify-center px-4 text-center text-xs text-[#B3A6A2]">
            Log Priority Queue akan muncul di sini setelah UCS dijalankan.
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 bg-[#1E1919] border-b border-[#332B2B] z-10">
              <tr className="font-mono text-[10px] font-semibold text-[#B3A6A2]">
                <th className="py-1.5 px-2">Iter</th>
                <th className="py-1.5 px-2">Node</th>
                <th className="py-1.5 px-2">Bitmask</th>
                <th className="py-1.5 px-2 text-right">Cost</th>
                <th className="py-1.5 px-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#332B2B]/80 font-mono text-[10px] tabular-nums">
              {logs.map((entry, idx) => {
                const prev = idx > 0 ? logs[idx - 1] : null;
                const skippedCount = prev
                  ? entry.iteration - prev.iteration - 1
                  : 0;
                const isGoal = entry.status === "Goal Reached";

                return (
                  <Fragment key={entry.iteration}>
                    {skippedCount > 0 && (
                      <tr className="bg-[#1E1919] text-[#B3A6A2]">
                        <td
                          colSpan={5}
                          className="py-1.5 px-2 text-center font-sans text-[10px]"
                        >
                          ··· {skippedCount.toLocaleString("id-ID")} iterasi
                          tengah diringkas ···
                        </td>
                      </tr>
                    )}
                    <tr
                      className={
                        isGoal
                          ? "bg-[#2D1415] text-[#FECACA] font-semibold"
                          : "text-[#F5F0EE] hover:bg-[#1E1919]"
                      }
                    >
                      <td className="py-1.5 px-2">#{entry.iteration}</td>
                      <td className="py-1.5 px-2 font-sans font-medium truncate max-w-[110px]">
                        {entry.nodeName}
                      </td>
                      <td className="py-1.5 px-2">
                        <span className="px-1 py-0.5 rounded-[2px] bg-[#1E1919] border border-[#332B2B] text-[#F5F0EE]">
                          {entry.bitmaskBinary}
                        </span>
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        {entry.cumulativeCost.toFixed(3)}
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded-[2px] text-[9px] font-sans font-semibold ${
                            isGoal
                              ? "bg-[#DC2626] text-[#FAF8F6]"
                              : "bg-[#282222] text-[#B3A6A2]"
                          }`}
                        >
                          {isGoal ? "Goal" : "Pop"}
                        </span>
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * TAB 3: BENCHMARK SKENARIO
 * ========================================================================== */
function BenchmarkTab({ benchmarkHistory, onClearBenchmark }) {
  const comparisonSummary = useMemo(() => {
    if (benchmarkHistory.length < 2) return null;
    const sorted = [...benchmarkHistory].sort(
      (a, b) => a.stopCount - b.stopCount,
    );
    const smallest = sorted[0];
    const largest = sorted[sorted.length - 1];
    if (
      smallest.stopCount === largest.stopCount ||
      smallest.expandedNodes === 0
    )
      return null;

    const expFactor = (largest.expandedNodes / smallest.expandedNodes).toFixed(
      1,
    );
    const queueFactor =
      smallest.maxQueueSize > 0
        ? (largest.maxQueueSize / smallest.maxQueueSize).toFixed(1)
        : "1.0";

    return `Lonjakan ${smallest.stopCount} → ${largest.stopCount} titik: Closed List naik ${expFactor}× (${smallest.expandedNodes.toLocaleString("id-ID")} → ${largest.expandedNodes.toLocaleString("id-ID")}), Max Queue naik ${queueFactor}× (${smallest.maxQueueSize.toLocaleString("id-ID")} → ${largest.maxQueueSize.toLocaleString("id-ID")}).`;
  }, [benchmarkHistory]);

  return (
    <div className="h-full flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2 shrink-0">
        <h3 className="text-xs font-bold text-[#F5F0EE]">
          Perbandingan Eksekusi
        </h3>
        <button
          type="button"
          onClick={onClearBenchmark}
          disabled={benchmarkHistory.length === 0}
          className="h-7 px-2 rounded-[3px] border border-[#332B2B] bg-[#1E1919] hover:bg-[#2D1415] hover:border-[#7F1D1D] hover:text-[#FCA5A5] disabled:opacity-40 disabled:pointer-events-none text-[11px] font-medium text-[#B3A6A2] inline-flex items-center gap-1 transition-colors duration-150 cursor-pointer"
        >
          <Trash2 className="w-3 h-3" strokeWidth={1.75} />
          Hapus
        </button>
      </div>

      {comparisonSummary && (
        <div className="px-2.5 py-2 rounded-[4px] bg-[#2D1415] border border-[#7F1D1D] text-[11px] text-[#FECACA] font-medium leading-snug shrink-0">
          {comparisonSummary}
        </div>
      )}

      <div className="flex-1 border border-[#332B2B] rounded-[4px] overflow-auto bg-[#141111]">
        {benchmarkHistory.length === 0 ? (
          <div className="h-full flex items-center justify-center px-4 text-center text-xs text-[#B3A6A2]">
            Jalankan Skenario Kecil (4 titik) lalu Skenario Besar (7 titik)
            untuk membandingkan lonjakan memori dan ekspansi state secara
            langsung.
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 bg-[#1E1919] border-b border-[#332B2B] z-10">
              <tr className="font-mono text-[10px] font-semibold text-[#B3A6A2]">
                <th className="py-1.5 px-2">Skenario</th>
                <th className="py-1.5 px-2 text-right">Titik</th>
                <th className="py-1.5 px-2 text-right">Closed</th>
                <th className="py-1.5 px-2 text-right">Queue</th>
                <th className="py-1.5 px-2 text-right">ms</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#332B2B]/80 font-mono text-[10px] tabular-nums">
              {benchmarkHistory.map((row) => (
                <tr
                  key={row.id}
                  className="text-[#F5F0EE] hover:bg-[#1E1919]"
                >
                  <td className="py-1.5 px-2 font-sans font-medium truncate max-w-[140px]">
                    {row.scenarioName}
                  </td>
                  <td className="py-1.5 px-2 text-right">{row.stopCount}</td>
                  <td className="py-1.5 px-2 text-right font-semibold">
                    {row.expandedNodes.toLocaleString("id-ID")}
                  </td>
                  <td className="py-1.5 px-2 text-right font-bold text-[#F87171]">
                    {row.maxQueueSize.toLocaleString("id-ID")}
                  </td>
                  <td className="py-1.5 px-2 text-right text-[#B3A6A2]">
                    {row.executionTimeMs.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
