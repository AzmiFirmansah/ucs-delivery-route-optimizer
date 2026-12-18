import { MinHeap } from "./minHeap.js";

const INITIAL_TRACE_LIMIT = 50;

/**
 * Menghitung Cost non-negatif untuk edge (u -> v) berdasarkan kriteria:
 * - "distance" : Jarak dalam kilometer (km)
 * - "time"     : Waktu tempuh dalam menit (mnt)
 */
export function computeEdgeCost(edge, costMetric = "distance") {
  if (costMetric === "time") {
    return Math.max(0.01, Number(edge.durationMin ?? 0));
  }
  return Math.max(0.01, Number(edge.distanceKm ?? 0));
}

function roundCost(value, costMetric) {
  return Number(value.toFixed(costMetric === "time" ? 1 : 2));
}

/**
 * Membangun rekaman langkah detail (Step-by-Step Inspector) secara terpisah
 * setelah timer utama selesai agar `executionTimeMs` tidak terdistorsi.
 */
function buildStepByStepFrames({
  startNode,
  endNode,
  nodeMap,
  adjacency,
  costMetric,
}) {
  const openQueue = new MinHeap((a, b) => a.cost - b.cost);
  const closedSet = new Set();
  const bestCostByNode = new Map();

  bestCostByNode.set(startNode.id, 0);
  openQueue.push({
    nodeId: startNode.id,
    cost: 0,
    parent: null,
  });

  const frames = [];
  let iteration = 0;

  while (!openQueue.isEmpty()) {
    const current = openQueue.pop();
    if (closedSet.has(current.nodeId)) continue;

    closedSet.add(current.nodeId);
    iteration += 1;

    const isGoal = current.nodeId === endNode.id;
    const evaluatedNeighbors = [];

    if (!isGoal) {
      const neighbors = adjacency.get(current.nodeId) ?? [];
      for (const { to, edge } of neighbors) {
        const targetNode = nodeMap.get(to);
        const stepCost = computeEdgeCost(edge, costMetric);
        const nextCost = current.cost + stepCost;

        if (closedSet.has(to)) {
          evaluatedNeighbors.push({
            edgeId: edge.id,
            toNodeId: to,
            toNodeName: targetNode?.name ?? to,
            stepCost: roundCost(stepCost, costMetric),
            nextCost: roundCost(nextCost, costMetric),
            action: "skip-closed",
          });
          continue;
        }

        const knownBest = bestCostByNode.get(to);
        if (knownBest !== undefined && nextCost >= knownBest) {
          evaluatedNeighbors.push({
            edgeId: edge.id,
            toNodeId: to,
            toNodeName: targetNode?.name ?? to,
            stepCost: roundCost(stepCost, costMetric),
            nextCost: roundCost(nextCost, costMetric),
            action: "skip-worse",
          });
          continue;
        }

        bestCostByNode.set(to, nextCost);
        openQueue.push({
          nodeId: to,
          cost: nextCost,
          parent: current,
        });

        evaluatedNeighbors.push({
          edgeId: edge.id,
          toNodeId: to,
          toNodeName: targetNode?.name ?? to,
          stepCost: roundCost(stepCost, costMetric),
          nextCost: roundCost(nextCost, costMetric),
          action: "push",
        });
      }
    }

    const chain = [];
    let ptr = current;
    while (ptr) {
      chain.push(ptr.nodeId);
      ptr = ptr.parent;
    }
    chain.reverse();

    // Ambil top-4 kandidat aktif di Priority Queue (tanpa memutasi heap)
    const activeCandidates = [];
    const seenQueueIds = new Set();
    for (const item of openQueue._heap) {
      if (closedSet.has(item.nodeId) || seenQueueIds.has(item.nodeId)) continue;
      seenQueueIds.add(item.nodeId);
      activeCandidates.push(item);
    }
    activeCandidates.sort((a, b) => a.cost - b.cost);
    const topOpenQueue = activeCandidates.slice(0, 4).map((item) => ({
      nodeId: item.nodeId,
      nodeName: nodeMap.get(item.nodeId)?.name ?? item.nodeId,
      cost: roundCost(item.cost, costMetric),
    }));

    const currentNode = nodeMap.get(current.nodeId);
    frames.push({
      iteration,
      nodeId: current.nodeId,
      nodeName: currentNode?.name ?? current.nodeId,
      cumulativeCost: roundCost(current.cost, costMetric),
      pathNodeIds: chain,
      evaluatedNeighbors,
      topOpenQueue,
      closedCount: closedSet.size,
      openCount: activeCandidates.length,
      isGoal,
    });

    if (isGoal) break;
  }

  return frames;
}

/**
 * Menjalankan Uniform Cost Search (UCS) untuk Pencarian Jalur Terdekat / Tercepat
 * dari 1 titik Start State menuju 1 titik Goal/End State.
 *
 * State      : currentNodeId
 * StartState : startNodeId (cost = 0)
 * GoalTest   : currentNodeId === endNodeId
 */
export function runShortestPathUCS({
  nodes,
  edges,
  costMetric = "distance",
  startNodeId,
  endNodeId,
}) {
  if (!nodes || nodes.length < 2) {
    return {
      success: false,
      error: "Tambahkan minimal 2 titik lokasi pada peta untuk mencari jalur.",
    };
  }

  const startNode = startNodeId
    ? nodes.find((n) => n.id === startNodeId) ?? null
    : null;
  const endNode = endNodeId
    ? nodes.find((n) => n.id === endNodeId) ?? null
    : null;

  if (!startNode) {
    return {
      success: false,
      error: "Titik Start State belum dipilih. Pilih titik awal terlebih dahulu.",
    };
  }

  if (!endNode) {
    return {
      success: false,
      error: "Titik Goal State belum dipilih. Pilih titik tujuan terlebih dahulu.",
    };
  }

  if (startNode.id === endNode.id) {
    return {
      success: false,
      error: "Titik Start State dan Goal State harus berbeda agar jalur dapat dicari.",
    };
  }

  if (!edges || edges.length === 0) {
    return {
      success: false,
      error: "Graph belum memiliki edge jalur. Hubungkan antar-titik terlebih dahulu.",
    };
  }

  const startTime = performance.now();
  const resolvedMetric = costMetric === "time" ? "time" : "distance";
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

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
  const bestCostByNode = new Map();

  bestCostByNode.set(startNode.id, 0);
  openQueue.push({
    nodeId: startNode.id,
    cost: 0,
    parent: null,
    viaEdge: null,
    stepCost: 0,
  });

  const startStateMeta = {
    nodeId: startNode.id,
    nodeName: startNode.name,
    cost: 0,
    label: startNode.name,
  };

  let maxQueueSize = openQueue.size;
  let expandedNodes = 0;
  let iteration = 0;
  const initialLogs = [];
  let goalState = null;

  while (!openQueue.isEmpty()) {
    const current = openQueue.pop();

    // Lewati entri usang yang sudah pernah diekspansi dengan biaya lebih rendah
    if (closedSet.has(current.nodeId)) {
      continue;
    }

    closedSet.add(current.nodeId);
    expandedNodes += 1;
    iteration += 1;

    const currentNode = nodeMap.get(current.nodeId);
    const parentNode = current.parent ? nodeMap.get(current.parent.nodeId) : null;
    const isGoal = current.nodeId === endNode.id;

    const logEntry = {
      iteration,
      nodeId: current.nodeId,
      nodeName: currentNode?.name ?? current.nodeId,
      parentName: parentNode?.name ?? "—",
      cumulativeCost: roundCost(current.cost, resolvedMetric),
      status: isGoal
        ? "Goal Reached"
        : iteration === 1
          ? "Start / Expanded"
          : "Expanded",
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
      if (closedSet.has(to)) {
        continue;
      }

      const stepCost = computeEdgeCost(edge, resolvedMetric);
      const nextCost = current.cost + stepCost;

      const knownBest = bestCostByNode.get(to);
      if (knownBest !== undefined && nextCost >= knownBest) {
        continue;
      }

      bestCostByNode.set(to, nextCost);
      openQueue.push({
        nodeId: to,
        cost: nextCost,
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
      costMetric: resolvedMetric,
      error: `Tidak ditemukan jalur terhubung dari "${startNode.name}" ke "${endNode.name}". Periksa apakah ada titik yang terisolasi.`,
      startState: startStateMeta,
      endState: {
        nodeId: endNode.id,
        nodeName: endNode.name,
        cost: null,
        label: endNode.name,
      },
      metrics: {
        expandedNodes,
        maxQueueSize,
        executionTimeMs,
        nodeCount: nodes.length,
        edgeCount: edges.length,
      },
      traceLogs: initialLogs,
    };
  }

  // Susun traceLogs (pastikan iterasi final selalu tercakup)
  const traceLogs = [...initialLogs];
  const lastInitial = traceLogs[traceLogs.length - 1];
  if (!lastInitial || lastInitial.iteration !== goalState.logEntry.iteration) {
    traceLogs.push(goalState.logEntry);
  }

  // Rekonstruksi jalur terdekat dari goalState kembali ke startNode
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
        stepCost: roundCost(step.stepCost, resolvedMetric),
      });
    }
  }

  const playbackFrames = buildStepByStepFrames({
    startNode,
    endNode,
    nodeMap,
    adjacency,
    costMetric: resolvedMetric,
  });

  const totalCost = roundCost(goalState.state.cost, resolvedMetric);

  const endStateMeta = {
    nodeId: endNode.id,
    nodeName: endNode.name,
    cost: totalCost,
    label: endNode.name,
  };

  return {
    success: true,
    costMetric: resolvedMetric,
    startState: startStateMeta,
    endState: endStateMeta,
    route: {
      pathNodeIds,
      pathNodes,
      pathEdges,
      startNodeId: startNode.id,
      endNodeId: endNode.id,
      nodesOnRouteCount: pathNodeIds.length,
      segmentCount: pathEdges.length,
      totalCost,
      totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
      totalDurationMin: Number(totalDurationMin.toFixed(1)),
    },
    metrics: {
      expandedNodes,
      maxQueueSize,
      executionTimeMs,
      nodeCount: nodes.length,
      edgeCount: edges.length,
    },
    traceLogs,
    playbackFrames,
  };
}
