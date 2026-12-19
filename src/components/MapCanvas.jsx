import { Fragment, useEffect, useMemo, useState } from "react";
import L from "leaflet";
import {
  MapContainer,
  Marker,
  Pane,
  Polyline,
  TileLayer,
  Tooltip,
  ZoomControl,
  useMap,
  useMapEvents,
} from "react-leaflet";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Eye,
  EyeOff,
  Flag,
  GitFork,
  Layers,
  Loader2,
  MapPin,
  MapPinCheck,
  Move,
  Pause,
  Play,
  RotateCcw,
  Route,
  SkipForward,
  StepBack,
  StepForward,
  Trash2,
  X,
} from "lucide-react";
import {
  createEdgeId,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  estimateDurationMin,
  estimateRoadDistanceKm,
  formatDistanceKm,
  formatDurationMin,
} from "../utils/geo";
import { getEdgePolyline } from "../utils/roadRouting";
import { classifyDeadEndEdges } from "../algorithms/ucsAlgorithm";

const OSM_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const MAP_MODES = [
  {
    id: "pick-start",
    label: "Titik Start",
    hint: "Klik peta (atau cari alamat di panel kanan) untuk menetapkan titik Start",
    icon: Flag,
  },
  {
    id: "pick-end",
    label: "Titik Goal",
    hint: "Klik peta (atau cari alamat di panel kanan) untuk menetapkan titik Goal",
    icon: MapPinCheck,
  },
  {
    id: "move-node",
    label: "Geser Titik",
    hint: "Klik atau geser marker Start / Goal untuk menyesuaikan posisi di peta",
    icon: Move,
  },
];

function escapeHtml(text) {
  return String(text ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function createNodeIcon({
  badgeText,
  nodeName,
  stepOrder,
  isStartNode,
  isEndNode,
  isOnOptimalPath,
  isConnectSource,
  isSelected,
  isRelocatingTarget,
  isActiveSearchNode,
}) {
  const hasStep = Number.isInteger(stepOrder);
  const bgColor = isStartNode
    ? "#0E0C0C"
    : isEndNode || isOnOptimalPath || isActiveSearchNode
      ? "#991B1B"
      : "#3A3232";
  const borderRadius = isStartNode ? "5px" : "9999px";

  const ringStyle = isActiveSearchNode
    ? "box-shadow: 0 0 0 4px rgba(239,68,68,0.42), 0 0 0 2px #EF4444, 0 2px 8px rgba(0,0,0,0.55);"
    : isRelocatingTarget
      ? "box-shadow: 0 0 0 2.5px #DC2626, 0 0 0 5px rgba(245,240,238,0.88), 0 2px 8px rgba(0,0,0,0.55);"
      : isConnectSource
        ? "box-shadow: 0 0 0 3px #EF4444, 0 2px 6px rgba(0,0,0,0.5);"
        : isSelected
          ? "box-shadow: 0 0 0 3px #F5F0EE, 0 2px 6px rgba(0,0,0,0.5);"
          : isEndNode
            ? "box-shadow: 0 0 0 2.5px #DC2626, 0 2px 6px rgba(0,0,0,0.5);"
            : isOnOptimalPath
              ? "box-shadow: 0 0 0 2px #EF4444, 0 2px 6px rgba(0,0,0,0.45);"
              : "box-shadow: 0 2px 6px rgba(0,0,0,0.45);";

  const size = isStartNode || isEndNode ? 30 : 28;
  const fontSize = isStartNode || isEndNode ? 12 : 11;

  const roleTagText =
    isStartNode && isEndNode ? "S·E" : isStartNode ? "S" : isEndNode ? "E" : "";

  const roleBadgeHtml = roleTagText
    ? `<span style="
        position:absolute;
        bottom:-9px;
        left:50%;
        transform:translateX(-50%);
        padding:1px 4px;
        border-radius:2px;
        background:${isEndNode && !isStartNode ? "#991B1B" : "#141111"};
        border:1px solid ${isEndNode ? "#EF4444" : "#6B5E5B"};
        color:#FAF8F6;
        font-family:'JetBrains Mono', monospace;
        font-size:8px;
        font-weight:700;
        line-height:1.1;
        white-space:nowrap;
        box-shadow:0 1px 3px rgba(0,0,0,0.55);
      ">${roleTagText}</span>`
    : "";

  const orderBadgeHtml = hasStep
    ? `<span style="
        position:absolute;
        top:-8px;
        right:-8px;
        min-width:18px;
        height:18px;
        padding:0 4px;
        border-radius:3px;
        background:#DC2626;
        border:2px solid #141111;
        color:#FAF8F6;
        display:flex;
        align-items:center;
        justify-content:center;
        font-family:'JetBrains Mono', monospace;
        font-size:10px;
        font-weight:700;
        line-height:1;
        box-shadow:0 1px 3px rgba(0,0,0,0.5);
      ">${stepOrder}</span>`
    : "";

  const safeName = escapeHtml(nodeName);
  const nameTopPx = size + (roleTagText ? 11 : 4);
  const isHighlightedNode = isStartNode || isEndNode || isOnOptimalPath;
  const nameBorderColor = isHighlightedNode ? "#BFDBFE" : "#93C5FD";
  const nameLabelHtml = safeName
    ? `<div style="
        position:absolute;
        top:${nameTopPx}px;
        left:50%;
        transform:translateX(-50%);
        padding:2px 6px;
        border-radius:3px;
        background:#2563EB;
        border:1.5px solid ${nameBorderColor};
        color:#FFFFFF;
        font-family:'Public Sans', system-ui, sans-serif;
        font-size:10px;
        font-weight:700;
        line-height:1.2;
        white-space:nowrap;
        pointer-events:none;
        box-shadow:0 2px 6px rgba(0,0,0,0.6);
      ">${safeName}</div>`
    : "";

  return L.divIcon({
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="position:relative;width:${size}px;height:${size}px;">
      <div style="
        width:${size}px;
        height:${size}px;
        border-radius:${borderRadius};
        background:${bgColor};
        border:2.5px solid #F5F0EE;
        color:#F5F0EE;
        display:flex;
        align-items:center;
        justify-content:center;
        font-family:'JetBrains Mono', monospace;
        font-size:${fontSize}px;
        font-weight:600;
        line-height:1;
        ${ringStyle}
      ">${badgeText}</div>
      ${orderBadgeHtml}
      ${roleBadgeHtml}
      ${nameLabelHtml}
    </div>`,
  });
}

const pendingPinIcon = L.divIcon({
  className: "",
  iconSize: [22, 22],
  iconAnchor: [11, 11],
  html: `<div style="
    width:22px;
    height:22px;
    border-radius:9999px;
    background:rgba(239,68,68,0.24);
    border:2px dashed #EF4444;
  "></div>`,
});

function MapInteractionLayer({ useCrosshair, onMapClick }) {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();
    if (useCrosshair) {
      container.classList.add("map-cursor-crosshair");
    } else {
      container.classList.remove("map-cursor-crosshair");
    }
    return () => container.classList.remove("map-cursor-crosshair");
  }, [map, useCrosshair]);

  useMapEvents({
    click(e) {
      onMapClick(e.latlng);
    },
  });

  return null;
}

function FitBoundsController({ nodes, fitTrigger }) {
  const map = useMap();

  useEffect(() => {
    if (!fitTrigger || nodes.length === 0) return;
    if (nodes.length === 1) {
      map.flyTo([nodes[0].lat, nodes[0].lng], 14, { duration: 0.45 });
      return;
    }
    const bounds = L.latLngBounds(nodes.map((n) => [n.lat, n.lng]));
    map.fitBounds(bounds, { padding: [64, 64], maxZoom: 15, animate: true });
  }, [fitTrigger, map, nodes]);

  return null;
}

function MapResizeController({ resizeSignal }) {
  const map = useMap();

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      map.invalidateSize({ animate: false });
    });
    return () => window.cancelAnimationFrame(id);
  }, [map, resizeSignal]);

  return null;
}

export default function MapCanvas({
  nodes,
  edges,
  startNodeId = null,
  endNodeId = null,
  onStartNodeChange,
  onEndNodeChange,
  onPickEndpointOnMap,
  ucsResult,
  activeFrame,
  frameIndex = 0,
  totalFrames = 0,
  isAnimating = false,
  playbackSpeed = "normal",
  onTogglePlayPause,
  onReplayAnimation,
  onSkipAnimation,
  onStepPrev,
  onStepNext,
  onScrubFrame,
  onChangePlaybackSpeed,
  resizeSignal,
  activeMode,
  onSelectMode,
  showEdgeLabels,
  onToggleEdgeLabels,
  followRoads = true,
  onToggleFollowRoads,
  includeDetours = true,
  onToggleDetours,
  fitTrigger,
  statusNotice,
  roadLoadState = { isLoading: false, message: "", error: "" },
  onRetryLoadRoadGraph,
  onAddNode,
  onUpdateNode,
  onDeleteNode,
  onConnectNodes,
  onUpdateEdge,
  onRecalculateEdge,
  onFindDetoursForEdge,
  onDeleteEdge,
  selectedEdgeId,
  onSelectEdge,
  criterionMode = "distance",
}) {
  const [pendingNodeCoord, setPendingNodeCoord] = useState(null);
  const [newNodeName, setNewNodeName] = useState("");

  const [connectSourceId, setConnectSourceId] = useState(null);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [isPickingNodeCoord, setIsPickingNodeCoord] = useState(false);
  const [showStepDetails, setShowStepDetails] = useState(false);
  const [showExplorationTrace, setShowExplorationTrace] = useState(true);

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const edgeMap = useMemo(() => new Map(edges.map((e) => [e.id, e])), [edges]);

  // Hanya tampilkan node Start dan Goal di peta (jaringan jalur/edges tetap utuh)
  const visibleEndpointNodes = useMemo(
    () => nodes.filter((n) => n.id === startNodeId || n.id === endNodeId),
    [nodes, startNodeId, endNodeId],
  );

  const isExploringPlayback = Boolean(
    activeFrame && (isAnimating || frameIndex < totalFrames - 1),
  );
  const optimalRoute =
    ucsResult?.success && !isExploringPlayback ? ucsResult.route : null;
  const traceFrame =
    activeFrame ??
    (ucsResult?.success && ucsResult.playbackFrames?.length
      ? ucsResult.playbackFrames[ucsResult.playbackFrames.length - 1]
      : null);

  const liveClassification = useMemo(
    () =>
      classifyDeadEndEdges({
        nodes,
        edges,
        startNodeId,
        endNodeId,
      }),
    [nodes, edges, startNodeId, endNodeId],
  );

  const deadEndEdgeIdSet = useMemo(() => {
    if (ucsResult?.success && ucsResult.routeClassification?.deadEndEdgeIds) {
      return new Set(ucsResult.routeClassification.deadEndEdgeIds);
    }
    return new Set(liveClassification.deadEndEdgeIds);
  }, [ucsResult, liveClassification]);

  const secondaryEdgeIdSet = useMemo(() => {
    if (ucsResult?.success && ucsResult.routeClassification?.secondaryEdgeIds) {
      return new Set(ucsResult.routeClassification.secondaryEdgeIds);
    }
    return new Set();
  }, [ucsResult]);

  const explorationPositions = useMemo(() => {
    if (!isExploringPlayback || !activeFrame?.pathNodeIds) return [];
    const ids = activeFrame.pathNodeIds;
    if (ids.length < 2) return [];

    const stitched = [];
    const edgeIds = activeFrame.pathEdgeIds ?? [];
    for (let i = 0; i < ids.length - 1; i += 1) {
      const u = nodeMap.get(ids[i]);
      const v = nodeMap.get(ids[i + 1]);
      if (!u || !v) continue;
      const edge =
        (edgeIds[i] ? edgeMap.get(edgeIds[i]) : null) ??
        edgeMap.get(createEdgeId(u.id, v.id)) ??
        edges.find(
          (e) =>
            (e.from === u.id && e.to === v.id) ||
            (e.from === v.id && e.to === u.id),
        );
      const segPoints = getEdgePolyline(edge, u, v, followRoads);
      if (stitched.length > 0 && segPoints.length > 0) {
        stitched.push(...segPoints.slice(1));
      } else {
        stitched.push(...segPoints);
      }
    }
    return stitched;
  }, [isExploringPlayback, activeFrame, nodeMap, edgeMap, edges, followRoads]);

  const isDenseRoadGraph = edges.length > 45;

  const waveSegments = useMemo(() => {
    if (
      !showExplorationTrace ||
      !ucsResult?.success ||
      !traceFrame?.waveEdges
    ) {
      return [];
    }
    const order = { rejected: 0, open: 1, closed: 2, accepted: 2 };
    return traceFrame.waveEdges
      .map((we) => {
        const edge = edgeMap.get(we.edgeId);
        const fromNode = nodeMap.get(we.fromId);
        const toNode = nodeMap.get(we.toId);
        if (!edge || !fromNode || !toNode) return null;
        if (
          followRoads &&
          (!edge.isRoadSnapped || !Array.isArray(edge.geometry))
        ) {
          return null;
        }
        return {
          key: `wave-${we.edgeId}-${we.status}`,
          status: we.status,
          isDetour: we.isDetour || Boolean(edge.isDetour),
          positions: getEdgePolyline(edge, fromNode, toNode, followRoads),
        };
      })
      .filter(Boolean)
      .sort((a, b) => (order[a.status] ?? 0) - (order[b.status] ?? 0));
  }, [
    showExplorationTrace,
    ucsResult?.success,
    traceFrame,
    edgeMap,
    nodeMap,
    followRoads,
  ]);

  const frontierSegments = useMemo(() => {
    if (!isExploringPlayback || !activeFrame?.evaluatedNeighbors) return [];
    const origin = nodeMap.get(activeFrame.nodeId);
    if (!origin) return [];
    return activeFrame.evaluatedNeighbors
      .map((nb) => {
        const target = nodeMap.get(nb.toNodeId);
        if (!target) return null;
        const edge = edgeMap.get(nb.edgeId);
        if (
          followRoads &&
          (!edge?.isRoadSnapped || !Array.isArray(edge?.geometry))
        ) {
          return null;
        }
        return {
          key: `${activeFrame.iteration}-${nb.edgeId}-${nb.toNodeId}`,
          action: nb.action,
          positions: getEdgePolyline(edge, origin, target, followRoads),
        };
      })
      .filter(Boolean);
  }, [isExploringPlayback, activeFrame, nodeMap, edgeMap, followRoads]);

  const optimalEdgeIdSet = useMemo(() => {
    if (!optimalRoute) return new Set();
    return new Set(optimalRoute.pathEdges.map((seg) => seg.edgeId));
  }, [optimalRoute]);

  // Cost aktual tiap segmen rute optimal (dihitung UCS dengan sisa muatan saat melintas).
  // Edge yang dilewati lebih dari sekali menampilkan setiap cost-nya.
  const routeCostByEdge = useMemo(() => {
    const map = new Map();
    if (!optimalRoute) return map;
    for (const seg of optimalRoute.pathEdges) {
      if (!map.has(seg.edgeId)) map.set(seg.edgeId, []);
      map.get(seg.edgeId).push(seg.stepCost);
    }
    return map;
  }, [optimalRoute]);

  const pathStepMap = useMemo(() => {
    const map = new Map();
    if (!optimalRoute) return map;
    optimalRoute.pathNodeIds.forEach((nodeId, idx) => {
      if (idx > 0 && idx < optimalRoute.pathNodeIds.length - 1) {
        map.set(nodeId, idx);
      }
    });
    return map;
  }, [optimalRoute]);

  const optimalNodeIdSet = useMemo(() => {
    if (!optimalRoute) return new Set();
    return new Set(optimalRoute.pathNodeIds);
  }, [optimalRoute]);

  const selectedEdge = useMemo(
    () => edges.find((e) => e.id === selectedEdgeId) ?? null,
    [edges, selectedEdgeId],
  );

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );

  const activeConnectSourceId =
    activeMode === "connect-edge" ? connectSourceId : null;
  const activePendingNodeCoord =
    activeMode === "add-node" ? pendingNodeCoord : null;
  const isRelocatingSelectedNode =
    Boolean(selectedNode) && (isPickingNodeCoord || activeMode === "move-node");
  const useCrosshairCursor =
    isRelocatingSelectedNode ||
    activeMode === "pick-start" ||
    activeMode === "pick-end" ||
    activeMode === "add-node";

  useEffect(() => {
    if (!isPickingNodeCoord) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setIsPickingNodeCoord(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPickingNodeCoord]);

  const handleSelectModeInternal = (nextMode) => {
    setIsPickingNodeCoord(false);
    setPendingNodeCoord(null);
    if (nextMode === "connect-edge") {
      setSelectedNodeId(null);
    } else {
      setConnectSourceId(null);
    }
    onSelectMode(nextMode);
  };

  const handleMapClick = (latlng) => {
    if (isRelocatingSelectedNode && selectedNode) {
      onUpdateNode(selectedNode.id, {
        lat: Number(latlng.lat.toFixed(5)),
        lng: Number(latlng.lng.toFixed(5)),
      });
      if (isPickingNodeCoord && activeMode !== "move-node") {
        setIsPickingNodeCoord(false);
      }
      return;
    }

    if (activeMode === "pick-start") {
      setPendingNodeCoord(null);
      setSelectedNodeId(null);
      setIsPickingNodeCoord(false);
      onSelectEdge(null);
      onPickEndpointOnMap?.("start", latlng);
      return;
    }

    if (activeMode === "pick-end") {
      setPendingNodeCoord(null);
      setSelectedNodeId(null);
      setIsPickingNodeCoord(false);
      onSelectEdge(null);
      onPickEndpointOnMap?.("end", latlng);
      return;
    }

    if (activeMode === "move-node") {
      setPendingNodeCoord(null);
      onSelectEdge(null);
      return;
    }

    if (activeMode === "add-node") {
      setSelectedNodeId(null);
      setIsPickingNodeCoord(false);
      onSelectEdge(null);
      setPendingNodeCoord({ lat: latlng.lat, lng: latlng.lng });
      setNewNodeName(`Titik ${nodes.length + 1}`);
      return;
    }

    setPendingNodeCoord(null);
    setConnectSourceId(null);
    setSelectedNodeId(null);
    setIsPickingNodeCoord(false);
    onSelectEdge(null);
  };

  const handleNodeClick = (node) => {
    if (activeMode === "connect-edge") {
      setPendingNodeCoord(null);
      setSelectedNodeId(null);
      setIsPickingNodeCoord(false);

      if (!activeConnectSourceId) {
        setConnectSourceId(node.id);
        return;
      }

      if (activeConnectSourceId === node.id) {
        setConnectSourceId(null);
        return;
      }

      onConnectNodes(activeConnectSourceId, node.id);
      setConnectSourceId(null);
      return;
    }

    setPendingNodeCoord(null);
    setIsPickingNodeCoord(false);
    onSelectEdge(null);
    setSelectedNodeId(node.id);
  };

  const handleSubmitNewNode = (e) => {
    e.preventDefault();
    if (!activePendingNodeCoord) return;
    const trimmedName = newNodeName.trim() || `Titik ${nodes.length + 1}`;

    onAddNode({
      lat: activePendingNodeCoord.lat,
      lng: activePendingNodeCoord.lng,
      name: trimmedName,
    });
    setPendingNodeCoord(null);
  };

  const currentModeObj =
    MAP_MODES.find((m) => m.id === activeMode) ?? MAP_MODES[0];
  const connectSourceNode = activeConnectSourceId
    ? nodeMap.get(activeConnectSourceId)
    : null;

  return (
    <main
      aria-label="Kanvas Peta Graph Pengantaran"
      className="flex-1 min-w-0 relative flex flex-col overflow-hidden bg-[#141111]"
    >
      {/* Interactive Leaflet Viewport */}
      <div className="flex-1 relative overflow-hidden">
        <MapContainer
          center={DEFAULT_MAP_CENTER}
          zoom={DEFAULT_MAP_ZOOM}
          zoomControl={false}
          className="h-full w-full z-0"
        >
          <TileLayer
            url={OSM_TILE_URL}
            attribution={OSM_ATTRIBUTION}
            maxZoom={19}
          />
          <ZoomControl position="bottomright" />
          <MapInteractionLayer
            useCrosshair={useCrosshairCursor}
            onMapClick={handleMapClick}
          />
          <FitBoundsController
            nodes={visibleEndpointNodes.length > 0 ? visibleEndpointNodes : nodes}
            fitTrigger={fitTrigger}
          />
          <MapResizeController resizeSignal={resizeSignal} />

          {/* Pane berurutan agar jalur bertumpuk tetap terbaca jelas */}
          <Pane name="ucs-rejected-pane" style={{ zIndex: 410 }} />
          <Pane name="ucs-accepted-pane" style={{ zIndex: 420 }} />
          <Pane name="ucs-active-pane" style={{ zIndex: 430 }} />
          <Pane name="ucs-optimal-pane" style={{ zIndex: 440 }} />

          {/* Base Graph Edges */}
          {edges.map((edge) => {
            const fromNode = nodeMap.get(edge.from);
            const toNode = nodeMap.get(edge.to);
            if (!fromNode || !toNode) return null;

            const isSelected = edge.id === selectedEdgeId;
            const isOptimal = optimalEdgeIdSet.has(edge.id);
            const isDeadEnd = !isOptimal && deadEndEdgeIdSet.has(edge.id);
            const isSecondary =
              !isOptimal && !isDeadEnd && secondaryEdgeIdSet.has(edge.id);
            const routeCosts = routeCostByEdge.get(edge.id);

            const tooltipClass = isSelected
              ? "edge-weight-tooltip edge-weight-tooltip-selected"
              : isOptimal
                ? "edge-weight-tooltip edge-weight-tooltip-optimal"
                : "edge-weight-tooltip";

            const positions = getEdgePolyline(
              edge,
              fromNode,
              toNode,
              followRoads,
            );

            const hasActiveRouteOverlay = Boolean(
              optimalRoute || isExploringPlayback,
            );
            const isMutedBackgroundEdge =
              Boolean(optimalRoute) &&
              !isOptimal &&
              !isSelected &&
              !isDeadEnd &&
              !isSecondary;

            const baseLabelText =
              criterionMode === "distance"
                ? formatDistanceKm(edge.distanceKm)
                : criterionMode === "time"
                  ? formatDurationMin(edge.durationMin)
                  : `${formatDistanceKm(edge.distanceKm)} · ${formatDurationMin(edge.durationMin)}${
                      routeCosts
                        ? ` · C ${routeCosts.map((c) => c.toFixed(2)).join(" + ")}`
                        : ""
                    }`;
            const hasValidRoad =
              !followRoads ||
              (edge.isRoadSnapped &&
                Array.isArray(edge.geometry) &&
                edge.geometry.length >= 2);
            const isMissingRoad = followRoads && !hasValidRoad;

            const labelParts = [];
            if (edge.branchLabel) labelParts.push(edge.branchLabel);
            if (isMissingRoad) {
              labelParts.push(
                edge.isRoutingPending
                  ? "Memuat rute jalan..."
                  : "Gagal muat OSRM · Klik coba lagi",
              );
            } else {
              labelParts.push(baseLabelText);
            }
            if (isDeadEnd) labelParts.push("Buntu");
            const edgeLabelText = labelParts.join(" · ");

            return (
              <Fragment
                key={`${edge.id}-${fromNode.lat.toFixed(4)},${fromNode.lng.toFixed(4)}-${toNode.lat.toFixed(4)},${toNode.lng.toFixed(4)}-${criterionMode}-${edge.distanceKm}-${edge.durationMin}-${showEdgeLabels ? "lbl" : "nolbl"}-${isSelected ? "sel" : isOptimal ? "opt" : isDeadEnd ? "dead" : isSecondary ? "sec" : optimalRoute ? "muted" : hasActiveRouteOverlay ? "dim" : "norm"}-${followRoads && edge.isRoadSnapped ? "road" : "line"}`}
              >
                {!isOptimal && !isDenseRoadGraph && (
                  <Polyline
                    positions={positions}
                    interactive={false}
                    pathOptions={{
                      color: isDeadEnd ? "#500724" : "#141111",
                      weight: isSelected
                        ? 8
                        : isDeadEnd
                          ? 6
                          : isSecondary
                            ? 5.25
                            : isMutedBackgroundEdge
                              ? 3.5
                              : hasActiveRouteOverlay
                                ? 5
                                : 6.25,
                      opacity: isSelected
                        ? 0.92
                        : isDeadEnd
                          ? 0.8
                          : isSecondary
                            ? 0.65
                            : isMutedBackgroundEdge
                              ? 0.16
                              : hasActiveRouteOverlay
                                ? 0.55
                                : 0.85,
                      lineCap: "round",
                      lineJoin: "round",
                    }}
                  />
                )}
                <Polyline
                  positions={positions}
                  pathOptions={{
                    color: isMissingRoad
                      ? edge.isRoutingPending
                        ? "#FACC15"
                        : "#EF4444"
                      : isSelected
                        ? "#F5F0EE"
                        : isDenseRoadGraph
                          ? "#475569"
                          : edge.isDetour && !isOptimal
                            ? "#B45309"
                            : isMutedBackgroundEdge
                              ? "#574D4B"
                              : "#6096C8",
                    weight: isMissingRoad
                      ? 2.25
                      : isSelected
                        ? 4.25
                        : isDenseRoadGraph
                          ? hasActiveRouteOverlay
                            ? 1.5
                            : 2.0
                          : isDeadEnd
                            ? 3.25
                            : isSecondary
                              ? 2.75
                              : edge.isDetour && !isOptimal
                                ? 2.25
                                : isMutedBackgroundEdge
                                  ? 1.75
                                  : hasActiveRouteOverlay
                                    ? 2.5
                                    : 3.25,
                    dashArray: isMissingRoad
                      ? "2 6"
                      : isSelected || isOptimal || isDenseRoadGraph
                        ? undefined
                        : "7 5",
                    opacity: isMissingRoad
                      ? 0.78
                      : isSelected
                        ? 1
                        : isOptimal
                          ? 0.18
                          : isDenseRoadGraph
                            ? hasActiveRouteOverlay
                              ? 0.25
                              : 0.48
                            : isDeadEnd
                              ? 0.92
                              : isSecondary
                                ? 0.68
                                : edge.isDetour
                                  ? 0.42
                                  : isMutedBackgroundEdge
                                    ? 0.28
                                    : hasActiveRouteOverlay
                                      ? 0.55
                                      : 0.92,
                    lineCap: "round",
                    lineJoin: "round",
                  }}
                  eventHandlers={{
                    click: (e) => {
                      L.DomEvent.stopPropagation(e);
                      setPendingNodeCoord(null);
                      setSelectedNodeId(null);
                      setIsPickingNodeCoord(false);
                      onSelectEdge(edge.id);
                    },
                  }}
                >
                  {showEdgeLabels &&
                    (!isDenseRoadGraph || isSelected) &&
                    (!optimalRoute || isOptimal || isSelected || isDeadEnd) && (
                      <Tooltip
                        permanent
                        direction="center"
                        className={tooltipClass}
                      >
                        {edgeLabelText}
                      </Tooltip>
                    )}
                </Polyline>
              </Fragment>
            );
          })}

          {/* Persistent UCS Exploration Trace Layers (Open List vs Closed List) */}
          {showExplorationTrace &&
            waveSegments.map((seg) => {
              if (seg.status === "rejected") {
                return (
                  <Polyline
                    key={seg.key}
                    pane="ucs-rejected-pane"
                    positions={seg.positions}
                    interactive={false}
                    pathOptions={{
                      color: seg.isDetour ? "#EF4444" : "#94A3B8",
                      weight: isDenseRoadGraph ? 2 : 2.75,
                      dashArray: "6 5",
                      opacity: isDenseRoadGraph ? 0.35 : 0.48,
                      lineCap: "round",
                      lineJoin: "round",
                    }}
                  />
                );
              }
              if (seg.status === "open") {
                return (
                  <Polyline
                    key={seg.key}
                    pane="ucs-accepted-pane"
                    positions={seg.positions}
                    interactive={false}
                    pathOptions={{
                      color: "#38BDF8",
                      weight: isDenseRoadGraph ? 2.5 : 3,
                      dashArray: "5 4",
                      opacity: 0.88,
                      lineCap: "round",
                      lineJoin: "round",
                    }}
                  />
                );
              }
              return (
                <Polyline
                  key={seg.key}
                  pane="ucs-accepted-pane"
                  positions={seg.positions}
                  interactive={false}
                  pathOptions={{
                    color: "#06B6D4",
                    weight: isDenseRoadGraph ? 2.75 : 3.25,
                    opacity: 0.9,
                    lineCap: "round",
                    lineJoin: "round",
                  }}
                />
              );
            })}

          {/* Step Aktif: Kuning Putus-Putus Tebal (Segmen / Rute yang Sedang Ditelusuri) */}
          {isExploringPlayback &&
            frontierSegments.map((seg) => (
              <Polyline
                key={seg.key}
                pane="ucs-active-pane"
                positions={seg.positions}
                interactive={false}
                pathOptions={{
                  color: seg.action === "push" ? "#FACC15" : "#F87171",
                  weight: seg.action === "push" ? 4.25 : 3,
                  dashArray: "8 6",
                  opacity: 0.95,
                  lineCap: "round",
                  lineJoin: "round",
                }}
              />
            ))}

          {isExploringPlayback && explorationPositions.length >= 2 && (
            <Fragment>
              <Polyline
                pane="ucs-active-pane"
                positions={explorationPositions}
                interactive={false}
                pathOptions={{
                  color: "#141111",
                  weight: 7.5,
                  opacity: 0.9,
                  lineCap: "round",
                  lineJoin: "round",
                }}
              />
              <Polyline
                pane="ucs-active-pane"
                positions={explorationPositions}
                interactive={false}
                pathOptions={{
                  color: "#FACC15",
                  weight: 4.5,
                  dashArray: "8 6",
                  opacity: 0.98,
                  lineCap: "round",
                  lineJoin: "round",
                }}
              />
            </Fragment>
          )}

          {/* Optimal UCS Route Overlay (Oranye Tebal di Pane Paling Atas) */}
          {optimalRoute &&
            optimalRoute.pathEdges.map((seg, idx) => {
              const fromNode = nodeMap.get(seg.from);
              const toNode = nodeMap.get(seg.to);
              if (!fromNode || !toNode) return null;
              const edge = edgeMap.get(seg.edgeId);
              if (
                followRoads &&
                (!edge?.isRoadSnapped || !Array.isArray(edge?.geometry))
              ) {
                return null;
              }
              const positions = getEdgePolyline(
                edge,
                fromNode,
                toNode,
                followRoads,
              );
              return (
                <Fragment key={`opt-seg-${idx}-${seg.edgeId}`}>
                  <Polyline
                    pane="ucs-optimal-pane"
                    positions={positions}
                    interactive={false}
                    pathOptions={{
                      color: "#141111",
                      weight: 9,
                      opacity: 0.92,
                      lineCap: "round",
                      lineJoin: "round",
                    }}
                  />
                  <Polyline
                    pane="ucs-optimal-pane"
                    positions={positions}
                    pathOptions={{
                      color: "#F97316",
                      weight: 5,
                      opacity: 1,
                      lineCap: "round",
                      lineJoin: "round",
                    }}
                    eventHandlers={{
                      click: (e) => {
                        L.DomEvent.stopPropagation(e);
                        setPendingNodeCoord(null);
                        setSelectedNodeId(null);
                        setIsPickingNodeCoord(false);
                        onSelectEdge(seg.edgeId);
                      },
                    }}
                  />
                </Fragment>
              );
            })}

          {/* Pending Node Placement Preview */}
          {activePendingNodeCoord && (
            <Marker
              position={[
                activePendingNodeCoord.lat,
                activePendingNodeCoord.lng,
              ]}
              icon={pendingPinIcon}
              interactive={false}
            />
          )}

          {/* Graph Nodes: Hanya merender marker Start (S) dan Goal/End (E) */}
          {visibleEndpointNodes.map((node) => {
            const isStartNode = node.id === startNodeId;
            const isEndNode = node.id === endNodeId;
            const isOnOptimalPath = optimalNodeIdSet.has(node.id);
            const stepOrder = pathStepMap.get(node.id);
            const badgeText =
              isStartNode && isEndNode ? "S" : isStartNode ? "S" : "E";
            const isConnectSource = activeConnectSourceId === node.id;
            const isSelected = selectedNodeId === node.id;
            const isRelocatingTarget =
              isSelected && (isPickingNodeCoord || activeMode === "move-node");
            const isActiveSearchNode =
              isExploringPlayback && activeFrame?.nodeId === node.id;

            return (
              <Marker
                key={`${node.id}-${node.name}-${stepOrder ?? "none"}-${isStartNode ? "s" : ""}-${isEndNode ? "e" : ""}-${isOnOptimalPath ? "opt" : "bg"}-${isActiveSearchNode ? "scan" : "idle"}`}
                position={[node.lat, node.lng]}
                draggable={activeMode !== "connect-edge"}
                zIndexOffset={
                  isActiveSearchNode
                    ? 900
                    : isRelocatingTarget
                      ? 860
                      : isStartNode || isEndNode
                        ? 820
                        : isOnOptimalPath
                          ? 780
                          : 700
                }
                icon={createNodeIcon({
                  badgeText,
                  nodeName: node.name,
                  stepOrder,
                  isStartNode,
                  isEndNode,
                  isOnOptimalPath,
                  isConnectSource,
                  isSelected,
                  isRelocatingTarget,
                  isActiveSearchNode,
                })}
                eventHandlers={{
                  click: (e) => {
                    L.DomEvent.stopPropagation(e);
                    handleNodeClick(node);
                  },
                  dragend: (e) => {
                    const pos = e.target.getLatLng();
                    if (!pos) return;
                    setPendingNodeCoord(null);
                    setIsPickingNodeCoord(false);
                    onSelectEdge(null);
                    setSelectedNodeId(node.id);
                    onUpdateNode(node.id, {
                      lat: Number(pos.lat.toFixed(5)),
                      lng: Number(pos.lng.toFixed(5)),
                    });
                  },
                }}
              >
                <Tooltip
                  direction="top"
                  offset={[0, isStartNode || isEndNode ? -16 : -15]}
                  className="node-name-tooltip"
                >
                  {(isStartNode || isEndNode) && (
                    <span className="mr-1.5 font-mono text-[10px] font-bold text-[#FCA5A5]">
                      {isStartNode && isEndNode
                        ? "[Start · Goal]"
                        : isStartNode
                          ? "[Start]"
                          : "[Goal]"}
                    </span>
                  )}
                  <span>{node.name}</span>
                </Tooltip>
              </Marker>
            );
          })}
        </MapContainer>

        {/* Top-Left Floating Map Tool Dock */}
        <div className="absolute top-3.5 left-3.5 z-[1000] flex flex-col items-start gap-1.5 max-w-[calc(100%-260px)]">
          <div
            role="radiogroup"
            aria-label="Alat penyunting graph di peta"
            className="inline-flex items-center p-0.5 rounded-[4px] bg-[#141111] border border-[#332B2B] shadow-md"
          >
            {MAP_MODES.map((mode) => {
              const Icon = mode.icon;
              const isActive = activeMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="radio"
                  aria-checked={isActive}
                  onClick={() => handleSelectModeInternal(mode.id)}
                  className={`h-8 px-2.5 rounded-[3px] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                    isActive
                      ? "bg-[#991B1B] text-[#FAF8F6]"
                      : "text-[#B3A6A2] hover:text-[#F5F0EE] hover:bg-[#1E1919]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  <span>{mode.label}</span>
                </button>
              );
            })}
          </div>

          <div className="px-2.5 py-1 rounded-[3px] bg-[#141111]/95 border border-[#332B2B] text-[11px] text-[#B3A6A2] shadow-sm">
            {isRelocatingSelectedNode && selectedNode ? (
              <span>
                Pindah:{" "}
                <strong className="font-semibold text-[#FCA5A5]">
                  {selectedNode.name}
                </strong>{" "}
                — klik lokasi baru di peta (atau geser titik)
              </span>
            ) : activeMode === "connect-edge" && connectSourceNode ? (
              <span>
                Asal:{" "}
                <strong className="font-semibold text-[#FCA5A5]">
                  {connectSourceNode.name}
                </strong>{" "}
                — klik titik tujuan
              </span>
            ) : (
              <span>{currentModeObj.hint}</span>
            )}
          </div>
        </div>

        {/* Top-Right Display Controls */}
        <div className="absolute top-3.5 right-3.5 z-[1000] flex items-center gap-1.5">
          {onToggleFollowRoads && (
            <button
              type="button"
              onClick={onToggleFollowRoads}
              aria-pressed={followRoads}
              title={
                followRoads
                  ? "Menampilkan jalur mengikuti ruas jalan raya"
                  : "Menampilkan garis lurus graph"
              }
              className={`h-8 px-2.5 rounded-[4px] border text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors duration-150 cursor-pointer ${
                followRoads
                  ? "bg-[#282222] border-[#6B5E5B] text-[#F5F0EE]"
                  : "bg-[#141111] border-[#332B2B] text-[#B3A6A2] hover:bg-[#1E1919] hover:text-[#F5F0EE]"
              }`}
            >
              <Route className="w-3.5 h-3.5" strokeWidth={1.75} />
              Ikuti Jalan
            </button>
          )}
          {onToggleDetours && (
            <button
              type="button"
              onClick={onToggleDetours}
              aria-pressed={includeDetours}
              title={
                includeDetours
                  ? "Menampilkan percabangan jalur memutar antar simpul terhubung"
                  : "Aktifkan untuk mencari percabangan jalur memutar"
              }
              className={`h-8 px-2.5 rounded-[4px] border text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors duration-150 cursor-pointer ${
                includeDetours
                  ? "bg-[#282222] border-[#6B5E5B] text-[#F5F0EE]"
                  : "bg-[#141111] border-[#332B2B] text-[#B3A6A2] hover:bg-[#1E1919] hover:text-[#F5F0EE]"
              }`}
            >
              <GitFork className="w-3.5 h-3.5" strokeWidth={1.75} />
              Jalur Memutar
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowExplorationTrace((prev) => !prev)}
            aria-pressed={showExplorationTrace}
            title="Tampilkan seluruh jejak eksplorasi UCS (kandidat & jalur ditolak)"
            className={`h-8 px-2.5 rounded-[4px] border text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors duration-150 cursor-pointer ${
              showExplorationTrace
                ? "bg-[#282222] border-[#6B5E5B] text-[#F5F0EE]"
                : "bg-[#141111] border-[#332B2B] text-[#B3A6A2] hover:bg-[#1E1919] hover:text-[#F5F0EE]"
            }`}
          >
            <Layers className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span className="hidden xl:inline">Jejak Eksplorasi</span>
            <span className="xl:hidden">Jejak</span>
          </button>
          <button
            type="button"
            onClick={onToggleEdgeLabels}
            aria-pressed={showEdgeLabels}
            className={`h-8 px-2.5 rounded-[4px] border text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors duration-150 cursor-pointer ${
              showEdgeLabels
                ? "bg-[#282222] border-[#6B5E5B] text-[#F5F0EE]"
                : "bg-[#141111] border-[#332B2B] text-[#B3A6A2] hover:bg-[#1E1919] hover:text-[#F5F0EE]"
            }`}
          >
            {showEdgeLabels ? (
              <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
            ) : (
              <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} />
            )}
            Label Bobot
          </button>
        </div>

        {/* Road Network Loading / Retry Banner */}
        {(roadLoadState?.isLoading || roadLoadState?.error) && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-x-0 top-16 z-[1050] flex justify-center px-4 pointer-events-none"
          >
            {roadLoadState.isLoading ? (
              <div className="pointer-events-auto px-4 py-2.5 rounded-[4px] bg-[#141111]/95 border border-[#7F1D1D] shadow-xl flex items-center gap-3 max-w-md">
                <Loader2
                  className="w-4 h-4 text-[#FCA5A5] animate-spin shrink-0"
                  strokeWidth={2.25}
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#F5F0EE]">
                    Sedang Memuat Jaringan Jalan Raya Nyata...
                  </div>
                  <div className="text-[11px] text-[#B3A6A2] truncate mt-0.5">
                    {roadLoadState.message ||
                      "Mengambil data persimpangan jalan OpenStreetMap untuk pencarian UCS"}
                  </div>
                </div>
              </div>
            ) : (
              <div className="pointer-events-auto px-4 py-2.5 rounded-[4px] bg-[#2D1415]/96 border border-[#DC2626] shadow-xl flex items-center gap-3 max-w-lg">
                <AlertTriangle
                  className="w-4 h-4 text-[#FCA5A5] shrink-0"
                  strokeWidth={2}
                />
                <div className="text-xs text-[#FECACA] leading-snug flex-1 min-w-0">
                  {roadLoadState.error}
                </div>
                {onRetryLoadRoadGraph && (
                  <button
                    type="button"
                    onClick={onRetryLoadRoadGraph}
                    className="h-7 px-2.5 rounded-[3px] bg-[#991B1B] hover:bg-[#DC2626] text-[#FAF8F6] text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" strokeWidth={2} />
                    Muat Ulang Jalan
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Compact Map Color Legend (Bottom-Left) */}
        {ucsResult?.success && (
          <div
            aria-label="Legenda Warna Jalur UCS"
            className="absolute bottom-3 left-3.5 z-[990] px-2.5 py-1.5 rounded-[4px] bg-[#141111]/92 border border-[#332B2B] text-[10px] text-[#F5F0EE] flex flex-wrap items-center gap-x-3 gap-y-1 shadow-md pointer-events-none"
          >
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-1 rounded-full bg-[#F97316]" />
              Optimal UCS
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-0.5 bg-[#06B6D4]" />
              Closed List (Diekspansi)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-0.5 border-t-2 border-dashed border-[#38BDF8]" />
              Open List (Antrean)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-0.5 border-t-2 border-dashed border-[#FACC15]" />
              Step Aktif
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-0.5 border-t-2 border-dashed border-[#EF4444]/70" />
              Ditolak / Suboptimal
            </span>
          </div>
        )}

        {/* Expandable Step Detail Popover (anchored above bottom departure board) */}
        {ucsResult?.success && activeFrame && showStepDetails && (
          <div
            ari
            a-label="Detail Langkah Priority Queue"
            className="absolute bottom-3 left-3.5 z-[1000] w-[380px] bg-[#141111] border border-[#332B2B] rounded-[4px] shadow-xl overflow-hidden"
          >
            <div className="px-3 py-2 bg-[#1E1919] border-b border-[#332B2B] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`px-1.5 py-0.5 rounded-[2px] text-[10px] font-bold shrink-0 ${
                    activeFrame.isGoal
                      ? "bg-[#DC2626] text-[#FAF8F6]"
                      : "bg-[#282222] text-[#F5F0EE]"
                  }`}
                >
                  {activeFrame.isGoal ? "Goal" : "Pop"}
                </span>
                <span className="text-xs font-bold text-[#F5F0EE] truncate">
                  {activeFrame.nodeName}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono text-[11px] font-bold text-[#F87171] tabular-nums">
                  C {activeFrame.cumulativeCost.toFixed(4)}
                </span>
                <button
                  type="button"
                  onClick={() => setShowStepDetails(false)}
                  aria-label="Tutup detail langkah"
                  className="p-0.5 rounded text-[#B3A6A2] hover:text-[#F5F0EE] hover:bg-[#332B2B] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>
            </div>

            <div className="max-h-[240px] overflow-y-auto divide-y divide-[#332B2B] text-xs">
              {/* Popped State */}
              <div className="px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#B3A6A2]">
                  {activeFrame.isGoal
                    ? "Titik Goal tercapai dengan biaya kumulatif minimum."
                    : "Node berbiaya terkecil yang diambil dari Min-Heap."}
                </span>
              </div>

              {/* Neighbor Evaluation */}
              {!activeFrame.isGoal && (
                <div className="px-3 py-2">
                  <div className="text-[11px] font-bold text-[#F5F0EE] mb-1.5">
                    Evaluasi Tetangga ({activeFrame.evaluatedNeighbors.length})
                  </div>
                  <div className="space-y-1">
                    {activeFrame.evaluatedNeighbors.map((nb) => {
                      const badge =
                        nb.action === "push"
                          ? {
                              text: nb.statusText ?? "diterima (lebih murah)",
                              cls: "bg-[#083344] text-[#67E8F9]",
                            }
                          : {
                              text:
                                nb.statusText ??
                                "ditolak (lebih jauh/suboptimal)",
                              cls: "bg-[#2D1415] text-[#FCA5A5]",
                            };
                      return (
                        <div
                          key={`${nb.edgeId}-${nb.toNodeId}`}
                          className="flex items-center justify-between gap-2 text-[11px]"
                        >
                          <span className="text-[#F5F0EE] truncate">
                            → {nb.toNodeName}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px] tabular-nums">
                            <span className="text-[#B3A6A2]">
                              g:{nb.gNew?.toFixed(2) ?? nb.nextCost.toFixed(2)}
                              {nb.gOld != null ? `/${nb.gOld.toFixed(2)}` : ""}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded-[2px] font-sans font-semibold ${badge.cls}`}
                            >
                              {badge.text}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Top Priority Queue Preview */}
              {activeFrame.topOpenQueue.length > 0 && !activeFrame.isGoal && (
                <div className="px-3 py-2 bg-[#1E1919]/70">
                  <div className="text-[11px] font-bold text-[#F5F0EE] mb-1.5">
                    Puncak Min-Heap Berikutnya
                  </div>
                  <div className="space-y-1 font-mono text-[10px] tabular-nums">
                    {activeFrame.topOpenQueue.map((item, idx) => (
                      <div
                        key={`${item.nodeId}-${item.bitmaskBinary}-${idx}`}
                        className={`flex items-center justify-between gap-2 px-2 py-1 rounded-[2px] ${
                          idx === 0
                            ? "bg-[#2D1415]/70 border border-[#7F1D1D] text-[#F5F0EE] font-semibold"
                            : "text-[#B3A6A2]"
                        }`}
                      >
                        <span className="font-sans truncate">
                          #{idx + 1} {item.nodeName}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={
                              idx === 0 ? "text-[#FCA5A5]" : "text-[#F5F0EE]"
                            }
                          >
                            {item.cost.toFixed(3)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Floating Inline Form: Tambah Titik */}
        {activePendingNodeCoord && (
          <form
            onSubmit={handleSubmitNewNode}
            className="absolute top-14 right-3.5 z-[1000] w-72 bg-[#141111] border border-[#332B2B] rounded-[4px] shadow-xl overflow-hidden"
          >
            <div className="px-3.5 py-2.5 bg-[#1E1919] border-b border-[#332B2B] flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#F5F0EE]">
                Tambah Titik Lokasi
              </h3>
              <button
                type="button"
                onClick={() => setPendingNodeCoord(null)}
                aria-label="Batal tambah titik"
                className="p-0.5 rounded text-[#B3A6A2] hover:text-[#F5F0EE] hover:bg-[#332B2B] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>
            <div className="p-3.5 space-y-3">
              <div className="font-mono text-[11px] text-[#B3A6A2] tabular-nums">
                {activePendingNodeCoord.lat.toFixed(4)},{" "}
                {activePendingNodeCoord.lng.toFixed(4)}
              </div>
              <div>
                <label
                  htmlFor="input-node-name"
                  className="block text-[11px] font-semibold text-[#F5F0EE] mb-1"
                >
                  Nama Lokasi
                </label>
                <input
                  id="input-node-name"
                  type="text"
                  required
                  autoFocus
                  value={newNodeName}
                  onChange={(e) => setNewNodeName(e.target.value)}
                  placeholder="Contoh: Pasar Rau Serang"
                  className="w-full h-8 px-2.5 rounded-[3px] border border-[#332B2B] text-xs text-[#F5F0EE] bg-[#1E1919] placeholder:text-[#8C7E7A]"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingNodeCoord(null)}
                  className="h-8 px-3 rounded-[3px] border border-[#332B2B] bg-[#1E1919] hover:bg-[#282222] text-xs font-medium text-[#B3A6A2] hover:text-[#F5F0EE] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="h-8 px-3 rounded-[3px] bg-[#991B1B] hover:bg-[#7F1D1D] text-[#FAF8F6] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" strokeWidth={2} />
                  Simpan
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Floating Inline Inspector: Edit Bobot Edge */}
        {selectedEdge && !activePendingNodeCoord && (
          <EdgeEditorPanel
            key={selectedEdge.id}
            edge={selectedEdge}
            fromNode={nodeMap.get(selectedEdge.from)}
            toNode={nodeMap.get(selectedEdge.to)}
            followRoads={followRoads}
            onRecalculate={
              onRecalculateEdge
                ? () => onRecalculateEdge(selectedEdge.id)
                : null
            }
            onFindDetours={
              onFindDetoursForEdge && !selectedEdge.isDetour && followRoads
                ? () => onFindDetoursForEdge(selectedEdge.id)
                : null
            }
            onSave={(updates, shouldClose = true) => {
              onUpdateEdge(selectedEdge.id, updates);
              if (shouldClose) {
                onSelectEdge(null);
              }
            }}
            onDelete={() => onDeleteEdge(selectedEdge.id)}
            onClose={() => onSelectEdge(null)}
          />
        )}

        {/* Floating Inline Inspector: Edit / Pindah / Hapus Node */}
        {selectedNode && !selectedEdge && !activePendingNodeCoord && (
          <NodeEditorPanel
            key={selectedNode.id}
            node={selectedNode}
            isStartNode={selectedNode.id === startNodeId}
            isEndNode={selectedNode.id === endNodeId}
            isRelocating={isRelocatingSelectedNode}
            onToggleRelocate={() => {
              if (activeMode === "pick-start") {
      setPendingNodeCoord(null);
      setSelectedNodeId(null);
      setIsPickingNodeCoord(false);
      onSelectEdge(null);
      onPickEndpointOnMap?.("start", latlng);
      return;
    }

    if (activeMode === "pick-end") {
      setPendingNodeCoord(null);
      setSelectedNodeId(null);
      setIsPickingNodeCoord(false);
      onSelectEdge(null);
      onPickEndpointOnMap?.("end", latlng);
      return;
    }

    if (activeMode === "move-node") {
                handleSelectModeInternal("add-node");
              } else {
                setIsPickingNodeCoord((prev) => !prev);
              }
            }}
            onSetAsStart={() => onStartNodeChange?.(selectedNode.id)}
            onSetAsEnd={() => onEndNodeChange?.(selectedNode.id)}
            onSave={(updates) => {
              onUpdateNode(selectedNode.id, updates);
              setIsPickingNodeCoord(false);
              setSelectedNodeId(null);
            }}
            onDelete={() => {
              onDeleteNode(selectedNode.id);
              setIsPickingNodeCoord(false);
              setSelectedNodeId(null);
            }}
            onClose={() => {
              setIsPickingNodeCoord(false);
              setSelectedNodeId(null);
            }}
          />
        )}
      </div>

      {/* Bottom Dark Station Departure Board Strip (Legend / Live Playback) */}
      <div
        aria-label="Papan Status dan Kontrol Langkah UCS"
        className="h-11 shrink-0 bg-[#0E0C0C] text-[#F5F0EE] border-t border-[#2E2726] px-3.5 flex items-center justify-between gap-3 select-none z-[1001]"
      >
        {ucsResult?.success && activeFrame ? (
          <>
            {/* Transport Controls */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onStepPrev}
                disabled={frameIndex <= 0}
                title="Langkah sebelumnya (←)"
                className="w-7 h-7 rounded-[3px] bg-[#262020] hover:bg-[#3A3232] disabled:opacity-35 disabled:pointer-events-none text-[#FAF8F6] flex items-center justify-center cursor-pointer"
              >
                <StepBack className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={onTogglePlayPause}
                title={
                  isAnimating
                    ? "Jeda simulasi (Spasi)"
                    : "Putar simulasi (Spasi)"
                }
                className="w-7 h-7 rounded-[3px] bg-[#DC2626] hover:bg-[#B91C1C] text-[#FAF8F6] flex items-center justify-center cursor-pointer"
              >
                {isAnimating ? (
                  <Pause className="w-3.5 h-3.5" strokeWidth={2} />
                ) : (
                  <Play
                    className="w-3.5 h-3.5 fill-current"
                    strokeWidth={1.75}
                  />
                )}
              </button>
              <button
                type="button"
                onClick={onStepNext}
                disabled={frameIndex >= totalFrames - 1}
                title="Langkah berikutnya (→)"
                className="w-7 h-7 rounded-[3px] bg-[#262020] hover:bg-[#3A3232] disabled:opacity-35 disabled:pointer-events-none text-[#FAF8F6] flex items-center justify-center cursor-pointer"
              >
                <StepForward className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={onReplayAnimation}
                title="Ulangi dari iterasi #1"
                className="w-7 h-7 rounded-[3px] bg-[#262020] hover:bg-[#3A3232] text-[#FAF8F6] flex items-center justify-center cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
              {isExploringPlayback && (
                <button
                  type="button"
                  onClick={onSkipAnimation}
                  title="Lompat ke rute final"
                  className="w-7 h-7 rounded-[3px] bg-[#262020] hover:bg-[#3A3232] text-[#FAF8F6] flex items-center justify-center cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              )}
            </div>

            {/* Live Iteration Telemetry & Scrubber */}
            <div className="flex-1 min-w-0 flex items-center gap-3">
              <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums shrink-0">
                <span
                  className={`px-1.5 py-0.5 rounded-[2px] font-sans text-[10px] font-bold ${
                    activeFrame.isGoal
                      ? "bg-[#DC2626] text-[#FAF8F6]"
                      : "bg-[#3A3232] text-[#FAF8F6]"
                  }`}
                >
                  {activeFrame.isGoal ? "Goal" : "Pop"}
                </span>
                <span className="font-semibold text-[#FAF8F6]">
                  #{activeFrame.iteration}/{ucsResult.metrics.expandedNodes}
                </span>
                <span className="hidden lg:inline text-[#CFC3BE] font-sans truncate max-w-[140px]">
                  {activeFrame.nodeName}
                </span>
              </div>

              {totalFrames > 1 && (
                <input
                  type="range"
                  min={0}
                  max={totalFrames - 1}
                  value={frameIndex}
                  onChange={(e) => onScrubFrame(parseInt(e.target.value, 10))}
                  aria-label="Geser posisi iterasi algoritma UCS"
                  className="board-scrubber flex-1 min-w-[72px]"
                />
              )}

              <span className="hidden xl:inline font-mono text-[11px] text-[#CFC3BE] tabular-nums shrink-0">
                Open {activeFrame.openCount} · Closed {activeFrame.closedCount}
              </span>
            </div>

            {/* Speed & Detail Toggle */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="flex items-center rounded-[3px] border border-[#3A3232] overflow-hidden font-mono text-[10px]">
                {[
                  { id: "slow", label: "0.5×" },
                  { id: "normal", label: "1×" },
                  { id: "fast", label: "2×" },
                ].map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => onChangePlaybackSpeed(sp.id)}
                    className={`px-1.5 py-1 cursor-pointer transition-colors ${
                      playbackSpeed === sp.id
                        ? "bg-[#991B1B] text-[#FAF8F6] font-semibold"
                        : "bg-[#262020] text-[#CFC3BE] hover:text-[#FAF8F6]"
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowStepDetails((prev) => !prev)}
                aria-expanded={showStepDetails}
                className={`h-7 px-2 rounded-[3px] border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  showStepDetails
                    ? "bg-[#FAF8F6] border-[#FAF8F6] text-[#181414]"
                    : "bg-[#262020] border-[#3A3232] text-[#FAF8F6] hover:bg-[#3A3232]"
                }`}
              >
                Detail
                {showStepDetails ? (
                  <ChevronDown className="w-3 h-3" strokeWidth={1.75} />
                ) : (
                  <ChevronUp className="w-3 h-3" strokeWidth={1.75} />
                )}
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Legend */}
            <div
              aria-label="Legenda Peta"
              className="flex items-center gap-4 text-[11px] text-[#FAF8F6] shrink-0"
            >
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#0E0C0C] border border-[#FAF8F6]" />
                Start (S)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#991B1B] border border-[#EF4444]" />
                Goal (E)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 border-t-[3px] border-[#DC2626]" />
                Jalur Primer
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 border-t-[2.5px] border-dashed border-[#6096C8]" />
                Jalur Sekunder
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 border-t-[2.5px] border-dashed border-[#EC4899]" />
                Jalur Buntu
              </span>
            </div>

            {/* Live Status Notice */}
            {statusNotice && (
              <p
                role="status"
                className="text-[11px] text-[#CFC3BE] truncate text-right min-w-0"
              >
                {statusNotice}
              </p>
            )}
          </>
        )}
      </div>
    </main>
  );
}

function EdgeEditorPanel({
  edge,
  fromNode,
  toNode,
  followRoads = true,
  onRecalculate,
  onFindDetours,
  onSave,
  onDelete,
  onClose,
}) {
  const [distanceInput, setDistanceInput] = useState(String(edge.distanceKm));
  const [durationInput, setDurationInput] = useState(String(edge.durationMin));
  const [isDirty, setIsDirty] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [isFindingDetours, setIsFindingDetours] = useState(false);

  useEffect(() => {
    if (!isDirty) {
      setDistanceInput(String(edge.distanceKm));
      setDurationInput(String(edge.durationMin));
    }
  }, [edge.distanceKm, edge.durationMin, isDirty]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const parsedDist = parseFloat(String(distanceInput).replace(",", "."));
    const parsedDur = parseFloat(String(durationInput).replace(",", "."));
    const dist = Math.max(
      0.1,
      Number.isFinite(parsedDist) ? Number(parsedDist.toFixed(2)) : 0.1,
    );
    const dur = Math.max(
      0.5,
      Number.isFinite(parsedDur) ? Number(parsedDur.toFixed(1)) : 1,
    );
    onSave({ distanceKm: dist, durationMin: dur, isManual: true }, true);
  };

  const handleRecalculate = async () => {
    if (!fromNode || !toNode) return;
    if (onRecalculate) {
      setIsRecalculating(true);
      try {
        const updates = await onRecalculate();
        if (updates) {
          setDistanceInput(String(updates.distanceKm));
          setDurationInput(String(updates.durationMin));
          setIsDirty(false);
        }
      } finally {
        setIsRecalculating(false);
      }
      return;
    }
    const distanceKm = estimateRoadDistanceKm(
      fromNode.lat,
      fromNode.lng,
      toNode.lat,
      toNode.lng,
    );
    const durationMin = estimateDurationMin(distanceKm);
    setDistanceInput(String(distanceKm));
    setDurationInput(String(durationMin));
    setIsDirty(false);
    onSave({ distanceKm, durationMin, isManual: false }, false);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="absolute top-14 right-3.5 z-[1000] w-72 bg-[#141111] border border-[#332B2B] rounded-[4px] shadow-xl overflow-hidden"
    >
      <div className="px-3.5 py-2.5 bg-[#1E1919] border-b border-[#332B2B] flex items-center justify-between">
        <h3 className="text-xs font-bold text-[#F5F0EE]">Edit Bobot Edge</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup editor edge"
          className="p-0.5 rounded text-[#B3A6A2] hover:text-[#F5F0EE] hover:bg-[#332B2B] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" strokeWidth={1.75} />
        </button>
      </div>
      <div className="p-3.5 space-y-3">
        <div className="px-2.5 py-1.5 rounded-[3px] bg-[#1E1919] border border-[#332B2B] text-xs text-[#F5F0EE] font-medium leading-snug">
          <div>
            {fromNode?.name ?? edge.from}
            <span className="mx-1.5 text-[#8C7E7A]">↔</span>
            {toNode?.name ?? edge.to}
          </div>
          {edge.branchLabel && (
            <div className="mt-1 text-[10px] font-mono text-[#F59E0B]">
              {edge.branchLabel}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor="input-edge-dist"
              className="block text-[11px] font-semibold text-[#F5F0EE] mb-1"
            >
              Jarak (km)
            </label>
            <input
              id="input-edge-dist"
              type="number"
              step="any"
              min="0.1"
              required
              value={distanceInput}
              onChange={(e) => {
                setIsDirty(true);
                setDistanceInput(e.target.value);
              }}
              className="w-full h-8 px-2.5 rounded-[3px] border border-[#332B2B] font-mono text-xs text-[#F5F0EE] tabular-nums bg-[#1E1919]"
            />
          </div>
          <div>
            <label
              htmlFor="input-edge-dur"
              className="block text-[11px] font-semibold text-[#F5F0EE] mb-1"
            >
              Waktu (menit)
            </label>
            <input
              id="input-edge-dur"
              type="number"
              step="any"
              min="0.5"
              required
              value={durationInput}
              onChange={(e) => {
                setIsDirty(true);
                setDurationInput(e.target.value);
              }}
              className="w-full h-8 px-2.5 rounded-[3px] border border-[#332B2B] font-mono text-xs text-[#F5F0EE] tabular-nums bg-[#1E1919]"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleRecalculate}
          disabled={isRecalculating}
          className="w-full h-7 px-2.5 rounded-[3px] border border-[#332B2B] bg-[#1E1919] hover:bg-[#282222] disabled:opacity-50 text-[11px] font-medium text-[#F5F0EE] inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <RotateCcw
            className={`w-3 h-3 ${isRecalculating ? "animate-spin" : ""}`}
            strokeWidth={1.75}
          />
          {isRecalculating
            ? "Menghitung ulang..."
            : followRoads
              ? "Hitung Ulang Rute Jalan"
              : "Hitung Ulang Estimasi Jalan (35 km/jam)"}
        </button>

        {onFindDetours && (
          <button
            type="button"
            disabled={isFindingDetours}
            onClick={async () => {
              setIsFindingDetours(true);
              try {
                await onFindDetours();
              } finally {
                setIsFindingDetours(false);
              }
            }}
            className="w-full h-8 px-2.5 rounded-[3px] border border-[#332B2B] bg-[#1E1919] hover:bg-[#282222] disabled:opacity-60 text-[11px] font-medium text-[#F59E0B] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <GitFork
              className={`w-3.5 h-3.5 ${isFindingDetours ? "animate-pulse" : ""}`}
              strokeWidth={1.75}
            />
            {isFindingDetours
              ? "Mencari jalur memutar..."
              : "Cari Jalur Memutar (Percabangan)"}
          </button>
        )}

        <div className="flex items-center justify-between pt-1.5 border-t border-[#332B2B]">
          <button
            type="button"
            onClick={onDelete}
            className="h-8 px-2.5 rounded-[3px] text-xs font-medium text-[#FCA5A5] hover:bg-[#2D1415] inline-flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
            Hapus
          </button>
          <button
            type="submit"
            className="h-8 px-3 rounded-[3px] bg-[#991B1B] hover:bg-[#7F1D1D] text-[#FAF8F6] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" strokeWidth={2} />
            Simpan
          </button>
        </div>
      </div>
    </form>
  );
}

function formatCoordInput(val) {
  if (!Number.isFinite(val)) return "";
  const rounded5 = Number(val.toFixed(5));
  const rounded4 = Number(val.toFixed(4));
  return rounded5 === rounded4 ? val.toFixed(4) : val.toFixed(5);
}

function NodeEditorPanel({
  node,
  isStartNode,
  isEndNode,
  isRelocating = false,
  onToggleRelocate,
  onSetAsStart,
  onSetAsEnd,
  onSave,
  onDelete,
  onClose,
}) {
  const coordSyncKey = `${node.lat},${node.lng}`;
  const [nameInput, setNameInput] = useState(node.name);
  const [coordDraft, setCoordDraft] = useState(null);
  const [coordError, setCoordError] = useState("");

  const latInput =
    coordDraft?.syncKey === coordSyncKey
      ? coordDraft.lat
      : formatCoordInput(node.lat);
  const lngInput =
    coordDraft?.syncKey === coordSyncKey
      ? coordDraft.lng
      : formatCoordInput(node.lng);

  const handleCoordPaste = (e) => {
    const rawText = e.clipboardData?.getData("text") ?? "";
    const cleaned = rawText.trim().replace(/^[([\s]+|[)\]\s]+$/g, "");
    const parts = cleaned.split(/[\s,;]+/).filter(Boolean);
    if (parts.length >= 2) {
      const maybeLat = Number(parts[0]);
      const maybeLng = Number(parts[1]);
      if (
        Number.isFinite(maybeLat) &&
        Number.isFinite(maybeLng) &&
        maybeLat >= -90 &&
        maybeLat <= 90 &&
        maybeLng >= -180 &&
        maybeLng <= 180
      ) {
        e.preventDefault();
        setCoordDraft({
          syncKey: coordSyncKey,
          lat: parts[0],
          lng: parts[1],
        });
        setCoordError("");
      }
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmedName = nameInput.trim() || node.name;
    const parsedLat = Number(String(latInput).trim().replace(",", "."));
    const parsedLng = Number(String(lngInput).trim().replace(",", "."));

    if (
      !Number.isFinite(parsedLat) ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      !Number.isFinite(parsedLng) ||
      parsedLng < -180 ||
      parsedLng > 180
    ) {
      setCoordError(
        "Masukkan koordinat valid: Lat (-90 s.d. 90) dan Lng (-180 s.d. 180).",
      );
      return;
    }

    setCoordError("");
    onSave({
      name: trimmedName,
      lat: Number(parsedLat.toFixed(5)),
      lng: Number(parsedLng.toFixed(5)),
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="absolute top-14 right-3.5 z-[1000] w-72 bg-[#141111] border border-[#332B2B] rounded-[4px] shadow-xl overflow-hidden"
    >
      <div className="px-3.5 py-2.5 bg-[#1E1919] border-b border-[#332B2B] flex items-center justify-between">
        <h3 className="text-xs font-bold text-[#F5F0EE]">Detail Titik</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup detail node"
          className="p-0.5 rounded text-[#B3A6A2] hover:text-[#F5F0EE] hover:bg-[#332B2B] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" strokeWidth={1.75} />
        </button>
      </div>
      <div className="p-3.5 space-y-3">
        {/* Koordinat Langsung & Pindah via Klik Peta */}
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="edit-node-lat"
                className="block text-[11px] font-semibold text-[#F5F0EE] mb-1"
              >
                Latitude
              </label>
              <input
                id="edit-node-lat"
                type="text"
                inputMode="decimal"
                spellCheck={false}
                required
                value={latInput}
                onPaste={handleCoordPaste}
                onChange={(e) => {
                  setCoordDraft({
                    syncKey: coordSyncKey,
                    lat: e.target.value,
                    lng: lngInput,
                  });
                  if (coordError) setCoordError("");
                }}
                placeholder="-6.1115"
                className="w-full h-8 px-2 rounded-[3px] border border-[#332B2B] font-mono text-xs text-[#F5F0EE] tabular-nums bg-[#1E1919] placeholder:text-[#9E908C]"
              />
            </div>
            <div>
              <label
                htmlFor="edit-node-lng"
                className="block text-[11px] font-semibold text-[#F5F0EE] mb-1"
              >
                Longitude
              </label>
              <input
                id="edit-node-lng"
                type="text"
                inputMode="decimal"
                spellCheck={false}
                required
                value={lngInput}
                onPaste={handleCoordPaste}
                onChange={(e) => {
                  setCoordDraft({
                    syncKey: coordSyncKey,
                    lat: latInput,
                    lng: e.target.value,
                  });
                  if (coordError) setCoordError("");
                }}
                placeholder="106.1790"
                className="w-full h-8 px-2 rounded-[3px] border border-[#332B2B] font-mono text-xs text-[#F5F0EE] tabular-nums bg-[#1E1919] placeholder:text-[#9E908C]"
              />
            </div>
          </div>

          {coordError && (
            <p className="text-[11px] text-[#FCA5A5] leading-snug">
              {coordError}
            </p>
          )}

          <button
            type="button"
            onClick={onToggleRelocate}
            aria-pressed={isRelocating}
            className={`w-full h-8 px-2.5 rounded-[3px] border text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              isRelocating
                ? "bg-[#2D1415] border-[#DC2626] text-[#FCA5A5]"
                : "bg-[#1E1919] border-[#332B2B] text-[#F5F0EE] hover:bg-[#282222]"
            }`}
          >
            <Crosshair className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span>
              {isRelocating
                ? "Klik Posisi Baru di Peta..."
                : "Klik Peta untuk Pindah Lokasi"}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={isEndNode}
            onClick={onSetAsStart}
            title={
              isEndNode
                ? "Titik ini sedang menjadi Goal State — tidak dapat dipilih sebagai Start"
                : "Jadikan titik ini sebagai Start State"
            }
            className={`h-7 px-2 rounded-[3px] border text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
              isStartNode
                ? "bg-[#991B1B] border-[#991B1B] text-[#FAF8F6] cursor-pointer"
                : "bg-[#1E1919] border-[#332B2B] text-[#B3A6A2] hover:text-[#F5F0EE] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:text-[#B3A6A2]"
            }`}
          >
            <Flag className="w-3 h-3" strokeWidth={1.75} />
            {isStartNode ? "Titik Start" : "Set Start"}
          </button>
          <button
            type="button"
            disabled={isStartNode}
            onClick={onSetAsEnd}
            title={
              isStartNode
                ? "Titik ini sedang menjadi Start State — tidak dapat dipilih sebagai Goal"
                : "Jadikan titik ini sebagai Goal State"
            }
            className={`h-7 px-2 rounded-[3px] border text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
              isEndNode
                ? "bg-[#991B1B] border-[#991B1B] text-[#FAF8F6] cursor-pointer"
                : "bg-[#1E1919] border-[#332B2B] text-[#B3A6A2] hover:text-[#F5F0EE] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:text-[#B3A6A2]"
            }`}
          >
            <MapPin className="w-3 h-3" strokeWidth={1.75} />
            {isEndNode ? "Titik Goal" : "Set Goal"}
          </button>
        </div>
        <div>
          <label
            htmlFor="edit-node-name"
            className="block text-[11px] font-semibold text-[#F5F0EE] mb-1"
          >
            Nama Titik
          </label>
          <input
            id="edit-node-name"
            type="text"
            required
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            className="w-full h-8 px-2.5 rounded-[3px] border border-[#332B2B] text-xs text-[#F5F0EE] bg-[#1E1919]"
          />
        </div>
        <div className="flex items-center justify-between pt-1.5 border-t border-[#332B2B]">
          <button
            type="button"
            onClick={onDelete}
            className="h-8 px-2.5 rounded-[3px] text-xs font-medium text-[#FCA5A5] hover:bg-[#2D1415] inline-flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
            Hapus
          </button>
          <button
            type="submit"
            className="h-8 px-3 rounded-[3px] bg-[#991B1B] hover:bg-[#7F1D1D] text-[#FAF8F6] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" strokeWidth={2} />
            Perbarui
          </button>
        </div>
      </div>
    </form>
  );
}
