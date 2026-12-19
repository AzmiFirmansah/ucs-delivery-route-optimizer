import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Flag,
  ListTree,
  Loader2,
  MapPin,
  MapPinCheck,
  Search,
  SlidersHorizontal,
  TableProperties,
  Trash2,
  X,
} from "lucide-react";
import { formatDistanceKm, formatDurationMin } from "../utils/geo";
import { searchAddressLocations } from "../utils/geocoding";

const WEIGHT_CONTROLS = [
  { key: "w1", symbol: "w1", label: "Jarak", unit: "km" },
  { key: "w2", symbol: "w2", label: "Waktu", unit: "mnt" },
];

const CRITERION_PRESETS = [
  { id: "distance", label: "Jarak Terdekat", w1: 1.0, w2: 0.0 },
  { id: "time", label: "Waktu Tercepat", w1: 0.0, w2: 1.0 },
  { id: "balanced", label: "Seimbang", w1: 0.5, w2: 0.5 },
];

function formatCostByCriterion(cost, criterionMode) {
  if (criterionMode === "distance") return formatDistanceKm(cost);
  if (criterionMode === "time") return formatDurationMin(cost);
  return Number(cost ?? 0).toFixed(2);
}

function formatCostNumber(cost, criterionMode) {
  const val = Number(cost ?? 0);
  if (criterionMode === "distance") return val.toFixed(2);
  if (criterionMode === "time") return val.toFixed(1);
  return val.toFixed(3);
}

const TABS = [
  { id: "summary", label: "Hasil & Metrik", icon: Activity },
  { id: "trace", label: "Log Open/Closed", icon: ListTree },
  { id: "benchmark", label: "Benchmark", icon: TableProperties },
];

export default function RightInspector({
  nodes = [],
  weights,
  criterionMode = "distance",
  onSelectCriterionPreset,
  onWeightChange,
  onResetWeights,
  startNodeId = null,
  endNodeId = null,
  onStartNodeChange,
  onEndNodeChange,
  onSelectStartAddress,
  onSelectEndAddress,
  onActivateMapPick,
  activeMapMode = "pick-start",
  isSyncingRoads = false,
  onSwapStartEnd,
  isRouteStale,
  activeTab,
  onSelectTab,
  ucsResult,
  benchmarkHistory = [],
  onClearBenchmark,
}) {
  const totalWeight = (weights.w1 ?? 0) + (weights.w2 ?? 0);
  const isDefaultWeights =
    Math.abs((weights.w1 ?? 0) - 1.0) < 0.001 &&
    Math.abs((weights.w2 ?? 0) - 0.0) < 0.001;
  const isBalancedPreset =
    Math.abs((weights.w1 ?? 0) - 0.5) < 0.001 &&
    Math.abs((weights.w2 ?? 0) - 0.5) < 0.001;

  const startNode = useMemo(
    () => (startNodeId ? nodes.find((n) => n.id === startNodeId) ?? null : null),
    [nodes, startNodeId],
  );
  const endNode = useMemo(
    () => (endNodeId ? nodes.find((n) => n.id === endNodeId) ?? null : null),
    [nodes, endNodeId],
  );

  const asideRef = useRef(null);
  const topSectionRef = useRef(null);
  const [topHeightPx, setTopHeightPx] = useState(null);
  const [isDraggingSplitter, setIsDraggingSplitter] = useState(false);

  const isTopCollapsed = topHeightPx !== null && topHeightPx <= 4;

  const handleSplitterPointerDown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const asideEl = asideRef.current;
    const topEl = topSectionRef.current;
    if (!asideEl || !topEl) return;

    const startY = e.clientY;
    const startHeight = topEl.getBoundingClientRect().height;
    const maxAllowed = Math.max(220, asideEl.getBoundingClientRect().height - 180);
    setIsDraggingSplitter(true);

    const handlePointerMove = (moveEvent) => {
      const deltaY = moveEvent.clientY - startY;
      const rawNext = startHeight + deltaY;
      if (rawNext <= 36) {
        setTopHeightPx(0);
      } else {
        setTopHeightPx(Math.min(maxAllowed, Math.round(rawNext)));
      }
    };

    const handlePointerUp = () => {
      setIsDraggingSplitter(false);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
  };

  const handleToggleTopCollapse = () => {
    setTopHeightPx((prev) => (prev !== null && prev <= 4 ? null : 0));
  };

  useEffect(() => {
    if (!isDraggingSplitter) return undefined;
    const prevCursor = document.body.style.cursor;
    document.body.style.cursor = "ns-resize";
    return () => {
      document.body.style.cursor = prevCursor;
    };
  }, [isDraggingSplitter]);

  return (
    <aside
      ref={asideRef}
      aria-label="Inspektor Bobot dan Analisis UCS"
      className="w-[430px] shrink-0 h-full bg-[#141111] border-l border-[#332B2B] flex flex-col select-none overflow-hidden"
    >
      {/* Top Section: Composite Cost Weights & Start/Goal State */}
      <section
        ref={topSectionRef}
        aria-labelledby="section-weights"
        style={
          topHeightPx !== null
            ? { height: `${topHeightPx}px` }
            : undefined
        }
        className={`shrink-0 overflow-y-auto ${
          isTopCollapsed ? "px-4 py-0 overflow-hidden" : "px-4 py-3.5"
        }`}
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
            Bobot Jalur Terdekat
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

        {/* Criterion Preset Selector */}
        {onSelectCriterionPreset && (
          <div
            role="group"
            aria-label="Kriteria pencarian rute"
            className="grid grid-cols-3 gap-1.5 mb-2.5"
          >
            {CRITERION_PRESETS.map((preset) => {
              const isActive =
                preset.id === "distance"
                  ? criterionMode === "distance"
                  : preset.id === "time"
                    ? criterionMode === "time"
                    : isBalancedPreset;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectCriterionPreset(preset.id)}
                  aria-pressed={isActive}
                  className={`h-7 px-2 rounded-[3px] border text-[11px] font-semibold transition-colors duration-150 cursor-pointer truncate ${
                    isActive
                      ? "bg-[#991B1B] border-[#DC2626] text-[#FAF8F6]"
                      : "bg-[#1E1919] border-[#332B2B] text-[#B3A6A2] hover:text-[#F5F0EE] hover:border-[#574D4B]"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        )}

        <div className="space-y-2">
          {WEIGHT_CONTROLS.map(({ key, symbol, label, unit }) => {
            const val = weights[key] ?? 0;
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
            Cost(u, v) = ({(weights.w1 ?? 0).toFixed(2)} × jarak_km) + (
            {(weights.w2 ?? 0).toFixed(2)} × waktu_menit)
          </code>
        </div>

        {/* Start & Goal Address Search */}
        <fieldset className="mt-3">
          <div className="flex items-center justify-between mb-2">
            <legend className="text-[11px] font-semibold text-[#F5F0EE]">
              Cari Alamat Start &amp; Goal
            </legend>
            <div className="flex items-center gap-2">
              {isSyncingRoads && (
                <span className="text-[10px] text-[#FCA5A5] inline-flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" strokeWidth={2} />
                  Jalur...
                </span>
              )}
              {onSwapStartEnd && (startNodeId || endNodeId) && (
                <button
                  type="button"
                  onClick={onSwapStartEnd}
                  title="Tukar alamat Start dan Goal"
                  className="text-[10px] font-medium text-[#B3A6A2] hover:text-[#F5F0EE] inline-flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeftRight className="w-3 h-3" strokeWidth={1.75} />
                  Tukar
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2.5">
            <AddressSearchField
              id="input-start-address"
              label="Alamat Start (S)"
              icon={Flag}
              placeholder="Ketik alamat atau tempat awal..."
              activeNode={startNode}
              otherNodeId={endNodeId}
              knownNodes={nodes}
              isPickingOnMap={activeMapMode === "pick-start"}
              onPickOnMap={() => onActivateMapPick?.("start")}
              onSelectExistingNode={(nodeId) => onStartNodeChange?.(nodeId)}
              onSelectAddress={(loc) => onSelectStartAddress?.(loc)}
            />

            <AddressSearchField
              id="input-end-address"
              label="Alamat Goal / Tujuan (E)"
              icon={MapPinCheck}
              placeholder="Ketik alamat atau tempat tujuan..."
              activeNode={endNode}
              otherNodeId={startNodeId}
              knownNodes={nodes}
              isPickingOnMap={activeMapMode === "pick-end"}
              onPickOnMap={() => onActivateMapPick?.("end")}
              onSelectExistingNode={(nodeId) => onEndNodeChange?.(nodeId)}
              onSelectAddress={(loc) => onSelectEndAddress?.(loc)}
            />
          </div>

          {startNodeId && endNodeId && startNodeId === endNodeId && (
            <p className="mt-1.5 text-[10px] text-[#FCA5A5]">
              Pilih alamat Start dan Goal yang berbeda agar jalur terdekat dapat dicari.
            </p>
          )}

          {/* Live Formal State Preview */}
          <div className="mt-2 px-2.5 py-1.5 rounded-[3px] bg-[#1E1919] border border-[#332B2B] font-mono text-[10px] tabular-nums space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#B3A6A2] shrink-0">Start State</span>
              <span className="text-[#F5F0EE] truncate">
                {startNode ? `${startNode.name} (g = 0)` : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#B3A6A2] shrink-0">Goal State</span>
              <span className="text-[#FCA5A5] truncate">
                {endNode ? endNode.name : "—"}
              </span>
            </div>
          </div>
        </fieldset>
      </section>

      {/* Draggable Vertical Splitter + Quick Collapse */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Tarik ke atas atau ke bawah untuk mengubah tinggi panel bobot dan hasil metrik"
        title="Tarik ke atas/bawah untuk atur tinggi panel (klik dua kali untuk reset)"
        onPointerDown={handleSplitterPointerDown}
        onDoubleClick={() => setTopHeightPx(null)}
        className={`h-3 shrink-0 border-y border-[#332B2B] flex items-center justify-between px-3 cursor-ns-resize transition-colors ${
          isDraggingSplitter
            ? "bg-[#2D1415] border-[#7F1D1D]"
            : "bg-[#1A1515] hover:bg-[#231C1C]"
        }`}
      >
        <span className="text-[10px] font-medium text-[#8C7E7A] pointer-events-none">
          {isTopCollapsed ? "Bobot tersembunyi" : "Tarik atas/bawah"}
        </span>
        <span
          aria-hidden="true"
          className={`w-10 h-1 rounded-full transition-colors ${
            isDraggingSplitter ? "bg-[#F87171]" : "bg-[#4A3F3D]"
          }`}
        />
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={handleToggleTopCollapse}
          title={
            isTopCollapsed
              ? "Tampilkan kembali panel bobot"
              : "Tarik ke atas / sembunyikan panel bobot"
          }
          aria-label={
            isTopCollapsed ? "Tampilkan panel bobot" : "Sembunyikan panel bobot"
          }
          className="h-4 px-1 rounded-[2px] text-[#B3A6A2] hover:text-[#F5F0EE] hover:bg-[#332B2B] inline-flex items-center gap-0.5 text-[10px] cursor-pointer"
        >
          {isTopCollapsed ? (
            <ChevronDown className="w-3 h-3" strokeWidth={2} />
          ) : (
            <ChevronUp className="w-3 h-3" strokeWidth={2} />
          )}
        </button>
      </div>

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
            <SummaryTab
              ucsResult={ucsResult}
              isRouteStale={isRouteStale}
              criterionMode={criterionMode}
            />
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

function AddressSearchField({
  id,
  label,
  icon: IconComp,
  placeholder,
  activeNode,
  otherNodeId,
  knownNodes = [],
  isPickingOnMap = false,
  onPickOnMap,
  onSelectExistingNode,
  onSelectAddress,
}) {
  const [draftQuery, setDraftQuery] = useState(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState([]);
  const [searchError, setSearchError] = useState("");
  const containerRef = useRef(null);

  const activeSyncKey = `${activeNode?.id ?? ""}|${activeNode?.name ?? ""}|${activeNode?.lat ?? ""}|${activeNode?.lng ?? ""}`;
  const query =
    draftQuery?.syncKey === activeSyncKey
      ? draftQuery.text
      : (activeNode?.name ?? "");

  const setQuery = (nextText) => {
    setDraftQuery({ syncKey: activeSyncKey, text: nextText });
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleClickOutside = (event) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target)
      ) {
        setIsOpen(false);
        if (activeNode && !query.trim()) {
          setDraftQuery(null);
        }
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen, activeNode, query]);

  const trimmedQuery = query.trim();
  const shouldQueryRemote =
    isOpen &&
    trimmedQuery.length >= 2 &&
    (!activeNode || trimmedQuery !== activeNode.name);

  // Filter lokasi jaringan jalan preset yang cocok agar bisa dipilih cepat tanpa delay
  const matchingKnownNodes = useMemo(() => {
    const available = knownNodes.filter(
      (n) =>
        n.id !== otherNodeId &&
        !n.isAutoCorridorJunction &&
        !n.isAddressEndpoint,
    );
    if (!trimmedQuery || trimmedQuery === activeNode?.name) {
      return available.slice(0, 5);
    }
    const lower = trimmedQuery.toLowerCase();
    return available
      .filter((n) => n.name.toLowerCase().includes(lower))
      .slice(0, 4);
  }, [knownNodes, otherNodeId, trimmedQuery, activeNode?.name]);

  useEffect(() => {
    if (!shouldQueryRemote) return undefined;

    const controller = new AbortController();

    const timer = window.setTimeout(() => {
      setIsSearching(true);
      setSearchError("");
      searchAddressLocations(trimmedQuery, {
        limit: 5,
        signal: controller.signal,
      })
        .then((items) => {
          if (controller.signal.aborted) return;
          setResults(items);
          if (items.length === 0) {
            setSearchError("Alamat tidak ditemukan. Coba kata kunci lebih spesifik.");
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setSearchError("Gagal mencari alamat. Periksa koneksi internet.");
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsSearching(false);
          }
        });
    }, 340);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trimmedQuery, shouldQueryRemote]);

  const handleTriggerImmediateSearch = async () => {
    if (trimmedQuery.length < 2) return;
    setIsOpen(true);
    setIsSearching(true);
    setSearchError("");
    try {
      const items = await searchAddressLocations(trimmedQuery, { limit: 5 });
      setResults(items);
      if (items.length === 1) {
        setQuery(items[0].name);
        setIsOpen(false);
        onSelectAddress?.(items[0]);
      } else if (items.length === 0) {
        setSearchError("Alamat tidak ditemukan. Coba kata kunci lain.");
      }
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div ref={containerRef} className="relative select-text">
      <div className="flex items-center justify-between mb-1">
        <label
          htmlFor={id}
          className="flex items-center gap-1 text-[10px] font-semibold text-[#B3A6A2]"
        >
          {IconComp && (
            <IconComp
              className="w-3 h-3 text-[#F87171] shrink-0"
              strokeWidth={1.75}
            />
          )}
          <span>{label}</span>
        </label>

        {activeNode && (
          <span className="font-mono text-[10px] text-[#8C7E7A] tabular-nums">
            {activeNode.lat.toFixed(4)}, {activeNode.lng.toFixed(4)}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-3.5 h-3.5 text-[#8C7E7A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.75}
          />
          <input
            id={id}
            type="text"
            value={query}
            autoComplete="off"
            spellCheck={false}
            placeholder={placeholder}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              const val = e.target.value;
              setQuery(val);
              if (val.trim().length < 2) {
                setResults([]);
                setSearchError("");
                setIsSearching(false);
              }
              setIsOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (results.length > 0) {
                  const first = results[0];
                  setQuery(first.name);
                  setIsOpen(false);
                  onSelectAddress?.(first);
                } else {
                  handleTriggerImmediateSearch();
                }
              } else if (e.key === "Escape") {
                setIsOpen(false);
              }
            }}
            className="w-full h-8 pl-8 pr-7 rounded-[3px] bg-[#1E1919] border border-[#332B2B] text-xs font-medium text-[#F5F0EE] placeholder:text-[#8C7E7A] focus:outline-none focus:border-[#EF4444]"
          />
          {isSearching ? (
            <Loader2
              className="w-3.5 h-3.5 text-[#FCA5A5] animate-spin absolute right-2 top-1/2 -translate-y-1/2"
              strokeWidth={2}
            />
          ) : (
            query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setResults([]);
                  setSearchError("");
                  setIsOpen(true);
                }}
                aria-label={`Bersihkan input ${label}`}
                className="p-0.5 rounded text-[#8C7E7A] hover:text-[#F5F0EE] absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3 h-3" strokeWidth={1.75} />
              </button>
            )
          )}
        </div>

        {onPickOnMap && (
          <button
            type="button"
            onClick={onPickOnMap}
            aria-pressed={isPickingOnMap}
            title="Klik di peta untuk menentukan alamat ini"
            className={`h-8 px-2 rounded-[3px] border text-[10px] font-semibold inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer ${
              isPickingOnMap
                ? "bg-[#991B1B] border-[#DC2626] text-[#FAF8F6]"
                : "bg-[#1E1919] border-[#332B2B] text-[#B3A6A2] hover:text-[#F5F0EE]"
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Peta</span>
          </button>
        )}
      </div>

      {isOpen &&
        (results.length > 0 ||
          matchingKnownNodes.length > 0 ||
          isSearching ||
          Boolean(searchError)) && (
          <div className="absolute left-0 right-0 top-full mt-1 z-50 rounded-[4px] bg-[#141111] border border-[#332B2B] shadow-xl max-h-56 overflow-y-auto divide-y divide-[#332B2B]">
            {results.length > 0 && (
              <div>
                <div className="px-2.5 py-1 bg-[#1E1919] text-[10px] font-semibold text-[#FCA5A5]">
                  Hasil Pencarian Alamat
                </div>
                {results.map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => {
                      setQuery(loc.name);
                      setIsOpen(false);
                      onSelectAddress?.(loc);
                    }}
                    className="w-full px-2.5 py-2 text-left hover:bg-[#1E1919] transition-colors flex items-start gap-2 cursor-pointer"
                  >
                    <MapPin
                      className="w-3.5 h-3.5 text-[#F87171] shrink-0 mt-0.5"
                      strokeWidth={1.75}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#F5F0EE] truncate">
                        {loc.name}
                      </div>
                      <div className="text-[10px] text-[#B3A6A2] truncate">
                        {loc.fullAddress}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {isSearching && results.length === 0 && (
              <div className="px-2.5 py-2 text-[11px] text-[#B3A6A2] flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FCA5A5]" />
                <span>Mencari alamat &quot;{trimmedQuery}&quot;...</span>
              </div>
            )}

            {!isSearching && searchError && results.length === 0 && (
              <div className="px-2.5 py-2 text-[11px] text-[#FCA5A5]">
                {searchError}
              </div>
            )}

            {matchingKnownNodes.length > 0 && (
              <div>
                <div className="px-2.5 py-1 bg-[#1E1919] text-[10px] font-semibold text-[#B3A6A2]">
                  Titik Jaringan Jalan Aktif
                </div>
                {matchingKnownNodes.map((node) => (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => {
                      setQuery(node.name);
                      setIsOpen(false);
                      onSelectExistingNode?.(node.id);
                    }}
                    className="w-full px-2.5 py-1.5 text-left hover:bg-[#1E1919] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="text-xs font-medium text-[#F5F0EE] truncate">
                      {node.name}
                    </span>
                    <span className="font-mono text-[10px] text-[#8C7E7A] tabular-nums shrink-0">
                      {node.lat.toFixed(3)}, {node.lng.toFixed(3)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
    </div>
  );
}

/* ============================================================================
 * TAB 1: HASIL & METRIK
 * ========================================================================== */
function SummaryTab({
  ucsResult,
  isRouteStale = false,
  criterionMode = "distance",
}) {
  if (!ucsResult) {
    return <SummaryEmptyState criterionMode={criterionMode} />;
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
            Jalur Tidak Dapat Dihitung
          </h3>
          <p className="mt-1">{ucsResult.error}</p>
        </div>
      </div>
    );
  }

  const { route, metrics, scenarioName, startState, endState } = ucsResult;

  const expansionPct =
    metrics.nodeCount > 0
      ? Math.min(100, (metrics.expandedNodes / metrics.nodeCount) * 100)
      : 0;

  return (
    <div className="space-y-3.5">
      {/* Scenario Title & Status */}
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-bold text-[#F5F0EE] truncate">
          {scenarioName || "Hasil Jalur Terdekat UCS"}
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

      {/* Formal Start & Goal State Ledger */}
      {startState && endState && (
        <div className="border border-[#332B2B] rounded-[4px] overflow-hidden bg-[#141111]">
          <div className="px-3 py-1.5 bg-[#1E1919] border-b border-[#332B2B] flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#F5F0EE]">
              Start &amp; Goal State
            </span>
            <span className="font-mono text-[10px] text-[#FCA5A5]">
              Shortest Path
            </span>
          </div>
          <div className="grid grid-cols-2 divide-x divide-[#332B2B]">
            <div className="px-3 py-2 min-w-0">
              <div className="flex items-center gap-1 text-[10px] font-medium text-[#B3A6A2]">
                <Flag
                  className="w-3 h-3 text-[#F87171] shrink-0"
                  strokeWidth={1.75}
                />
                <span>Start State</span>
              </div>
              <div className="text-xs font-semibold text-[#F5F0EE] truncate mt-0.5">
                {startState.nodeName}
              </div>
              <div className="font-mono text-[10px] text-[#B3A6A2] tabular-nums mt-0.5">
                g(s) = {formatCostByCriterion(0, criterionMode)}
              </div>
            </div>

            <div className="px-3 py-2 min-w-0">
              <div className="flex items-center gap-1 text-[10px] font-medium text-[#B3A6A2]">
                <MapPinCheck
                  className="w-3 h-3 text-[#F87171] shrink-0"
                  strokeWidth={1.75}
                />
                <span>Goal State</span>
              </div>
              <div className="text-xs font-semibold text-[#F5F0EE] truncate mt-0.5">
                {endState.nodeName}
              </div>
              <div className="font-mono text-[10px] text-[#F87171] font-semibold tabular-nums mt-0.5">
                g(goal) = {formatCostByCriterion(endState.cost, criterionMode)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Shortest Path Sequence Strip */}
      <div>
        <div className="text-[11px] font-semibold text-[#B3A6A2] mb-1.5">
          Jalur Terdekat Terpilih (Start → Goal via {Math.max(0, route.pathNodes.length - 2)} Persimpangan)
        </div>
        <div className="p-2.5 rounded-[4px] bg-[#1E1919] border border-[#332B2B] max-h-28 overflow-y-auto flex items-center flex-wrap gap-1.5">
          {route.pathNodes.map((node, index) => {
            const isFirst = index === 0;
            const isLast = index === route.pathNodes.length - 1;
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
                    isFirst || isLast
                      ? "bg-[#282222] border-[#6B5E5B] text-[#F5F0EE]"
                      : "bg-[#141111] border-[#332B2B] text-[#F5F0EE]"
                  }`}
                >
                  {isFirst && (
                    <span className="font-mono text-[9px] font-bold px-1 rounded-[2px] bg-[#141111] text-[#DFD5D1]">
                      S
                    </span>
                  )}
                  <span>{node.name}</span>
                  {isLast && (
                    <span className="font-mono text-[9px] font-bold px-1 rounded-[2px] bg-[#991B1B] text-[#FAF8F6]">
                      E
                    </span>
                  )}
                </span>
              </Fragment>
            );
          })}
        </div>
      </div>

      {/* Route Summary Ledger */}
      <div className="border border-[#332B2B] rounded-[4px] overflow-hidden bg-[#141111]">
        <div className="px-3 py-1.5 bg-[#1E1919] border-b border-[#332B2B] text-[11px] font-semibold text-[#F5F0EE]">
          Ringkasan Jalur
        </div>
        <div className="grid grid-cols-2 divide-x divide-y divide-[#332B2B]">
          <MetricCell
            label="Total Cost"
            value={formatCostByCriterion(route.totalCost, criterionMode)}
            accent
          />
          <MetricCell
            label="Total Jarak"
            value={formatDistanceKm(route.totalDistanceKm)}
          />
          <MetricCell
            label="Total Waktu"
            value={formatDurationMin(route.totalDurationMin)}
          />
          <MetricCell
            label="Titik / Segmen"
            value={`${route.nodesOnRouteCount} titik · ${route.segmentCount} edge`}
          />
        </div>
      </div>

      {/* Per-Segment Cost Breakdown */}
      <SegmentCostTable route={route} criterionMode={criterionMode} />

      {/* All Simple Paths Candidate Comparison */}
      {ucsResult.candidatePaths && (
        <CandidatePathsTable
          candidatePaths={ucsResult.candidatePaths}
          criterionMode={criterionMode}
        />
      )}

      {/* UCS Search Performance */}
      <div className="border border-[#7F1D1D] rounded-[4px] overflow-hidden bg-[#141111]">
        <div className="px-3 py-1.5 bg-[#2D1415] border-b border-[#7F1D1D] flex items-center justify-between">
          <span className="text-[11px] font-bold text-[#FCA5A5]">
            Performa Pencarian UCS
          </span>
          <span className="font-mono text-[10px] font-semibold text-[#FECACA]">
            O((V + E) log V)
          </span>
        </div>

        <div className="grid grid-cols-3 divide-x divide-[#332B2B]">
          <MetricCell
            label="Closed List"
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

        <div className="px-3 py-2.5 border-t border-[#332B2B] bg-[#1E1919]/70">
          <div className="flex items-baseline justify-between gap-2 font-mono text-[11px] tabular-nums mb-1.5">
            <span className="font-sans text-[11px] font-medium text-[#B3A6A2]">
              Cakupan Ekspansi Node Graph
            </span>
            <span className="font-semibold text-[#F5F0EE]">
              {metrics.expandedNodes} / {metrics.nodeCount} titik (
              {expansionPct.toFixed(0)}%)
            </span>
          </div>
          <div
            className="h-2 w-full rounded-[2px] bg-[#282222] overflow-hidden"
            role="progressbar"
            aria-valuenow={Math.round(expansionPct)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Persentase titik graph yang diekspansi"
          >
            <div
              className="h-full bg-[#DC2626] transition-all duration-200"
              style={{ width: `${Math.max(4, expansionPct)}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function CandidatePathsTable({ candidatePaths, criterionMode = "distance" }) {
  const { skipped, reason, paths = [] } = candidatePaths;

  return (
    <div className="border border-[#332B2B] rounded-[4px] overflow-hidden bg-[#141111]">
      <div className="px-3 py-1.5 bg-[#1E1919] border-b border-[#332B2B] flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-[#F5F0EE]">
          Perbandingan Rute Kandidat (All Simple Paths)
        </span>
        {!skipped && (
          <span className="font-mono text-[10px] text-[#B3A6A2] tabular-nums">
            {paths.length} rute
          </span>
        )}
      </div>

      {skipped ? (
        <div className="px-3 py-2.5 text-[11px] text-[#B3A6A2]">
          {reason}
        </div>
      ) : paths.length === 0 ? (
        <div className="px-3 py-2.5 text-[11px] text-[#B3A6A2]">
          Tidak ada rute kandidat lain.
        </div>
      ) : (
        <div className="max-h-52 overflow-y-auto divide-y divide-[#332B2B]">
          {paths.map((item, idx) => (
            <div
              key={item.id}
              className={`px-3 py-2 text-[11px] ${
                item.isOptimal ? "bg-[#431407]/40" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="font-mono text-[10px] font-semibold text-[#B3A6A2] tabular-nums">
                  #{idx + 1}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded-[2px] text-[10px] font-semibold ${
                    item.isOptimal
                      ? "bg-[#9A3412] text-[#FFEDD5]"
                      : "bg-[#2D1415] text-[#FCA5A5]"
                  }`}
                >
                  {item.isOptimal ? "Pemenang UCS" : "Memutar / Ditolak"}
                </span>
              </div>
              <div className="text-[#F5F0EE] leading-snug break-words mb-1">
                {item.pathNames.join(" → ")}
              </div>
              <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-[#B3A6A2] tabular-nums">
                <span>
                  {formatDistanceKm(item.totalDistanceKm)} ·{" "}
                  {formatDurationMin(item.totalDurationMin)}
                </span>
                <span
                  className={
                    item.isOptimal
                      ? "font-bold text-[#FB923C]"
                      : "text-[#F5F0EE]"
                  }
                >
                  Cost {formatCostNumber(item.totalCost, criterionMode)}
                </span>
              </div>
            </div>
          ))}
          {reason && (
            <div className="px-3 py-1.5 text-[10px] text-[#B3A6A2] bg-[#1E1919]/60">
              {reason}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SegmentCostTable({ route, criterionMode = "distance" }) {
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
                <td className="px-2 py-1 font-mono text-right font-semibold">
                  {formatCostNumber(seg.stepCost, criterionMode)}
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
              <td className="px-2 py-1 font-mono text-right text-[#F87171]">
                {formatCostNumber(route.totalCost, criterionMode)}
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

function SummaryEmptyState({ criterionMode = "distance" }) {
  const costPlaceholder =
    criterionMode === "distance"
      ? "— km"
      : criterionMode === "time"
        ? "— mnt"
        : "—";
  const secondaryLabel =
    criterionMode === "time" ? "Total Waktu" : "Total Jarak";
  const secondaryPlaceholder =
    criterionMode === "time" ? "— mnt" : "— km";

  return (
    <div className="space-y-3.5">
      <div className="p-3 rounded-[4px] bg-[#1E1919] border border-[#332B2B]">
        <h3 className="text-xs font-bold text-[#F5F0EE]">
          Belum Ada Perhitungan Jalur
        </h3>
        <p className="text-xs text-[#B3A6A2] mt-1 leading-relaxed">
          Pilih titik <strong className="font-semibold text-[#F5F0EE]">Start State</strong> dan{" "}
          <strong className="font-semibold text-[#F5F0EE]">Goal State</strong>, lalu klik{" "}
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
          <MetricCell label="Total Cost" value={costPlaceholder} />
          <MetricCell label={secondaryLabel} value={secondaryPlaceholder} />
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
          Log Ekspansi Priority Queue
        </h3>
        <span className="font-mono text-[10px] text-[#B3A6A2]">
          Min-Heap Pop Order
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
                <th className="py-1.5 px-2">Dari</th>
                <th className="py-1.5 px-2 text-right">Cost</th>
                <th className="py-1.5 px-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#332B2B]/80 font-mono text-[10px] tabular-nums">
              {logs.map((entry) => {
                const isGoal = entry.status === "Goal Reached";
                const isStart = entry.status === "Start / Expanded";

                return (
                  <tr
                    key={entry.iteration}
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
                    <td className="py-1.5 px-2 font-sans text-[#B3A6A2] truncate max-w-[96px]">
                      {entry.parentName}
                    </td>
                    <td className="py-1.5 px-2 text-right">
                      {entry.cumulativeCost.toFixed(3)}
                    </td>
                    <td className="py-1.5 px-2 text-right">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded-[2px] text-[9px] font-sans font-semibold ${
                          isGoal
                            ? "bg-[#DC2626] text-[#FAF8F6]"
                            : isStart
                              ? "bg-[#282222] text-[#F5F0EE]"
                              : "bg-[#282222] text-[#B3A6A2]"
                        }`}
                      >
                        {isGoal ? "Goal" : isStart ? "Start" : "Closed"}
                      </span>
                    </td>
                  </tr>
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
  return (
    <div className="h-full flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2 shrink-0">
        <h3 className="text-xs font-bold text-[#F5F0EE]">
          Riwayat Pencarian Jalur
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

      <div className="flex-1 border border-[#332B2B] rounded-[4px] overflow-auto bg-[#141111]">
        {benchmarkHistory.length === 0 ? (
          <div className="h-full flex items-center justify-center px-4 text-center text-xs text-[#B3A6A2]">
            Jalankan UCS pada beberapa pasangan Start → Goal atau bobot berbeda
            untuk membandingkan jarak, ekspansi node, dan ukuran Priority Queue.
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 bg-[#1E1919] border-b border-[#332B2B] z-10">
              <tr className="font-mono text-[10px] font-semibold text-[#B3A6A2]">
                <th className="py-1.5 px-2">Start → Goal</th>
                <th className="py-1.5 px-2 text-right">km</th>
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
                  <td className="py-1.5 px-2 font-sans font-medium truncate max-w-[155px]">
                    {row.scenarioName}
                  </td>
                  <td className="py-1.5 px-2 text-right">
                    {row.totalDistanceKm.toFixed(2)}
                  </td>
                  <td className="py-1.5 px-2 text-right font-semibold">
                    {row.expandedNodes.toLocaleString("id-ID")}
                  </td>
                  <td className="py-1.5 px-2 text-right font-bold text-[#F87171]">
                    {row.maxQueueSize.toLocaleString("id-ID")}
                  </td>
                  <td className="py-1.5 px-2 text-right text-[#B3A6A2]">
                    {row.executionTimeMs.toFixed(2)}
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
