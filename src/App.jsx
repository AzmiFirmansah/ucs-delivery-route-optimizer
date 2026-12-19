import { useEffect, useRef, useState } from "react";
import CommandHeader from "./components/CommandHeader";
import MapCanvas from "./components/MapCanvas";
import RightInspector from "./components/RightInspector";
import {
  createEdgeId,
  DEFAULT_MAP_CENTER,
  estimateDurationMin,
  estimateRoadDistanceKm,
  formatDistanceKm,
  formatDurationMin,
  getCriterionMode,
} from "./utils/geo";
import {
  fetchRoadAlternatives,
  fetchRoadSegment,
  getVehicleModeMeta,
} from "./utils/roadRouting";
import {
  buildRealRoadNetworkForUCS,
  prefetchRoadAreaAround,
} from "./utils/osmRoadGraph";
import { reverseGeocodeCoord } from "./utils/geocoding";
import { runShortestPathUCS } from "./algorithms/ucsAlgorithm";

const DEFAULT_WEIGHTS = { w1: 1.0, w2: 0.0 };

export default function App() {
  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  const [fitTrigger, setFitTrigger] = useState(0);

  const [activeMode, setActiveMode] = useState("pick-start");
  const [vehicleMode, setVehicleMode] = useState("driving");
  const [pendingRoadCount, setPendingRoadCount] = useState(0);
  const [showEdgeLabels, setShowEdgeLabels] = useState(true);
  const [followRoads, setFollowRoads] = useState(true);
  const [includeDetours, setIncludeDetours] = useState(true);
  const [selectedEdgeId, setSelectedEdgeId] = useState(null);

  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [activeTab, setActiveTab] = useState("summary");
  const [weights, setWeights] = useState(DEFAULT_WEIGHTS);
  const [startNodeId, setStartNodeId] = useState(null);
  const [endNodeId, setEndNodeId] = useState(null);

  const [ucsResult, setUcsResult] = useState(null);
  const [isRouteStale, setIsRouteStale] = useState(false);
  const [benchmarkHistory, setBenchmarkHistory] = useState([]);

  // Step-by-step playback state
  const [isAnimating, setIsAnimating] = useState(false);
  const [frameIndex, setFrameIndex] = useState(null);
  const [playbackSpeed, setPlaybackSpeed] = useState("normal");

  const [statusNotice, setStatusNotice] = useState(
    "Cari alamat Start & Goal (atau klik peta), lalu jalankan algoritma UCS.",
  );
  const [roadLoadState, setRoadLoadState] = useState({
    isLoading: false,
    message: "",
    error: "",
  });
  const edgeReqVersionRef = useRef(new Map());
  const addressBuildSeqRef = useRef(0);
  const addressAbortRef = useRef(null);

  // Prefetch jaringan jalan & gang di pusat peta saat aplikasi dibuka agar pencarian di area sekitar langsung instan
  useEffect(() => {
    prefetchRoadAreaAround(DEFAULT_MAP_CENTER[0], DEFAULT_MAP_CENTER[1], {
      radiusKm: 2.6,
      vehicleMode: "driving",
    });
  }, []);

  const bumpEdgeReqVersion = (edgeId) => {
    const nextVer = (edgeReqVersionRef.current.get(edgeId) ?? 0) + 1;
    edgeReqVersionRef.current.set(edgeId, nextVer);
    return nextVer;
  };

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
      playbackSpeed === "slow" ? 550 : playbackSpeed === "fast" ? 120 : 300;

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

  // Keyboard shortcuts during UCS playback:
  // Space (Play/Pause), ArrowRight (maju sampai Goal mentok), ArrowLeft (mundur sampai Start mentok)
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

  const handleSelectCriterionPreset = (mode) => {
    if (mode === "distance") {
      setWeights({ w1: 1.0, w2: 0.0 });
    } else if (mode === "time") {
      setWeights({ w1: 0.0, w2: 1.0 });
    } else {
      setWeights({ w1: 0.5, w2: 0.5 });
    }
    markRouteStale();
  };

  const handleResetWeights = () => {
    setWeights(DEFAULT_WEIGHTS);
    markRouteStale();
  };

  const criterionMode = getCriterionMode(weights);

  const handleStartNodeChange = (nextId) => {
    const resolvedId = nextId || null;
    if (resolvedId && resolvedId === endNodeId) {
      setStatusNotice(
        "Titik Start dan Goal tidak boleh sama. Pilih titik lain atau gunakan tombol Tukar.",
      );
      return;
    }
    setStartNodeId(resolvedId);
    if (ucsResult?.success && ucsResult.route.startNodeId !== resolvedId) {
      markRouteStale();
    } else if (ucsResult && !ucsResult.success) {
      setUcsResult(null);
    }
  };

  const handleEndNodeChange = (nextId) => {
    const resolvedId = nextId || null;
    if (resolvedId && resolvedId === startNodeId) {
      setStatusNotice(
        "Titik Goal dan Start tidak boleh sama. Pilih titik lain atau gunakan tombol Tukar.",
      );
      return;
    }
    setEndNodeId(resolvedId);
    if (ucsResult?.success && ucsResult.route.endNodeId !== resolvedId) {
      markRouteStale();
    } else if (ucsResult && !ucsResult.success) {
      setUcsResult(null);
    }
  };

  const handleSwapStartEnd = () => {
    if (!startNodeId && !endNodeId) return;
    setStartNodeId(endNodeId);
    setEndNodeId(startNodeId);
    markRouteStale();
  };

  const buildPureUcsRoadGraphBetweenEndpoints = async (
    sNode,
    eNode,
    modeToUse = vehicleMode,
    { shouldFit = true } = {},
  ) => {
    if (!sNode || !eNode) return;
    addressAbortRef.current?.abort();
    const abortController = new AbortController();
    addressAbortRef.current = abortController;

    const buildSeq = ++addressBuildSeqRef.current;
    const modeMeta = getVehicleModeMeta(modeToUse);
    const initialMsg = `Memuat jaringan jalan raya nyata (${modeMeta.label})...`;

    setPendingRoadCount((c) => c + 1);
    setRoadLoadState({
      isLoading: true,
      message: initialMsg,
      error: "",
    });
    setStatusNotice(
      `Memuat graph persimpangan jalan nyata (${modeMeta.label}) antara "${sNode.name}" & "${eNode.name}"...`,
    );

    try {
      const built = await buildRealRoadNetworkForUCS({
        startNode: sNode,
        endNode: eNode,
        vehicleMode: modeToUse,
        signal: abortController.signal,
        onProgress: (progressMsg) => {
          if (addressBuildSeqRef.current !== buildSeq) return;
          setRoadLoadState((prev) => ({
            ...prev,
            isLoading: true,
            message: progressMsg,
          }));
          setStatusNotice(progressMsg);
        },
      });

      if (addressBuildSeqRef.current !== buildSeq || built.aborted) return;

      if (!built.success) {
        setNodes([sNode, eNode]);
        setEdges([]);
        setStartNodeId(sNode.id);
        setEndNodeId(eNode.id);
        setRoadLoadState({
          isLoading: false,
          message: "",
          error:
            built.error ||
            "Gagal memuat data jalan nyata OpenStreetMap. Silakan klik Muat Ulang Jalan.",
        });
        setStatusNotice(
          built.error || "Gagal memuat data jalan nyata. Klik Muat Ulang Jalan.",
        );
        return;
      }

      setNodes((currNodes) => {
        // Pertahankan nama hasil reverse-geocoding terbaru jika sudah selesai sewaktu jalan dimuat
        const currStart = currNodes.find((n) => n.id === sNode.id);
        const currEnd = currNodes.find((n) => n.id === eNode.id);
        return built.nodes.map((n) => {
          if (n.id === sNode.id && currStart) {
            return {
              ...n,
              name: currStart.name,
              fullAddress: currStart.fullAddress,
            };
          }
          if (n.id === eNode.id && currEnd) {
            return {
              ...n,
              name: currEnd.name,
              fullAddress: currEnd.fullAddress,
            };
          }
          return n;
        });
      });
      setEdges(built.edges);
      setStartNodeId(sNode.id);
      setEndNodeId(eNode.id);
      setRoadLoadState({
        isLoading: false,
        message: "",
        error: "",
      });
      if (shouldFit) setFitTrigger((prev) => prev + 1);

      const junctionTotal = Math.max(0, built.nodes.length - 2);
      setStatusNotice(
        `Jaringan jalan nyata siap (${junctionTotal} persimpangan, ${built.edges.length} ruas jalan). Klik "Jalankan Algoritma UCS".`,
      );
    } finally {
      setPendingRoadCount((c) => Math.max(0, c - 1));
      if (addressBuildSeqRef.current === buildSeq) {
        setRoadLoadState((prev) =>
          prev.isLoading ? { ...prev, isLoading: false } : prev,
        );
      }
    }
  };

  const handleRetryLoadRoadGraph = () => {
    if (!startNodeId || !endNodeId) return;
    const sNode = nodes.find((n) => n.id === startNodeId);
    const eNode = nodes.find((n) => n.id === endNodeId);
    if (!sNode || !eNode) return;
    buildPureUcsRoadGraphBetweenEndpoints(sNode, eNode, vehicleMode, {
      shouldFit: false,
    });
  };

  const applyEndpointNodeAndRebuild = async (
    role,
    locationData,
    { shouldFit = true } = {},
  ) => {
    if (!locationData) return;
    const targetLat = Number(locationData.lat.toFixed(5));
    const targetLng = Number(locationData.lng.toFixed(5));
    const targetName =
      locationData.name?.trim() ||
      `${role === "start" ? "Titik Awal" : "Titik Tujuan"} (${targetLat.toFixed(4)}, ${targetLng.toFixed(4)})`;

    const otherId = role === "start" ? endNodeId : startNodeId;
    const rawOtherNode = otherId
      ? nodes.find((n) => n.id === otherId) ?? null
      : null;

    if (
      rawOtherNode &&
      Math.abs(rawOtherNode.lat - targetLat) < 1e-5 &&
      Math.abs(rawOtherNode.lng - targetLng) < 1e-5
    ) {
      setStatusNotice(
        "Alamat Start dan Goal berada di titik yang sama. Pilih lokasi yang berbeda.",
      );
      return;
    }

    const endpointId = role === "start" ? "addr-start" : "addr-end";
    const endpointNode = {
      id: endpointId,
      name: targetName,
      fullAddress: locationData.fullAddress ?? targetName,
      lat: targetLat,
      lng: targetLng,
      isAddressEndpoint: true,
    };

    const normalizedOtherNode = rawOtherNode
      ? {
          ...rawOtherNode,
          id: role === "start" ? "addr-end" : "addr-start",
          isAddressEndpoint: true,
        }
      : null;

    const nextStartNode =
      role === "start" ? endpointNode : normalizedOtherNode;
    const nextEndNode = role === "end" ? endpointNode : normalizedOtherNode;

    const prelimNodes = [nextStartNode, nextEndNode].filter(Boolean);
    setNodes(prelimNodes);
    setEdges([]);
    setStartNodeId(nextStartNode?.id ?? null);
    setEndNodeId(nextEndNode?.id ?? null);
    setSelectedEdgeId(null);
    clearUcsResult();
    if (shouldFit) setFitTrigger((prev) => prev + 1);

    if (!nextStartNode || !nextEndNode) {
      // Langsung prefetch jaringan jalan & gang di sekitar titik pertama sambil user memilih titik kedua
      prefetchRoadAreaAround(targetLat, targetLng, {
        radiusKm: 2.4,
        vehicleMode,
      });
      setStatusNotice(
        `${role === "start" ? "Alamat Start" : "Alamat Goal"} "${targetName}" dipilih. Pilih alamat ${role === "start" ? "Goal" : "Start"} untuk memuat jaringan jalan UCS.`,
      );
      return;
    }

    await buildPureUcsRoadGraphBetweenEndpoints(
      nextStartNode,
      nextEndNode,
      vehicleMode,
      { shouldFit },
    );
  };

  const handlePickEndpointOnMap = async (role, latlng) => {
    if (!latlng) return;
    const lat = Number(latlng.lat.toFixed(5));
    const lng = Number(latlng.lng.toFixed(5));
    const fallbackName = `${role === "start" ? "Titik Awal" : "Titik Tujuan"} (${lat.toFixed(4)}, ${lng.toFixed(4)})`;

    // Pasang langsung dengan koordinat sambil reverse-geocoding nama jalan
    await applyEndpointNodeAndRebuild(
      role,
      { name: fallbackName, fullAddress: fallbackName, lat, lng },
      { shouldFit: false },
    );

    const rev = await reverseGeocodeCoord(lat, lng);
    if (rev?.name) {
      const targetId = role === "start" ? "addr-start" : "addr-end";
      setNodes((curr) =>
        curr.map((n) =>
          n.id === targetId &&
          Math.abs(n.lat - lat) < 1e-4 &&
          Math.abs(n.lng - lng) < 1e-4
            ? { ...n, name: rev.name, fullAddress: rev.fullAddress }
            : n,
        ),
      );
    }
  };

  const syncEdgesWithVehicleMode = (
    targetNodes,
    targetEdges,
    nextMode,
    prefixMessage = null,
  ) => {
    const modeMeta = getVehicleModeMeta(nextMode);
    if (targetEdges.length === 0) {
      setStatusNotice(`Moda kendaraan diubah ke ${modeMeta.label}.`);
      return;
    }

    const nodeMap = new Map(targetNodes.map((n) => [n.id, n]));
    const reqVersions = new Map();
    for (const edge of targetEdges) {
      reqVersions.set(edge.id, bumpEdgeReqVersion(edge.id));
    }

    setPendingRoadCount((c) => c + 1);
    setStatusNotice(
      prefixMessage
        ? `${prefixMessage}. Menyesuaikan ${targetEdges.length} jalur untuk ${modeMeta.label}...`
        : `Menyesuaikan ${targetEdges.length} jalur untuk moda ${modeMeta.label}...`,
    );

    Promise.all(
      targetEdges.map(async (edge) => {
        const fromNode = nodeMap.get(edge.from);
        const toNode = nodeMap.get(edge.to);
        if (!fromNode || !toNode) return { edgeId: edge.id, road: null };
        const road = await fetchRoadSegment(fromNode, toNode, {
          vehicleMode: nextMode,
        });
        return { edgeId: edge.id, road };
      }),
    )
      .then((results) => {
        const roadByEdgeId = new Map();
        let snappedCount = 0;

        for (const { edgeId, road } of results) {
          const expectedVer = reqVersions.get(edgeId);
          if (
            expectedVer !== undefined &&
            edgeReqVersionRef.current.get(edgeId) === expectedVer
          ) {
            roadByEdgeId.set(edgeId, road);
            if (road) snappedCount += 1;
          }
        }

        if (roadByEdgeId.size === 0) return;

        setEdges((currEdges) =>
          currEdges.map((edge) => {
            if (!roadByEdgeId.has(edge.id)) return edge;
            const road = roadByEdgeId.get(edge.id);
            if (road) {
              return {
                ...edge,
                geometry: road.geometry,
                isRoadSnapped: true,
                routingError: null,
                isRoutingPending: false,
                ...(edge.isManual
                  ? {}
                  : {
                      distanceKm: road.distanceKm,
                      durationMin: road.durationMin,
                    }),
              };
            }
            return {
              ...edge,
              geometry: null,
              isRoadSnapped: false,
              isRoutingPending: false,
              routingError: "Gagal memuat rute jalan raya (OSRM/Valhalla).",
            };
          }),
        );

        setStatusNotice(
          snappedCount > 0
            ? `${snappedCount} jalur disesuaikan ke rute nyata ${modeMeta.label}.`
            : `Gagal memuat rute jalan raya untuk moda ${modeMeta.label}. Klik segmen untuk coba lagi.`,
        );
      })
      .finally(() => {
        setPendingRoadCount((c) => Math.max(0, c - 1));
      });
  };

  const buildDetourEdges = (baseEdge, routes) => {
    if (!Array.isArray(routes) || routes.length <= 1) return [];
    const basePairId = createEdgeId(baseEdge.from, baseEdge.to);
    return routes.slice(1).map((alt, idx) => ({
      id: `${basePairId}__alt-${idx + 1}`,
      from: baseEdge.from,
      to: baseEdge.to,
      distanceKm: alt.distanceKm,
      durationMin: alt.durationMin,
      isManual: false,
      geometry: alt.geometry,
      isRoadSnapped: true,
      isDetour: true,
      branchLabel: `Jalur Memutar ${idx + 1}`,
    }));
  };

  const handleToggleDetours = () => {
    const nextValue = !includeDetours;
    setIncludeDetours(nextValue);

    if (!nextValue) {
      const hadDetours = edges.some((e) => e.isDetour);
      if (hadDetours) {
        setEdges((prev) =>
          prev
            .filter((e) => !e.isDetour)
            .map((e) => (e.branchLabel ? { ...e, branchLabel: undefined } : e)),
        );
        if (selectedEdgeId && selectedEdgeId.includes("__alt-")) {
          setSelectedEdgeId(null);
        }
        markRouteStale();
        setStatusNotice(
          "Jalur memutar disembunyikan. Hanya jalur utama yang ditampilkan.",
        );
      } else {
        setStatusNotice("Mode jalur memutar dimatikan.");
      }
      return;
    }

    if (!followRoads || edges.length === 0) {
      setStatusNotice(
        "Mode jalur memutar aktif. Hubungkan titik untuk mencari percabangan jalur.",
      );
      return;
    }

    const primaryEdges = edges.filter((e) => !e.isDetour);
    if (primaryEdges.length === 0) return;

    const modeMeta = getVehicleModeMeta(vehicleMode);
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const reqVersions = new Map();
    for (const edge of primaryEdges) {
      reqVersions.set(edge.id, bumpEdgeReqVersion(edge.id));
    }

    setPendingRoadCount((c) => c + 1);
    setStatusNotice(
      `Mencari jalur memutar (${modeMeta.label}) untuk ${primaryEdges.length} ruas terhubung...`,
    );

    Promise.all(
      primaryEdges.map(async (edge) => {
        const fromNode = nodeMap.get(edge.from);
        const toNode = nodeMap.get(edge.to);
        if (!fromNode || !toNode) return { edge, routes: [] };
        const routes = await fetchRoadAlternatives(fromNode, toNode, {
          vehicleMode,
        });
        return { edge, routes };
      }),
    )
      .then((results) => {
        let addedDetours = 0;
        const detourMap = new Map();
        const primaryUpdateMap = new Map();

        for (const { edge, routes } of results) {
          const expectedVer = reqVersions.get(edge.id);
          if (
            expectedVer === undefined ||
            edgeReqVersionRef.current.get(edge.id) !== expectedVer ||
            routes.length === 0
          ) {
            continue;
          }
          if (routes.length > 1) {
            primaryUpdateMap.set(edge.id, "Jalur Utama");
            const detours = buildDetourEdges(edge, routes);
            detourMap.set(createEdgeId(edge.from, edge.to), detours);
            addedDetours += detours.length;
          }
        }

        if (addedDetours === 0) {
          setStatusNotice(
            `Tidak ditemukan jalur memutar tambahan pada ruas saat ini.`,
          );
          return;
        }

        setEdges((currEdges) => {
          const baseEdges = currEdges
            .filter((e) => !e.isDetour)
            .map((e) =>
              primaryUpdateMap.has(e.id)
                ? { ...e, branchLabel: primaryUpdateMap.get(e.id) }
                : e,
            );
          const allDetours = Array.from(detourMap.values()).flat();
          return [...baseEdges, ...allDetours];
        });
        markRouteStale();
        setStatusNotice(
          `${addedDetours} jalur memutar (${modeMeta.label}) ditambahkan sebagai percabangan.`,
        );
      })
      .finally(() => {
        setPendingRoadCount((c) => Math.max(0, c - 1));
      });
  };

  const handleFindDetoursForEdge = async (edgeId) => {
    const targetEdge = edges.find((e) => e.id === edgeId);
    if (!targetEdge) return;
    const fromNode = nodes.find((n) => n.id === targetEdge.from);
    const toNode = nodes.find((n) => n.id === targetEdge.to);
    if (!fromNode || !toNode) return;

    const modeMeta = getVehicleModeMeta(vehicleMode);
    const basePairId = createEdgeId(targetEdge.from, targetEdge.to);
    setPendingRoadCount((c) => c + 1);
    setStatusNotice(
      `Mencari jalur memutar ${modeMeta.label} antara ${fromNode.name} ↔ ${toNode.name}...`,
    );

    try {
      const routes = await fetchRoadAlternatives(fromNode, toNode, {
        vehicleMode,
      });
      if (routes.length <= 1) {
        setStatusNotice(
          `Hanya ditemukan 1 jalur jalan raya antara ${fromNode.name} ↔ ${toNode.name}.`,
        );
        return;
      }

      const detours = buildDetourEdges(targetEdge, routes);
      setEdges((currEdges) => {
        const filtered = currEdges
          .filter(
            (e) =>
              !(e.isDetour && createEdgeId(e.from, e.to) === basePairId),
          )
          .map((e) =>
            e.id === basePairId
              ? {
                  ...e,
                  branchLabel: "Jalur Utama",
                  geometry: routes[0].geometry,
                  isRoadSnapped: true,
                  ...(e.isManual
                    ? {}
                    : {
                        distanceKm: routes[0].distanceKm,
                        durationMin: routes[0].durationMin,
                      }),
                }
              : e,
          );
        return [...filtered, ...detours];
      });
      setIncludeDetours(true);
      markRouteStale();
      setStatusNotice(
        `Ditemukan ${detours.length} jalur memutar antara ${fromNode.name} ↔ ${toNode.name}.`,
      );
    } finally {
      setPendingRoadCount((c) => Math.max(0, c - 1));
    }
  };

  const handleChangeVehicleMode = (nextMode) => {
    if (!nextMode || nextMode === vehicleMode) return;
    const modeMeta = getVehicleModeMeta(nextMode);
    setVehicleMode(nextMode);
    markRouteStale();

    const hasOsmRoadGraph = nodes.some((n) => n.isRoadJunction);
    if (hasOsmRoadGraph && startNodeId && endNodeId) {
      const sNode = nodes.find((n) => n.id === startNodeId);
      const eNode = nodes.find((n) => n.id === endNodeId);
      if (sNode && eNode) {
        buildPureUcsRoadGraphBetweenEndpoints(sNode, eNode, nextMode, {
          shouldFit: false,
        });
        return;
      }
    }

    if (!followRoads || edges.length === 0) {
      setStatusNotice(`Moda kendaraan diubah ke ${modeMeta.label}.`);
      return;
    }

    syncEdgesWithVehicleMode(nodes, edges, nextMode);
  };

  const handleResetGraph = () => {
    addressAbortRef.current?.abort();
    addressBuildSeqRef.current += 1;
    setRoadLoadState({ isLoading: false, message: "", error: "" });
    setStartNodeId(null);
    setEndNodeId(null);
    setNodes([]);
    setEdges([]);
    setSelectedEdgeId(null);
    clearUcsResult();
    setActiveMode("pick-start");
    setStatusNotice(
      "Titik Start & Goal dikosongkan. Cari alamat atau klik 2 titik di peta untuk membangun graph jalan UCS.",
    );
  };

  const handleAddNode = (nodeData) => {
    if (!nodeData) return;

    const newNode = {
      id: `node-${Date.now()}`,
      name: nodeData.name,
      lat: nodeData.lat,
      lng: nodeData.lng,
    };

    const hadResult = Boolean(ucsResult?.success);
    if (!startNodeId) {
      setStartNodeId(newNode.id);
    } else if (!endNodeId && startNodeId !== newNode.id) {
      setEndNodeId(newNode.id);
    }

    setNodes((prev) => [...prev, newNode]);
    clearUcsResult();
    setStatusNotice(
      hadResult
        ? `"${newNode.name}" ditambahkan. Hubungkan jalur lalu jalankan ulang UCS.`
        : `"${newNode.name}" ditambahkan. Gunakan Hubungkan Jalur untuk membuat edge.`,
    );
  };

  const handleUpdateNode = (nodeId, updates) => {
    const prevNode = nodes.find((n) => n.id === nodeId);
    if (!prevNode) return;

    const nextName = updates.name !== undefined ? updates.name : prevNode.name;
    const nextLat = Number.isFinite(updates.lat) ? updates.lat : prevNode.lat;
    const nextLng = Number.isFinite(updates.lng) ? updates.lng : prevNode.lng;

    const nameChanged = prevNode.name !== nextName;
    const coordChanged =
      Math.abs(nextLat - prevNode.lat) > 1e-7 ||
      Math.abs(nextLng - prevNode.lng) > 1e-7;

    const updatedNode = {
      ...prevNode,
      ...updates,
      name: nextName,
      lat: nextLat,
      lng: nextLng,
    };

    const nextNodes = nodes.map((n) => (n.id === nodeId ? updatedNode : n));
    setNodes(nextNodes);

    if (nameChanged && ucsResult?.success) {
      setUcsResult((prev) => {
        if (!prev?.success) return prev;
        return {
          ...prev,
          startState:
            prev.startState?.nodeId === nodeId
              ? { ...prev.startState, nodeName: nextName, label: nextName }
              : prev.startState,
          endState:
            prev.endState?.nodeId === nodeId
              ? { ...prev.endState, nodeName: nextName, label: nextName }
              : prev.endState,
          route: {
            ...prev.route,
            pathNodes: prev.route.pathNodes.map((n) =>
              n.id === nodeId ? { ...n, name: nextName } : n,
            ),
          },
          traceLogs: prev.traceLogs.map((entry) =>
            entry.nodeId === nodeId ? { ...entry, nodeName: nextName } : entry,
          ),
          playbackFrames: prev.playbackFrames.map((frame) => ({
            ...frame,
            nodeName: frame.nodeId === nodeId ? nextName : frame.nodeName,
            evaluatedNeighbors: frame.evaluatedNeighbors.map((nb) =>
              nb.toNodeId === nodeId ? { ...nb, toNodeName: nextName } : nb,
            ),
            topOpenQueue: frame.topOpenQueue.map((item) =>
              item.nodeId === nodeId ? { ...item, nodeName: nextName } : item,
            ),
          })),
        };
      });
    }

    if (!coordChanged) {
      setStatusNotice(`Titik "${nextName}" diperbarui.`);
      return;
    }

    const nextNodeMap = new Map(nextNodes.map((n) => [n.id, n]));
    const connectedEdges = edges.filter(
      (e) => e.from === nodeId || e.to === nodeId,
    );

    const reqVersions = new Map();
    for (const edge of connectedEdges) {
      reqVersions.set(edge.id, bumpEdgeReqVersion(edge.id));
    }

    if (connectedEdges.length > 0) {
      setEdges((prevEdges) =>
        prevEdges.map((edge) => {
          if (edge.from !== nodeId && edge.to !== nodeId) return edge;
          const fromNode = nextNodeMap.get(edge.from);
          const toNode = nextNodeMap.get(edge.to);
          if (!fromNode || !toNode) return edge;
          const distanceKm = estimateRoadDistanceKm(
            fromNode.lat,
            fromNode.lng,
            toNode.lat,
            toNode.lng,
          );
          const durationMin = estimateDurationMin(distanceKm);
          return {
            ...edge,
            distanceKm,
            durationMin,
            isManual: false,
            geometry: null,
            isRoadSnapped: false,
          };
        }),
      );
    }

    markRouteStale();

    const coordLabel = `${nextLat.toFixed(4)}, ${nextLng.toFixed(4)}`;

    // Jika marker Start atau End digeser pada mode jaringan jalan UCS, muat ulang graph persimpangan jalan raya di antara keduanya
    if (
      (nodeId === startNodeId || nodeId === endNodeId) &&
      startNodeId &&
      endNodeId
    ) {
      const sNode = nextNodes.find((n) => n.id === startNodeId);
      const eNode = nextNodes.find((n) => n.id === endNodeId);
      if (sNode && eNode) {
        clearUcsResult();
        buildPureUcsRoadGraphBetweenEndpoints(sNode, eNode, vehicleMode, {
          shouldFit: false,
        });
        return;
      }
    }

    if (connectedEdges.length === 0) {
      setStatusNotice(`Lokasi "${nextName}" dipindahkan ke ${coordLabel}.`);
      return;
    }

    if (!followRoads) {
      setStatusNotice(
        `Lokasi "${nextName}" dipindahkan ke ${coordLabel} — ${connectedEdges.length} jalur diperbarui.`,
      );
      return;
    }

    const modeMeta = getVehicleModeMeta(vehicleMode);
    setPendingRoadCount((c) => c + 1);
    setStatusNotice(
      `Lokasi "${nextName}" dipindahkan ke ${coordLabel}. Menyesuaikan ${connectedEdges.length} jalur ${modeMeta.label}...`,
    );

    Promise.all(
      connectedEdges.map(async (edge) => {
        const fromNode = nextNodeMap.get(edge.from);
        const toNode = nextNodeMap.get(edge.to);
        if (!fromNode || !toNode) return { edgeId: edge.id, road: null };
        const road = await fetchRoadSegment(fromNode, toNode, { vehicleMode });
        return { edgeId: edge.id, road };
      }),
    )
      .then((results) => {
        const validUpdates = new Map();
        for (const { edgeId, road } of results) {
          const expectedVer = reqVersions.get(edgeId);
          if (
            road &&
            expectedVer !== undefined &&
            edgeReqVersionRef.current.get(edgeId) === expectedVer
          ) {
            validUpdates.set(edgeId, road);
          }
        }

        if (validUpdates.size === 0) return;

        setEdges((currEdges) =>
          currEdges.map((edge) => {
            const road = validUpdates.get(edge.id);
            if (!road) return edge;
            return {
              ...edge,
              geometry: road.geometry,
              isRoadSnapped: true,
              ...(edge.isManual
                ? {}
                : {
                    distanceKm: road.distanceKm,
                    durationMin: road.durationMin,
                  }),
            };
          }),
        );

        setStatusNotice(
          `Lokasi "${nextName}" dipindahkan ke ${coordLabel} — ${validUpdates.size} jalur ${modeMeta.label} disesuaikan.`,
        );
      })
      .finally(() => {
        setPendingRoadCount((c) => Math.max(0, c - 1));
      });
  };

  const handleDeleteNode = (nodeId) => {
    const target = nodes.find((n) => n.id === nodeId);
    const remainingNodes = nodes.filter((n) => n.id !== nodeId);
    const hadResult = Boolean(ucsResult?.success);
    setNodes(remainingNodes);
    setEdges((prev) =>
      prev.filter((e) => e.from !== nodeId && e.to !== nodeId),
    );
    if (startNodeId === nodeId) {
      const nextStart =
        remainingNodes.find((n) => n.id !== endNodeId) ??
        remainingNodes[0] ??
        null;
      setStartNodeId(nextStart?.id ?? null);
    }
    if (endNodeId === nodeId) {
      const nextEnd = remainingNodes.find((n) => n.id !== startNodeId) ?? null;
      setEndNodeId(nextEnd?.id ?? null);
    }
    setSelectedEdgeId(null);
    clearUcsResult();
    if (target) {
      setStatusNotice(
        hadResult
          ? `Titik "${target.name}" dihapus. Jalur sebelumnya dibersihkan — jalankan ulang UCS.`
          : `Titik "${target.name}" dan jalur terkait dihapus.`,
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

    const modeMeta = getVehicleModeMeta(vehicleMode);
    const distanceKm = estimateRoadDistanceKm(
      fromNode.lat,
      fromNode.lng,
      toNode.lat,
      toNode.lng,
    );
    const durationMin = estimateDurationMin(
      distanceKm,
      modeMeta.fallbackSpeedKmh,
    );

    const newEdge = {
      id: edgeId,
      from: fromId,
      to: toId,
      distanceKm,
      durationMin,
      isManual: false,
      geometry: null,
      isRoadSnapped: false,
      isRoutingPending: Boolean(followRoads),
      routingError: null,
    };

    setEdges((prev) => [...prev, newEdge]);
    setSelectedEdgeId(newEdge.id);
    markRouteStale();

    if (!followRoads) {
      setStatusNotice(
        `Jalur ${fromNode.name} ↔ ${toNode.name} dibuat (${formatDistanceKm(distanceKm)}, ${formatDurationMin(durationMin)}).`,
      );
      return;
    }

    setPendingRoadCount((c) => c + 1);
    setStatusNotice(
      `Jalur ${fromNode.name} ↔ ${toNode.name} dibuat. Mengambil rute nyata ${modeMeta.label}${includeDetours ? " & percabangan memutar" : ""}...`,
    );

    const reqVer = bumpEdgeReqVersion(edgeId);
    const roadPromise = includeDetours
      ? fetchRoadAlternatives(fromNode, toNode, { vehicleMode })
      : fetchRoadSegment(fromNode, toNode, { vehicleMode }).then((r) =>
          r ? [r] : [],
        );

    roadPromise
      .then((routes) => {
        if (edgeReqVersionRef.current.get(edgeId) !== reqVer) return;
        const road = routes?.[0];
        if (!road) {
          setEdges((currEdges) =>
            currEdges.map((edge) =>
              edge.id === edgeId
                ? {
                    ...edge,
                    geometry: null,
                    isRoadSnapped: false,
                    isRoutingPending: false,
                    routingError:
                      "Gagal memuat rute jalan raya (OSRM/Valhalla).",
                  }
                : edge,
            ),
          );
          setStatusNotice(
            `Gagal memuat rute jalan raya ${fromNode.name} ↔ ${toNode.name}. Klik edge untuk coba muat ulang.`,
          );
          return;
        }

        const detours = includeDetours ? buildDetourEdges(newEdge, routes) : [];

        setEdges((currEdges) => {
          const updated = currEdges.map((edge) => {
            if (edge.id !== edgeId) return edge;
            return {
              ...edge,
              geometry: road.geometry,
              isRoadSnapped: true,
              isRoutingPending: false,
              routingError: null,
              ...(detours.length > 0 ? { branchLabel: "Jalur Utama" } : {}),
              ...(edge.isManual
                ? {}
                : {
                    distanceKm: road.distanceKm,
                    durationMin: road.durationMin,
                  }),
            };
          });
          return detours.length > 0 ? [...updated, ...detours] : updated;
        });

        setStatusNotice(
          detours.length > 0
            ? `Jalur ${modeMeta.label} ${fromNode.name} ↔ ${toNode.name} siap (${formatDistanceKm(road.distanceKm)}) + ${detours.length} cabang jalur memutar.`
            : `Jalur ${modeMeta.label} ${fromNode.name} ↔ ${toNode.name} siap (${formatDistanceKm(road.distanceKm)}, ${formatDurationMin(road.durationMin)}).`,
        );
      })
      .finally(() => {
        setPendingRoadCount((c) => Math.max(0, c - 1));
      });
  };

  const handleRecalculateEdge = async (edgeId) => {
    const targetEdge = edges.find((e) => e.id === edgeId);
    if (!targetEdge) return null;
    const fromNode = nodes.find((n) => n.id === targetEdge.from);
    const toNode = nodes.find((n) => n.id === targetEdge.to);
    if (!fromNode || !toNode) return null;

    const modeMeta = getVehicleModeMeta(vehicleMode);
    const fallbackDist = estimateRoadDistanceKm(
      fromNode.lat,
      fromNode.lng,
      toNode.lat,
      toNode.lng,
    );
    const fallbackDur = estimateDurationMin(
      fallbackDist,
      modeMeta.fallbackSpeedKmh,
    );

    if (followRoads) {
      setPendingRoadCount((c) => c + 1);
      try {
        const road = await fetchRoadSegment(fromNode, toNode, { vehicleMode });
        if (road) {
          const updates = {
            distanceKm: road.distanceKm,
            durationMin: road.durationMin,
            geometry: road.geometry,
            isRoadSnapped: true,
            isRoutingPending: false,
            routingError: null,
            isManual: false,
          };
          handleUpdateEdge(edgeId, updates);
          return updates;
        }
        const errUpdates = {
          geometry: null,
          isRoadSnapped: false,
          isRoutingPending: false,
          routingError: "Gagal memuat rute jalan raya (OSRM/Valhalla).",
        };
        handleUpdateEdge(edgeId, errUpdates);
        setStatusNotice(
          `Gagal memuat ulang rute ${fromNode.name} ↔ ${toNode.name} dari OSRM.`,
        );
        return null;
      } finally {
        setPendingRoadCount((c) => Math.max(0, c - 1));
      }
    }

    const updates = {
      distanceKm: fallbackDist,
      durationMin: fallbackDur,
      geometry: followRoads ? targetEdge.geometry : null,
      isRoadSnapped: false,
      isManual: false,
    };
    handleUpdateEdge(edgeId, updates);
    return updates;
  };

  const handleUpdateEdge = (edgeId, updates) => {
    setEdges((prev) =>
      prev.map((e) => (e.id === edgeId ? { ...e, ...updates } : e)),
    );
    markRouteStale();
    setStatusNotice(
      `Bobot jalur diperbarui: ${updates.distanceKm.toFixed(2)} km · ${updates.durationMin.toFixed(1)} mnt.`,
    );
  };

  const handleDeleteEdge = (edgeId) => {
    const hadResult = Boolean(ucsResult?.success);
    setEdges((prev) => prev.filter((e) => e.id !== edgeId));
    setSelectedEdgeId(null);
    clearUcsResult();
    setStatusNotice(
      hadResult
        ? "Jalur dihapus. Hasil sebelumnya dibersihkan — jalankan ulang UCS."
        : "Jalur dihapus.",
    );
  };

  const handleRunUCS = () => {
    if (roadLoadState.isLoading) {
      setStatusNotice(
        "Sedang memuat data jaringan jalan nyata — harap tunggu hingga loading selesai.",
      );
      return;
    }
    const result = runShortestPathUCS({
      nodes,
      edges,
      weights,
      startNodeId,
      endNodeId,
    });

    if (!result.success) {
      setUcsResult(result);
      setInspectorOpen(true);
      setActiveTab("summary");
      setStatusNotice(result.error);
      return;
    }

    const scenarioLabel = `Pencarian Jalan UCS (2 Titik · ${result.metrics.nodeCount} Simpang)`;

    setUcsResult({ ...result, scenarioName: scenarioLabel });
    setIsRouteStale(false);
    if (result.playbackFrames && result.playbackFrames.length > 1) {
      setFrameIndex(0);
      setIsAnimating(true);
    } else {
      setFrameIndex(0);
      setIsAnimating(false);
    }
    setBenchmarkHistory((prev) => [
      {
        id: `run-${Date.now()}`,
        scenarioName: `${result.startState.nodeName} → ${result.endState.nodeName}`,
        nodeCount: result.metrics.nodeCount,
        expandedNodes: result.metrics.expandedNodes,
        maxQueueSize: result.metrics.maxQueueSize,
        executionTimeMs: result.metrics.executionTimeMs,
        totalDistanceKm: result.route.totalDistanceKm,
        totalCost: result.route.totalCost,
      },
      ...prev,
    ]);

    setInspectorOpen(true);
    setActiveTab("summary");
    setStatusNotice(
      `Jalur terdekat ditemukan (${result.route.totalDistanceKm.toFixed(2)} km, ${result.route.totalDurationMin.toFixed(1)} mnt) — Closed ${result.metrics.expandedNodes}, Max Queue ${result.metrics.maxQueueSize}.`,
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

  const visibleEndpointCount =
    (startNodeId && nodes.some((n) => n.id === startNodeId) ? 1 : 0) +
    (endNodeId &&
    endNodeId !== startNodeId &&
    nodes.some((n) => n.id === endNodeId)
      ? 1
      : 0);

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#141111] text-[#F5F0EE]">
      <CommandHeader
        onResetGraph={handleResetGraph}
        vehicleMode={vehicleMode}
        onChangeVehicleMode={handleChangeVehicleMode}
        isSyncingRoads={pendingRoadCount > 0}
        isLoadingRoadGraph={roadLoadState.isLoading}
        onRunUCS={handleRunUCS}
        isAnimating={isAnimating}
        onPauseAnimation={() => setIsAnimating(false)}
        isRouteStale={isRouteStale}
        nodeCount={visibleEndpointCount}
        junctionCount={nodes.length}
        edgeCount={edges.length}
        inspectorOpen={inspectorOpen}
        onToggleInspector={() => setInspectorOpen((prev) => !prev)}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <MapCanvas
          nodes={nodes}
          edges={edges}
          startNodeId={startNodeId}
          endNodeId={endNodeId}
          onStartNodeChange={handleStartNodeChange}
          onEndNodeChange={handleEndNodeChange}
          onPickEndpointOnMap={handlePickEndpointOnMap}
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
          includeDetours={includeDetours}
          onToggleDetours={handleToggleDetours}
          fitTrigger={fitTrigger}
          statusNotice={statusNotice}
          roadLoadState={roadLoadState}
          onRetryLoadRoadGraph={handleRetryLoadRoadGraph}
          onAddNode={handleAddNode}
          onUpdateNode={handleUpdateNode}
          onDeleteNode={handleDeleteNode}
          onConnectNodes={handleConnectNodes}
          onUpdateEdge={handleUpdateEdge}
          onRecalculateEdge={handleRecalculateEdge}
          onFindDetoursForEdge={handleFindDetoursForEdge}
          onDeleteEdge={handleDeleteEdge}
          selectedEdgeId={selectedEdgeId}
          onSelectEdge={setSelectedEdgeId}
          criterionMode={criterionMode}
        />

        {inspectorOpen && (
          <RightInspector
            nodes={nodes}
            weights={weights}
            criterionMode={criterionMode}
            onSelectCriterionPreset={handleSelectCriterionPreset}
            onWeightChange={handleWeightChange}
            onResetWeights={handleResetWeights}
            startNodeId={startNodeId}
            endNodeId={endNodeId}
            onStartNodeChange={handleStartNodeChange}
            onEndNodeChange={handleEndNodeChange}
            onSelectStartAddress={(loc) =>
              applyEndpointNodeAndRebuild("start", loc)
            }
            onSelectEndAddress={(loc) =>
              applyEndpointNodeAndRebuild("end", loc)
            }
            onActivateMapPick={(role) =>
              setActiveMode(role === "start" ? "pick-start" : "pick-end")
            }
            activeMapMode={activeMode}
            isSyncingRoads={pendingRoadCount > 0}
            onSwapStartEnd={handleSwapStartEnd}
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
