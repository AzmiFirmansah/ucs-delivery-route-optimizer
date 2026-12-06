import { useEffect, useState } from "react";
import CommandHeader from "./components/CommandHeader";
import MapCanvas from "./components/MapCanvas";
import RightInspector from "./components/RightInspector";
import { PRESETS } from "./data/presets";
import {
  createEdgeId,
  estimateDurationMin,
  haversineDistanceKm,
} from "./utils/geo";
import { fetchRoadSegment } from "./utils/roadRouting";
import { MAX_UCS_STOPS, runStateSpaceUCS } from "./algorithms/ucsAlgorithm";

export default function App() {
  const [nodes, setNodes] = useState(() =>
    PRESETS.small.nodes.map((n) => ({ ...n })),
  );
  const [edges, setEdges] = useState(() =>
    PRESETS.small.edges.map((e) => ({ ...e })),
  );
  const [activePreset, setActivePreset] = useState("small");
  const [fitTrigger, setFitTrigger] = useState(1);

  const [activeMode, setActiveMode] = useState("add-stop");
  const [showEdgeLabels, setShowEdgeLabels] = useState(true);
  const [followRoads, setFollowRoads] = useState(true);
  const [selectedEdgeId, setSelectedEdgeId] = useState(null);

  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [activeTab, setActiveTab] = useState("summary");
  const [weights, setWeights] = useState({
    w1: 0.4,
    w2: 0.4,
    w3: 0.2,
  });
  const [returnToDepot, setReturnToDepot] = useState(true);

  const [ucsResult, setUcsResult] = useState(null);
  const [isRouteStale, setIsRouteStale] = useState(false);
  const [benchmarkHistory, setBenchmarkHistory] = useState([]);

  // Step-by-step playback state
  const [isAnimating, setIsAnimating] = useState(false);
  const [frameIndex, setFrameIndex] = useState(null);
  const [playbackSpeed, setPlaybackSpeed] = useState("normal");

  const [statusNotice, setStatusNotice] = useState(
    "Skenario Kecil siap (4 tujuan). Jalankan UCS untuk menghitung urutan antar.",
  );
  const [limitWarning, setLimitWarning] = useState("");

  const playbackFrames = ucsResult?.success
    ? (ucsResult.playbackFrames ?? [])
    : [];
  const activeFrame =
    frameIndex !== null && playbackFrames[frameIndex]
      ? playbackFrames[frameIndex]
      : null;

  useEffect(() => {
    if (!isAnimating || playbackFrames.length === 0) return undefined;

    const delayMs =
      playbackSpeed === "slow"
        ? 450
        : playbackSpeed === "fast"
          ? 35
          : playbackFrames.length > 60
            ? 90
            : 160;

    const timer = window.setTimeout(() => {
      setFrameIndex((prev) => {
        const next = (prev ?? 0) + 1;
        if (next >= playbackFrames.length - 1) {
          setIsAnimating(false);
          return playbackFrames.length - 1;
        }
        return next;
      });
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [isAnimating, frameIndex, playbackFrames.length, playbackSpeed]);

  // Keyboard shortcuts during UCS playback: Space (Play/Pause), ArrowLeft/Right (Prev/Next step)
  useEffect(() => {
    if (!ucsResult?.success || playbackFrames.length === 0) return undefined;

    const handleKeyDown = (event) => {
      const target = event.target;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }

      if (event.code === "Space" || event.key === " ") {
        event.preventDefault();
        event.stopPropagation();
        setIsAnimating((prevAnimating) => {
          if (prevAnimating) return false;
          setFrameIndex((prevIdx) =>
            prevIdx === null || prevIdx >= playbackFrames.length - 1
              ? 0
              : prevIdx,
          );
          return true;
        });
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        event.stopPropagation();
        setIsAnimating(false);
        setFrameIndex((prev) =>
          Math.max(0, (prev ?? playbackFrames.length - 1) - 1),
        );
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        event.stopPropagation();
        setIsAnimating(false);
        setFrameIndex((prev) =>
          Math.min(playbackFrames.length - 1, (prev ?? 0) + 1),
        );
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [ucsResult?.success, playbackFrames.length]);

  const clearUcsResult = () => {
    setUcsResult(null);
    setIsRouteStale(false);
    setIsAnimating(false);
    setFrameIndex(null);
  };

  const markRouteStale = () => {
    setIsAnimating(false);
    if (playbackFrames.length > 0) {
      setFrameIndex(playbackFrames.length - 1);
    }
    if (ucsResult?.success) {
      setIsRouteStale(true);
    } else if (ucsResult && !ucsResult.success) {
      setUcsResult(null);
    }
  };

  const handleWeightChange = (key, value) => {
    setWeights((prev) => ({ ...prev, [key]: value }));
    markRouteStale();
  };

  const handleResetWeights = () => {
    setWeights({ w1: 0.4, w2: 0.4, w3: 0.2 });
    markRouteStale();
  };

  const handleReturnToDepotChange = (value) => {
    setReturnToDepot(value);
    if (ucsResult?.success && ucsResult.route.returnToDepot !== value) {
      markRouteStale();
    } else if (ucsResult && !ucsResult.success) {
      setUcsResult(null);
    }
  };

  const handleLoadPreset = (presetKey) => {
    const preset = PRESETS[presetKey];
    if (!preset) return;
    setNodes(preset.nodes.map((n) => ({ ...n })));
    setEdges(preset.edges.map((e) => ({ ...e })));
    setActivePreset(presetKey);
    setSelectedEdgeId(null);
    clearUcsResult();
    setLimitWarning("");
    setFitTrigger((prev) => prev + 1);
    setStatusNotice(
      `${preset.name} dimuat (${preset.nodes.length} node, ${preset.edges.length} edge).`,
    );
  };

  const handleResetGraph = () => {
    setNodes([]);
    setEdges([]);
    setActivePreset(null);
    setSelectedEdgeId(null);
    clearUcsResult();
    setLimitWarning("");
    setActiveMode("add-depot");
    setStatusNotice("Graph dikosongkan. Klik peta untuk menempatkan Depot.");
  };

  const handleSetDepot = (lat, lng) => {
    setActivePreset(null);
    setLimitWarning("");
    clearUcsResult();
    setNodes((prev) => {
      const existingDepot = prev.find((n) => n.type === "depot");
      if (existingDepot) {
        const updatedDepot = { ...existingDepot, lat, lng };
        const nextNodes = prev.map((n) =>
          n.id === existingDepot.id ? updatedDepot : n,
        );

        const affectedEdges = [];
        setEdges((prevEdges) =>
          prevEdges.map((edge) => {
            if (edge.from !== existingDepot.id && edge.to !== existingDepot.id)
              return edge;
            const otherId =
              edge.from === existingDepot.id ? edge.to : edge.from;
            const otherNode = nextNodes.find((n) => n.id === otherId);
            if (!otherNode) return edge;

            const fromNode =
              edge.from === existingDepot.id ? updatedDepot : otherNode;
            const toNode =
              edge.to === existingDepot.id ? updatedDepot : otherNode;
            affectedEdges.push({ edgeId: edge.id, fromNode, toNode });

            if (edge.isManual) {
              return { ...edge, geometry: null, isRoadSnapped: false };
            }

            const distanceKm = Math.max(
              0.1,
              haversineDistanceKm(lat, lng, otherNode.lat, otherNode.lng),
            );
            return {
              ...edge,
              distanceKm,
              durationMin: estimateDurationMin(distanceKm),
              geometry: null,
              isRoadSnapped: false,
            };
          }),
        );

        affectedEdges.forEach(({ edgeId, fromNode, toNode }) => {
          fetchRoadSegment(fromNode, toNode).then((road) => {
            if (!road) return;
            setEdges((currEdges) =>
              currEdges.map((edge) => {
                if (edge.id !== edgeId) return edge;
                return {
                  ...edge,
                  geometry: road.geometry,
                  isRoadSnapped: true,
                  ...(edge.isManual
                    ? {}
                    : {
                        distanceKm: road.distanceKm,
                        durationMin: estimateDurationMin(road.distanceKm),
                      }),
                };
              }),
            );
          });
        });

        return nextNodes;
      }

      return [
        {
          id: "depot",
          name: "Depot Utama",
          type: "depot",
          lat,
          lng,
          packages: 0,
        },
        ...prev,
      ];
    });
    setStatusNotice(
      "Depot ditempatkan. Gunakan alat Tambah Lokasi untuk menambah tujuan.",
    );
  };

  const handleAddStop = (stopData) => {
    const stopCount = nodes.filter((n) => n.type === "stop").length;
    if (!stopData || stopCount >= MAX_UCS_STOPS) {
      setLimitWarning(
        `Maksimal ${MAX_UCS_STOPS} lokasi tujuan untuk mencegah State-Space Explosion O(N · 2^N) pada memori browser saat menjalankan UCS.`,
      );
      return;
    }

    const newNode = {
      id: `stop-${Date.now()}`,
      name: stopData.name,
      type: "stop",
      lat: stopData.lat,
      lng: stopData.lng,
      packages: stopData.packages,
    };

    const hadResult = Boolean(ucsResult?.success);
    setNodes((prev) => [...prev, newNode]);
    setActivePreset(null);
    setLimitWarning("");
    clearUcsResult();
    setStatusNotice(
      hadResult
        ? `"${newNode.name}" (${newNode.packages} paket) ditambahkan. Hubungkan jalur lalu jalankan ulang UCS.`
        : `"${newNode.name}" (${newNode.packages} paket) ditambahkan. Gunakan Hubungkan Jalur untuk membuat edge.`,
    );
  };

  const handleUpdateNode = (nodeId, updates) => {
    const prevNode = nodes.find((n) => n.id === nodeId);
    const nameChanged = prevNode && prevNode.name !== updates.name;
    const packagesChanged =
      prevNode &&
      prevNode.type === "stop" &&
      prevNode.packages !== updates.packages;

    setNodes((prev) =>
      prev.map((n) => (n.id === nodeId ? { ...n, ...updates } : n)),
    );

    if (nameChanged && ucsResult?.success) {
      setUcsResult((prev) => {
        if (!prev?.success) return prev;
        return {
          ...prev,
          route: {
            ...prev.route,
            pathNodes: prev.route.pathNodes.map((n) =>
              n.id === nodeId ? { ...n, name: updates.name } : n,
            ),
          },
          traceLogs: prev.traceLogs.map((entry) =>
            entry.nodeId === nodeId
              ? { ...entry, nodeName: updates.name }
              : entry,
          ),
          playbackFrames: prev.playbackFrames.map((frame) => ({
            ...frame,
            nodeName: frame.nodeId === nodeId ? updates.name : frame.nodeName,
            evaluatedNeighbors: frame.evaluatedNeighbors.map((nb) =>
              nb.toNodeId === nodeId ? { ...nb, toNodeName: updates.name } : nb,
            ),
            topOpenQueue: frame.topOpenQueue.map((item) =>
              item.nodeId === nodeId
                ? { ...item, nodeName: updates.name }
                : item,
            ),
          })),
        };
      });
    }

    if (packagesChanged) {
      markRouteStale();
    }

    setActivePreset(null);
    setStatusNotice(
      packagesChanged && ucsResult?.success
        ? `Titik "${updates.name}" diperbarui (${updates.packages} paket) — hitung ulang UCS.`
        : `Titik "${updates.name}" diperbarui.`,
    );
  };

  const handleDeleteNode = (nodeId) => {
    const target = nodes.find((n) => n.id === nodeId);
    const hadResult = Boolean(ucsResult?.success);
    setNodes((prev) => prev.filter((n) => n.id !== nodeId));
    setEdges((prev) =>
      prev.filter((e) => e.from !== nodeId && e.to !== nodeId),
    );
    setSelectedEdgeId(null);
    setActivePreset(null);
    setLimitWarning("");
    clearUcsResult();
    if (target) {
      setStatusNotice(
        hadResult
          ? `Titik "${target.name}" dihapus. Rute sebelumnya dibersihkan — jalankan ulang UCS.`
          : `Titik "${target.name}" dan edge terkait dihapus.`,
      );
    }
  };

  const handleConnectNodes = (fromId, toId) => {
    const edgeId = createEdgeId(fromId, toId);
    const existing = edges.find((e) => e.id === edgeId);
    if (existing) {
      setSelectedEdgeId(existing.id);
      setStatusNotice("Jalur sudah tersedia. Editor bobot edge dibuka.");
      return;
    }

    const fromNode = nodes.find((n) => n.id === fromId);
    const toNode = nodes.find((n) => n.id === toId);
    if (!fromNode || !toNode) return;

    const distanceKm = Math.max(
      0.1,
      haversineDistanceKm(fromNode.lat, fromNode.lng, toNode.lat, toNode.lng),
    );
    const durationMin = estimateDurationMin(distanceKm);

    const newEdge = {
      id: edgeId,
      from: fromId,
      to: toId,
      distanceKm,
      durationMin,
      isManual: false,
      geometry: null,
      isRoadSnapped: false,
    };

    setEdges((prev) => [...prev, newEdge]);
    setSelectedEdgeId(newEdge.id);
    setActivePreset(null);
    markRouteStale();
    setStatusNotice(
      `Jalur ${fromNode.name} ↔ ${toNode.name} dibuat (${distanceKm.toFixed(2)} km). Menyesuaikan ruas jalan...`,
    );

    fetchRoadSegment(fromNode, toNode).then((road) => {
      if (!road) {
        setStatusNotice(
          `Jalur ${fromNode.name} ↔ ${toNode.name} memakai estimasi garis lurus (${distanceKm.toFixed(2)} km, ${durationMin.toFixed(1)} mnt).`,
        );
        return;
      }

      const roadDurationMin = estimateDurationMin(road.distanceKm);
      setEdges((currEdges) =>
        currEdges.map((edge) => {
          if (edge.id !== edgeId) return edge;
          return {
            ...edge,
            geometry: road.geometry,
            isRoadSnapped: true,
            ...(edge.isManual
              ? {}
              : {
                  distanceKm: road.distanceKm,
                  durationMin: roadDurationMin,
                }),
          };
        }),
      );
      setStatusNotice(
        `Jalur ${fromNode.name} ↔ ${toNode.name} disesuaikan ke jalan raya (${road.distanceKm.toFixed(2)} km, ${roadDurationMin.toFixed(1)} mnt).`,
      );
    });
  };

  const handleUpdateEdge = (edgeId, updates) => {
    setEdges((prev) =>
      prev.map((e) => (e.id === edgeId ? { ...e, ...updates } : e)),
    );
    setActivePreset(null);
    markRouteStale();
    setStatusNotice(
      `Bobot edge diperbarui: ${updates.distanceKm.toFixed(2)} km · ${updates.durationMin.toFixed(1)} mnt.`,
    );
  };

  const handleDeleteEdge = (edgeId) => {
    const hadResult = Boolean(ucsResult?.success);
    setEdges((prev) => prev.filter((e) => e.id !== edgeId));
    setSelectedEdgeId(null);
    setActivePreset(null);
    clearUcsResult();
    setStatusNotice(
      hadResult
        ? "Edge jalur dihapus. Rute sebelumnya dibersihkan — jalankan ulang UCS."
        : "Edge jalur dihapus.",
    );
  };

  const handleRunUCS = () => {
    const result = runStateSpaceUCS({ nodes, edges, weights, returnToDepot });

    if (!result.success) {
      setUcsResult(result);
      if (nodes.filter((n) => n.type === "stop").length > MAX_UCS_STOPS) {
        setLimitWarning(result.error);
      }
      setInspectorOpen(true);
      setActiveTab("summary");
      setStatusNotice(result.error);
      return;
    }

    const scenarioLabel =
      activePreset === "small"
        ? "Skenario Kecil (4 Tujuan)"
        : activePreset === "large"
          ? "Skenario Besar (7 Tujuan)"
          : `Graph Kustom (${result.metrics.stopCount} Tujuan)`;

    setUcsResult({ ...result, scenarioName: scenarioLabel });
    setIsRouteStale(false);
    if (result.playbackFrames && result.playbackFrames.length > 1) {
      setFrameIndex(0);
      setIsAnimating(true);
    } else {
      setFrameIndex(null);
      setIsAnimating(false);
    }
    setBenchmarkHistory((prev) => [
      {
        id: `run-${Date.now()}`,
        scenarioName: scenarioLabel,
        stopCount: result.metrics.stopCount,
        expandedNodes: result.metrics.expandedNodes,
        maxQueueSize: result.metrics.maxQueueSize,
        executionTimeMs: result.metrics.executionTimeMs,
        totalCost: result.route.totalCost,
      },
      ...prev,
    ]);

    setInspectorOpen(true);
    setActiveTab("summary");
    setStatusNotice(
      `UCS selesai (${result.metrics.executionTimeMs.toFixed(2)} ms) — Closed ${result.metrics.expandedNodes.toLocaleString("id-ID")}, Max Queue ${result.metrics.maxQueueSize.toLocaleString("id-ID")}.`,
    );
  };

  const handleTogglePlayPause = () => {
    if (playbackFrames.length === 0) return;
    if (isAnimating) {
      setIsAnimating(false);
      return;
    }
    if (frameIndex === null || frameIndex >= playbackFrames.length - 1) {
      setFrameIndex(0);
    }
    setIsAnimating(true);
  };

  const handleReplayAnimation = () => {
    if (playbackFrames.length === 0) return;
    setFrameIndex(0);
    setIsAnimating(true);
  };

  const handleSkipAnimation = () => {
    if (playbackFrames.length === 0) return;
    setIsAnimating(false);
    setFrameIndex(playbackFrames.length - 1);
  };

  const handleStepPrev = () => {
    if (playbackFrames.length === 0) return;
    setIsAnimating(false);
    setFrameIndex((prev) =>
      Math.max(0, (prev ?? playbackFrames.length - 1) - 1),
    );
  };

  const handleStepNext = () => {
    if (playbackFrames.length === 0) return;
    setIsAnimating(false);
    setFrameIndex((prev) =>
      Math.min(playbackFrames.length - 1, (prev ?? 0) + 1),
    );
  };

  const handleScrubFrame = (nextIdx) => {
    if (playbackFrames.length === 0) return;
    setIsAnimating(false);
    setFrameIndex(Math.max(0, Math.min(playbackFrames.length - 1, nextIdx)));
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#141111] text-[#F5F0EE]">
      <CommandHeader
        activePreset={activePreset}
        onLoadPreset={handleLoadPreset}
        onResetGraph={handleResetGraph}
        onRunUCS={handleRunUCS}
        isAnimating={isAnimating}
        onPauseAnimation={() => setIsAnimating(false)}
        isRouteStale={isRouteStale}
        nodeCount={nodes.length}
        edgeCount={edges.length}
        inspectorOpen={inspectorOpen}
        onToggleInspector={() => setInspectorOpen((prev) => !prev)}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <MapCanvas
          nodes={nodes}
          edges={edges}
          ucsResult={ucsResult}
          activeFrame={activeFrame}
          frameIndex={frameIndex ?? 0}
          totalFrames={playbackFrames.length}
          isAnimating={isAnimating}
          playbackSpeed={playbackSpeed}
          onTogglePlayPause={handleTogglePlayPause}
          onReplayAnimation={handleReplayAnimation}
          onSkipAnimation={handleSkipAnimation}
          onStepPrev={handleStepPrev}
          onStepNext={handleStepNext}
          onScrubFrame={handleScrubFrame}
          onChangePlaybackSpeed={setPlaybackSpeed}
          resizeSignal={`${inspectorOpen}`}
          activeMode={activeMode}
          onSelectMode={setActiveMode}
          showEdgeLabels={showEdgeLabels}
          onToggleEdgeLabels={() => setShowEdgeLabels((prev) => !prev)}
          followRoads={followRoads}
          onToggleFollowRoads={() => setFollowRoads((prev) => !prev)}
          fitTrigger={fitTrigger}
          statusNotice={statusNotice}
          limitWarning={limitWarning}
          onDismissLimitWarning={() => setLimitWarning("")}
          onSetDepot={handleSetDepot}
          onAddStop={handleAddStop}
          onUpdateNode={handleUpdateNode}
          onDeleteNode={handleDeleteNode}
          onConnectNodes={handleConnectNodes}
          onUpdateEdge={handleUpdateEdge}
          onDeleteEdge={handleDeleteEdge}
          selectedEdgeId={selectedEdgeId}
          onSelectEdge={setSelectedEdgeId}
        />

        {inspectorOpen && (
          <RightInspector
            weights={weights}
            onWeightChange={handleWeightChange}
            onResetWeights={handleResetWeights}
            returnToDepot={returnToDepot}
            onReturnToDepotChange={handleReturnToDepotChange}
            isRouteStale={isRouteStale}
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            ucsResult={ucsResult}
            benchmarkHistory={benchmarkHistory}
            onClearBenchmark={() => setBenchmarkHistory([])}
          />
        )}
      </div>
    </div>
  );
}
