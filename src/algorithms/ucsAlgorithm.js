import { MinHeap } from "./minHeap.js";

export const MAX_UCS_STOPS = 9;
const INITIAL_TRACE_LIMIT = 20;

/**
 * Menghitung nilai maksimum untuk normalisasi parameter Composite Cost Function.
 */
export function computeNormalization(nodes, edges) {
  let maxDistanceKm = 1;
  let maxDurationMin = 1;
  let maxPackages = 1;
  let totalPackages = 0;

  for (const edge of edges) {
    if (edge.distanceKm > maxDistanceKm) maxDistanceKm = edge.distanceKm;
    if (edge.durationMin > maxDurationMin) maxDurationMin = edge.durationMin;
  }

  for (const node of nodes) {
    if (node.type === "stop") {
      const pkg = Math.max(0, node.packages ?? 0);
      totalPackages += pkg;
      if (pkg > maxPackages) {
        maxPackages = pkg;
      }
    }
  }

  return {
    maxDistanceKm,
    maxDurationMin,
    maxPackages,
    totalPackages: Math.max(1, totalPackages),
  };
}

/**
 * Menghitung Composite Cost non-negatif untuk transisi edge (u -> v):
 * Cost(u, v) = (w1 * normJarak) + (w2 * normWaktu) + (w3 * rasioMuatan * normJarak)
 *
 * rasioMuatan = remainingPackages / totalPackages (proporsi paket yang masih
 * dibawa kendaraan saat melintasi edge u -> v). Semakin banyak paket diantar lebih awal,
 * semakin ringan beban muatan pada sisa perjalanan sehingga w3 aktif memengaruhi urutan rute.
 */
export function computeTransitionCost(
  edge,
  remainingPackages,
  normalization,
  weights,
) {
  const normJarak = Math.max(0, edge.distanceKm) / normalization.maxDistanceKm;
  const normWaktu = Math.max(0, edge.durationMin) / normalization.maxDurationMin;
  const rasioMuatan =
    normalization.totalPackages > 0
      ? Math.max(0, remainingPackages) / normalization.totalPackages
      : 0;
  const faktorPaket = rasioMuatan * normJarak;

  const w1 = Math.max(0, weights.w1 ?? 0);
  const w2 = Math.max(0, weights.w2 ?? 0);
  const w3 = Math.max(0, weights.w3 ?? 0);

  return w1 * normJarak + w2 * normWaktu + w3 * faktorPaket;
}

/**
 * Goal Test State-Space UCS.
 * - Rute terbuka  : seluruh bit lokasi pengantaran bernilai 1.
 * - Rute tertutup : seluruh bit bernilai 1 DAN kurir sudah kembali ke Depot.
 */
function isGoalState(state, goalMask, depotId, returnToDepot) {
  if (state.mask !== goalMask) return false;
  return returnToDepot ? state.nodeId === depotId : true;
}

function formatBitmask(mask, stopCount) {
  return mask.toString(2).padStart(Math.max(1, stopCount), "0");
}

/**
 * Membangun rekaman langkah detail (Step-by-Step Inspector) secara terpisah
 * setelah timer utama selesai agar `executionTimeMs` tidak terdistorsi.
 */
function buildStepByStepFrames({
  depot,
  stops,
  nodeMap,
  stopBitIndex,
  goalMask,
  adjacency,
  normalization,
  weights,
  totalExpanded,
  returnToDepot,
}) {
  const MAX_FRAMES = 110;
  const HEAD_EXACT = 25;
  const TAIL_EXACT = 3;

  // Tentukan indeks iterasi (1-based) mana saja yang direkam
  const capturedIterations = new Set();
  if (totalExpanded <= MAX_FRAMES) {
    for (let i = 1; i <= totalExpanded; i += 1) capturedIterations.add(i);
  } else {
    for (let i = 1; i <= Math.min(HEAD_EXACT, totalExpanded); i += 1) {
      capturedIterations.add(i);
    }
    const tailStart = Math.max(HEAD_EXACT + 1, totalExpanded - TAIL_EXACT + 1);
    for (let i = tailStart; i <= totalExpanded; i += 1) {
      capturedIterations.add(i);
    }
    const middleSlots = MAX_FRAMES - capturedIterations.size;
    if (middleSlots > 0 && tailStart > HEAD_EXACT + 1) {
      const span = tailStart - (HEAD_EXACT + 1);
      const step = span / middleSlots;
      for (let i = 0; i < middleSlots; i += 1) {
        capturedIterations.add(Math.floor(HEAD_EXACT + 1 + i * step));
      }
    }
  }

  const openQueue = new MinHeap((a, b) => a.cost - b.cost);
  const closedSet = new Set();
  const bestCostByState = new Map();
  const startStateKey = `${depot.id}|0`;
  bestCostByState.set(startStateKey, 0);

  const totalPackages = stops.reduce(
    (sum, s) => sum + Math.max(0, s.packages ?? 0),
    0,
  );

  openQueue.push({
    nodeId: depot.id,
    mask: 0,
    remainingPackages: totalPackages,
    cost: 0,
    stateKey: startStateKey,
    parent: null,
  });

  const frames = [];
  let iteration = 0;

  while (!openQueue.isEmpty()) {
    const current = openQueue.pop();
    if (closedSet.has(current.stateKey)) continue;

    closedSet.add(current.stateKey);
    iteration += 1;

    const isGoal = isGoalState(current, goalMask, depot.id, returnToDepot);
    const shouldRecord = capturedIterations.has(iteration) || isGoal;
    const evaluatedNeighbors = shouldRecord ? [] : null;

    if (!isGoal) {
      const neighbors = adjacency.get(current.nodeId) ?? [];
      for (const { to, edge } of neighbors) {
        const targetNode = nodeMap.get(to);
        let nextMask = current.mask;
        let nextRemainingPackages = current.remainingPackages;

        if (stopBitIndex.has(to)) {
          const bit = 1 << stopBitIndex.get(to);
          if ((current.mask & bit) === 0) {
            nextMask = current.mask | bit;
            nextRemainingPackages = Math.max(
              0,
              current.remainingPackages - Math.max(0, targetNode?.packages ?? 0),
            );
          }
        }

        const nextStateKey = `${to}|${nextMask}`;
        const stepCost = computeTransitionCost(
          edge,
          current.remainingPackages,
          normalization,
          weights,
        );
        const nextCost = current.cost + stepCost;

        if (closedSet.has(nextStateKey)) {
          if (shouldRecord) {
            evaluatedNeighbors.push({
              edgeId: edge.id,
              toNodeId: to,
              toNodeName: targetNode?.name ?? to,
              stepCost: Number(stepCost.toFixed(3)),
              nextCost: Number(nextCost.toFixed(3)),
              nextBitmaskBinary: formatBitmask(nextMask, stops.length),
              action: "skip-closed",
            });
          }
          continue;
        }

        const knownBest = bestCostByState.get(nextStateKey);
        if (knownBest !== undefined && nextCost >= knownBest) {
          if (shouldRecord) {
            evaluatedNeighbors.push({
              edgeId: edge.id,
              toNodeId: to,
              toNodeName: targetNode?.name ?? to,
              stepCost: Number(stepCost.toFixed(3)),
              nextCost: Number(nextCost.toFixed(3)),
              nextBitmaskBinary: formatBitmask(nextMask, stops.length),
              action: "skip-worse",
            });
          }
          continue;
        }

        bestCostByState.set(nextStateKey, nextCost);
        openQueue.push({
          nodeId: to,
          mask: nextMask,
          remainingPackages: nextRemainingPackages,
          cost: nextCost,
          stateKey: nextStateKey,
          parent: current,
        });

        if (shouldRecord) {
          evaluatedNeighbors.push({
            edgeId: edge.id,
            toNodeId: to,
            toNodeName: targetNode?.name ?? to,
            stepCost: Number(stepCost.toFixed(3)),
            nextCost: Number(nextCost.toFixed(3)),
            nextBitmaskBinary: formatBitmask(nextMask, stops.length),
            action: "push",
          });
        }
      }
    }

    if (shouldRecord) {
      const chain = [];
      let ptr = current;
      while (ptr) {
        chain.push(ptr.nodeId);
        ptr = ptr.parent;
      }
      chain.reverse();

      // Ambil top-4 kandidat aktif di Priority Queue (tanpa memutasi heap)
      const activeCandidates = [];
      const seenQueueKeys = new Set();
      for (const item of openQueue._heap) {
        if (closedSet.has(item.stateKey) || seenQueueKeys.has(item.stateKey)) continue;
        seenQueueKeys.add(item.stateKey);
        activeCandidates.push(item);
      }
      activeCandidates.sort((a, b) => a.cost - b.cost);
      const topOpenQueue = activeCandidates.slice(0, 4).map((item) => ({
        nodeId: item.nodeId,
        nodeName: nodeMap.get(item.nodeId)?.name ?? item.nodeId,
        bitmaskBinary: formatBitmask(item.mask, stops.length),
        cost: Number(item.cost.toFixed(4)),
      }));

      const currentNode = nodeMap.get(current.nodeId);
      frames.push({
        iteration,
        nodeId: current.nodeId,
        nodeName: currentNode?.name ?? current.nodeId,
        bitmaskBinary: formatBitmask(current.mask, stops.length),
        cumulativeCost: Number(current.cost.toFixed(4)),
        pathNodeIds: chain,
        evaluatedNeighbors: evaluatedNeighbors ?? [],
        topOpenQueue,
        closedCount: closedSet.size,
        openCount: activeCandidates.length,
        isGoal,
      });
    }

    if (isGoal) break;
  }

  return frames;
}

/**
 * Menjalankan State-Space Uniform Cost Search (UCS) dari 1 Depot
 * untuk mengunjungi seluruh Lokasi Pengantaran dengan biaya kumulatif minimum.
 *
 * State: (currentNodeId, visitedBitmask)
 * Goal : visitedBitmask === (1 << stopCount) - 1
 *        (+ currentNodeId === depot jika returnToDepot aktif)
 */
export function runStateSpaceUCS({ nodes, edges, weights, returnToDepot = false }) {
  const depot = nodes.find((n) => n.type === "depot");
  const stops = nodes.filter((n) => n.type === "stop");

  if (!depot) {
    return {
      success: false,
      error: "Titik Depot belum ditempatkan. Tambahkan 1 Depot terlebih dahulu.",
    };
  }

  if (stops.length === 0) {
    return {
      success: false,
      error: "Belum ada Lokasi Pengantaran. Tambahkan minimal 1 lokasi tujuan.",
    };
  }

  if (stops.length > MAX_UCS_STOPS) {
    return {
      success: false,
      error: `Batas maksimal ${MAX_UCS_STOPS} lokasi tujuan terlampaui (${stops.length} lokasi). State-Space Explosion O(N · 2^N) akan membebani memori browser.`,
    };
  }

  const weightSum = (weights.w1 ?? 0) + (weights.w2 ?? 0) + (weights.w3 ?? 0);
  if (weightSum <= 0) {
    return {
      success: false,
      error: "Minimal satu bobot Composite Cost (w1, w2, atau w3) harus lebih besar dari 0.",
    };
  }

  if (edges.length === 0) {
    return {
      success: false,
      error: "Graph belum memiliki edge jalur. Hubungkan antar-node terlebih dahulu.",
    };
  }

  const startTime = performance.now();

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const stopBitIndex = new Map(stops.map((stop, idx) => [stop.id, idx]));
  const goalMask = (1 << stops.length) - 1;
  const normalization = computeNormalization(nodes, edges);

  // Bangun adjacency list tak berarah
  const adjacency = new Map(nodes.map((n) => [n.id, []]));
  for (const edge of edges) {
    if (!adjacency.has(edge.from) || !adjacency.has(edge.to)) continue;
    adjacency.get(edge.from).push({ to: edge.to, edge });
    adjacency.get(edge.to).push({ to: edge.from, edge });
  }

  // Open List (Min-Heap Priority Queue) & Closed List
  const openQueue = new MinHeap((a, b) => a.cost - b.cost);
  const closedSet = new Set();
  const bestCostByState = new Map();

  // Simpan parent pointer untuk rekonstruksi rute optimal tanpa duplikasi array di tiap state
  const totalPackages = stops.reduce(
    (sum, s) => sum + Math.max(0, s.packages ?? 0),
    0,
  );
  const startStateKey = `${depot.id}|0`;
  bestCostByState.set(startStateKey, 0);

  openQueue.push({
    nodeId: depot.id,
    mask: 0,
    remainingPackages: totalPackages,
    cost: 0,
    stateKey: startStateKey,
    parent: null,
    viaEdge: null,
    stepCost: 0,
  });

  let maxQueueSize = openQueue.size;
  let expandedNodes = 0;
  let iteration = 0;
  const initialLogs = [];
  let goalState = null;

  while (!openQueue.isEmpty()) {
    const current = openQueue.pop();

    // Lewati entri usang yang sudah pernah diekspansi dengan biaya lebih rendah
    if (closedSet.has(current.stateKey)) {
      continue;
    }

    closedSet.add(current.stateKey);
    expandedNodes += 1;
    iteration += 1;

    const currentNode = nodeMap.get(current.nodeId);
    const isGoal = isGoalState(current, goalMask, depot.id, returnToDepot);

    const logEntry = {
      iteration,
      nodeId: current.nodeId,
      nodeName: currentNode?.name ?? current.nodeId,
      bitmask: current.mask,
      bitmaskBinary: formatBitmask(current.mask, stops.length),
      cumulativeCost: Number(current.cost.toFixed(4)),
      status: isGoal ? "Goal Reached" : iteration === 1 ? "Start / Expanded" : "Expanded",
    };

    if (initialLogs.length < INITIAL_TRACE_LIMIT) {
      initialLogs.push(logEntry);
    }

    if (isGoal) {
      goalState = { state: current, logEntry };
      break;
    }

    // Ekspansi seluruh tetangga dari node saat ini
    const neighbors = adjacency.get(current.nodeId) ?? [];
    for (const { to, edge } of neighbors) {
      const targetNode = nodeMap.get(to);
      let nextMask = current.mask;
      let nextRemainingPackages = current.remainingPackages;

      if (stopBitIndex.has(to)) {
        const bit = 1 << stopBitIndex.get(to);
        if ((current.mask & bit) === 0) {
          nextMask = current.mask | bit;
          nextRemainingPackages = Math.max(
            0,
            current.remainingPackages - Math.max(0, targetNode?.packages ?? 0),
          );
        }
      }

      const nextStateKey = `${to}|${nextMask}`;
      if (closedSet.has(nextStateKey)) {
        continue;
      }

      const stepCost = computeTransitionCost(
        edge,
        current.remainingPackages,
        normalization,
        weights,
      );
      const nextCost = current.cost + stepCost;

      const knownBest = bestCostByState.get(nextStateKey);
      if (knownBest !== undefined && nextCost >= knownBest) {
        continue;
      }

      bestCostByState.set(nextStateKey, nextCost);
      openQueue.push({
        nodeId: to,
        mask: nextMask,
        remainingPackages: nextRemainingPackages,
        cost: nextCost,
        stateKey: nextStateKey,
        parent: current,
        viaEdge: edge,
        stepCost,
      });

      if (openQueue.size > maxQueueSize) {
        maxQueueSize = openQueue.size;
      }
    }
  }

  const executionTimeMs = Number((performance.now() - startTime).toFixed(2));

  if (!goalState) {
    return {
      success: false,
      error: returnToDepot
        ? "Tidak ditemukan rute yang menjangkau seluruh lokasi pengantaran lalu kembali ke Depot. Periksa apakah ada node yang terisolasi."
        : "Tidak ditemukan rute yang menjangkau seluruh lokasi pengantaran. Periksa apakah ada node yang terisolasi.",
      metrics: {
        expandedNodes,
        maxQueueSize,
        executionTimeMs,
        stopCount: stops.length,
        theoreticalStateSpace: nodes.length * (1 << stops.length),
      },
      traceLogs: initialLogs,
    };
  }

  // Susun traceLogs: 20 iterasi awal + iterasi final (tanpa duplikasi jika iterasi final <= 20)
  const traceLogs = [...initialLogs];
  const lastInitial = traceLogs[traceLogs.length - 1];
  if (!lastInitial || lastInitial.iteration !== goalState.logEntry.iteration) {
    traceLogs.push(goalState.logEntry);
  }

  // Rekonstruksi jalur optimal dari goalState kembali ke Depot
  const reversedStates = [];
  let cursor = goalState.state;
  while (cursor) {
    reversedStates.push(cursor);
    cursor = cursor.parent;
  }
  reversedStates.reverse();

  const pathNodeIds = reversedStates.map((s) => s.nodeId);
  const pathNodes = pathNodeIds.map((id) => nodeMap.get(id)).filter(Boolean);

  const pathEdges = [];
  let totalDistanceKm = 0;
  let totalDurationMin = 0;

  for (let i = 1; i < reversedStates.length; i += 1) {
    const step = reversedStates[i];
    const prev = reversedStates[i - 1];
    if (step.viaEdge) {
      totalDistanceKm += step.viaEdge.distanceKm;
      totalDurationMin += step.viaEdge.durationMin;
      pathEdges.push({
        edgeId: step.viaEdge.id,
        from: prev.nodeId,
        to: step.nodeId,
        distanceKm: step.viaEdge.distanceKm,
        durationMin: step.viaEdge.durationMin,
        loadPackages: prev.remainingPackages,
        stepCost: step.stepCost,
      });
    }
  }

  // Urutan kunjungan pertama tiap lokasi pengantaran (untuk nomor 1, 2, 3, ...)
  const visitedStopsOrder = [];
  const seenStops = new Set();
  for (const nodeId of pathNodeIds) {
    const node = nodeMap.get(nodeId);
    if (node?.type === "stop" && !seenStops.has(nodeId)) {
      seenStops.add(nodeId);
      visitedStopsOrder.push(nodeId);
    }
  }

  const playbackFrames = buildStepByStepFrames({
    depot,
    stops,
    nodeMap,
    stopBitIndex,
    goalMask,
    adjacency,
    normalization,
    weights,
    totalExpanded: expandedNodes,
    returnToDepot,
  });

  // Statistik node fisik pada rute (berbeda dengan jumlah state yang diekspansi)
  const uniqueNodesOnRoute = new Set(pathNodeIds).size;
  const revisitCount = pathNodeIds.length - uniqueNodesOnRoute;

  return {
    success: true,
    route: {
      pathNodeIds,
      pathNodes,
      pathEdges,
      visitedStopsOrder,
      returnToDepot,
      nodesOnRouteCount: pathNodeIds.length,
      uniqueNodesOnRoute,
      revisitCount,
      segmentCount: pathEdges.length,
      totalCost: Number(goalState.state.cost.toFixed(4)),
      totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
      totalDurationMin: Number(totalDurationMin.toFixed(1)),
      totalPackages,
    },
    metrics: {
      expandedNodes,
      maxQueueSize,
      executionTimeMs,
      stopCount: stops.length,
      theoreticalStateSpace: nodes.length * (1 << stops.length),
    },
    traceLogs,
    playbackFrames,
    normalization,
  };
}
