import { MinHeap } from "./minHeap.js";

const INITIAL_TRACE_LIMIT = 50;

/**
 * Mengklasifikasikan edge graph menjadi:
 * - deadEndEdgeIds: jalur buntu (tidak dapat mengarah ke endNodeId / Simpul 2)
 * - deadEndNodeIds: simpul buntu hasil leaf-peeling
 * - validEdgeIds: jalur yang terhubung dalam komponen jalur menuju Simpul 2
 */
export function classifyDeadEndEdges({ nodes, edges, startNodeId, endNodeId }) {
  const remainingAdj = new Map();
  const edgeById = new Map();

  for (const node of nodes ?? []) {
    remainingAdj.set(node.id, new Set());
  }

  for (const edge of edges ?? []) {
    edgeById.set(edge.id, edge);
    if (!remainingAdj.has(edge.from)) remainingAdj.set(edge.from, new Set());
    if (!remainingAdj.has(edge.to)) remainingAdj.set(edge.to, new Set());
    remainingAdj.get(edge.from).add(edge.id);
    remainingAdj.get(edge.to).add(edge.id);
  }

  const deadEndNodeIds = new Set();
  const deadEndEdgeIds = new Set();
  const queue = [];

  for (const [nodeId, incidentEdges] of remainingAdj.entries()) {
    if (nodeId === startNodeId || nodeId === endNodeId) continue;
    if (incidentEdges.size <= 1) {
      queue.push(nodeId);
    }
  }

  while (queue.length > 0) {
    const nodeId = queue.shift();
    if (deadEndNodeIds.has(nodeId)) continue;
    if (nodeId === startNodeId || nodeId === endNodeId) continue;

    deadEndNodeIds.add(nodeId);
    const incident = [...(remainingAdj.get(nodeId) ?? [])];
    for (const edgeId of incident) {
      deadEndEdgeIds.add(edgeId);
      const edge = edgeById.get(edgeId);
      if (!edge) continue;
      const otherId = edge.from === nodeId ? edge.to : edge.from;
      const otherSet = remainingAdj.get(otherId);
      if (otherSet) {
        otherSet.delete(edgeId);
        if (
          otherId !== startNodeId &&
          otherId !== endNodeId &&
          otherSet.size <= 1 &&
          !deadEndNodeIds.has(otherId)
        ) {
          queue.push(otherId);
        }
      }
      remainingAdj.get(nodeId)?.delete(edgeId);
    }
  }

  const validEdgeIds = new Set();
  for (const edge of edges ?? []) {
    if (!deadEndEdgeIds.has(edge.id)) {
      validEdgeIds.add(edge.id);
    }
  }

  return {
    deadEndEdgeIds: [...deadEndEdgeIds],
    deadEndNodeIds: [...deadEndNodeIds],
    validEdgeIds: [...validEdgeIds],
  };
}

/**
 * Menghitung Composite Cost non-negatif untuk edge (u -> v):
 * Cost(u, v) = (w1 * jarak_km) + (w2 * waktu_menit)
 */
export function computeEdgeCost(edge, weights) {
  const distanceKm = Math.max(0, edge.distanceKm ?? 0);
  const durationMin = Math.max(0, edge.durationMin ?? 0);

  const w1 = Math.max(0, weights.w1 ?? 0);
  const w2 = Math.max(0, weights.w2 ?? 0);

  return w1 * distanceKm + w2 * durationMin;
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
  weights,
}) {
  const openQueue = new MinHeap((a, b) => a.cost - b.cost);
  const closedSet = new Set();
  const bestCostByNode = new Map();

  bestCostByNode.set(startNode.id, 0);
  openQueue.push({
    nodeId: startNode.id,
    cost: 0,
    parent: null,
    viaEdgeId: null,
  });

  const isLargeGraph = nodeMap.size > 60;
  const frames = [];
  const touchedEdgesMap = new Map();
  const settledEdgeIds = new Set();
  let iteration = 0;

  while (!openQueue.isEmpty()) {
    const current = openQueue.pop();
    if (closedSet.has(current.nodeId)) continue;

    closedSet.add(current.nodeId);
    if (current.viaEdgeId) {
      settledEdgeIds.add(current.viaEdgeId);
      const prevEntry = touchedEdgesMap.get(current.viaEdgeId);
      if (prevEntry) {
        touchedEdgesMap.set(current.viaEdgeId, {
          ...prevEntry,
          status: "closed",
        });
      }
    }
    iteration += 1;

    const isGoal = current.nodeId === endNode.id;
    const evaluatedNeighbors = [];

    // Saat Goal di-pop dari Min-Heap (Goal Test saat Pop sesuai definisi standar UCS),
    // pada graph jalan raya besar (> 60 simpang) hentikan ekspansi tepat di Goal;
    // pada graph skenario kecil tetap lanjutkan agar jalur memutar ikut tervisualisasi.
    if (!(isGoal && isLargeGraph)) {
      const neighbors = adjacency.get(current.nodeId) ?? [];
      for (const { to, edge } of neighbors) {
        const targetNode = nodeMap.get(to);
        const stepCost = computeEdgeCost(edge, weights);
        const nextCost = current.cost + stepCost;
        const knownBest = bestCostByNode.get(to);

        if (closedSet.has(to)) {
          if (!settledEdgeIds.has(edge.id) && !touchedEdgesMap.has(edge.id)) {
            touchedEdgesMap.set(edge.id, {
              edgeId: edge.id,
              fromId: current.nodeId,
              toId: to,
              status: "rejected",
              cost: Number(nextCost.toFixed(3)),
              isDetour: Boolean(edge.isDetour),
            });
          }
          evaluatedNeighbors.push({
            edgeId: edge.id,
            fromNodeId: current.nodeId,
            toNodeId: to,
            toNodeName: targetNode?.name ?? to,
            stepCost: Number(stepCost.toFixed(3)),
            gOld: knownBest !== undefined ? Number(knownBest.toFixed(3)) : null,
            gNew: Number(nextCost.toFixed(3)),
            nextCost: Number(nextCost.toFixed(3)),
            action: "skip-closed",
            statusText: "Closed List (sudah diekspansi)",
          });
          continue;
        }

        if (knownBest !== undefined && nextCost >= knownBest) {
          if (!settledEdgeIds.has(edge.id) && !touchedEdgesMap.has(edge.id)) {
            touchedEdgesMap.set(edge.id, {
              edgeId: edge.id,
              fromId: current.nodeId,
              toId: to,
              status: "rejected",
              cost: Number(nextCost.toFixed(3)),
              isDetour: Boolean(edge.isDetour),
            });
          }
          evaluatedNeighbors.push({
            edgeId: edge.id,
            fromNodeId: current.nodeId,
            toNodeId: to,
            toNodeName: targetNode?.name ?? to,
            stepCost: Number(stepCost.toFixed(3)),
            gOld: Number(knownBest.toFixed(3)),
            gNew: Number(nextCost.toFixed(3)),
            nextCost: Number(nextCost.toFixed(3)),
            action: "skip-worse",
            statusText: "ditolak (biaya lebih besar)",
          });
          continue;
        }

        touchedEdgesMap.set(edge.id, {
          edgeId: edge.id,
          fromId: current.nodeId,
          toId: to,
          status: "open",
          cost: Number(nextCost.toFixed(3)),
          isDetour: Boolean(edge.isDetour),
        });

        bestCostByNode.set(to, nextCost);
        openQueue.push({
          nodeId: to,
          cost: nextCost,
          parent: current,
          viaEdgeId: edge.id,
        });

        evaluatedNeighbors.push({
          edgeId: edge.id,
          fromNodeId: current.nodeId,
          toNodeId: to,
          toNodeName: targetNode?.name ?? to,
          stepCost: Number(stepCost.toFixed(3)),
          gOld: knownBest !== undefined ? Number(knownBest.toFixed(3)) : null,
          gNew: Number(nextCost.toFixed(3)),
          nextCost: Number(nextCost.toFixed(3)),
          action: "push",
          statusText: "masuk Open List (Min-Heap)",
        });
      }
    }

    const chain = [];
    const edgeChain = [];
    let ptr = current;
    while (ptr) {
      chain.push(ptr.nodeId);
      if (ptr.viaEdgeId) {
        edgeChain.push(ptr.viaEdgeId);
      }
      ptr = ptr.parent;
    }
    chain.reverse();
    edgeChain.reverse();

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
      cost: Number(item.cost.toFixed(4)),
    }));

    const currentNode = nodeMap.get(current.nodeId);
    frames.push({
      iteration,
      nodeId: current.nodeId,
      nodeName: currentNode?.name ?? current.nodeId,
      cumulativeCost: Number(current.cost.toFixed(4)),
      pathNodeIds: chain,
      pathEdgeIds: edgeChain,
      evaluatedNeighbors,
      waveEdges: Array.from(touchedEdgesMap.values()),
      closedNodeIds: Array.from(closedSet),
      openNodeIds: Array.from(seenQueueIds),
      topOpenQueue,
      closedCount: closedSet.size,
      openCount: activeCandidates.length,
      isGoal,
    });

    if (isGoal && isLargeGraph) {
      break;
    }
  }

  // Jika jumlah iterasi sangat besar pada jaringan jalan raya nyata, kompres ke ~120 frame kunci
  // (selalu menyertakan frame awal, sampling merata proses ekspansi Open/Closed, dan frame Goal akhir)
  if (frames.length > 120) {
    const sampled = [frames[0]];
    const step = (frames.length - 1) / 118;
    for (let i = 1; i < 118; i += 1) {
      const idx = Math.round(i * step);
      if (sampled[sampled.length - 1] !== frames[idx]) {
        sampled.push(frames[idx]);
      }
    }
    const lastFrame = frames[frames.length - 1];
    if (sampled[sampled.length - 1] !== lastFrame) {
      sampled.push(lastFrame);
    }
    return sampled;
  }

  return frames;
}

/**
 * Mencari daftar All Simple Paths dari Start ke Goal untuk perbandingan rute kandidat memutar.
 * Dilengkapi batas pengaman otomatis jika jumlah simpul > 10 agar browser tidak berat.
 */
function findAllSimplePaths({
  nodes,
  nodeMap,
  adjacency,
  weights,
  startNodeId,
  endNodeId,
  optimalEdgeIds,
  maxNodes = 10,
  maxPaths = 30,
}) {
  if ((nodes?.length ?? 0) > maxNodes) {
    return {
      skipped: true,
      reason: `Dibatasi otomatis karena jumlah simpul (${nodes.length}) > ${maxNodes}.`,
      paths: [],
    };
  }

  const paths = [];
  const visited = new Set([startNodeId]);
  const nodeChain = [startNodeId];
  const edgeChain = [];

  const dfs = (currentId, accDist, accDur, accCost) => {
    if (paths.length >= maxPaths) return;

    if (currentId === endNodeId) {
      const pathNodes = [...nodeChain];
      const pathEdges = [...edgeChain];
      const edgeIds = pathEdges.map((e) => e.id);
      const isOptimal =
        edgeIds.length === optimalEdgeIds.length &&
        edgeIds.every((id, idx) => id === optimalEdgeIds[idx]);

      paths.push({
        id: `${pathNodes.join(">")}__${edgeIds.join("|")}`,
        pathNodeIds: pathNodes,
        pathEdgeIds: edgeIds,
        pathNames: pathNodes.map((id) => nodeMap.get(id)?.name ?? id),
        totalDistanceKm: Number(accDist.toFixed(2)),
        totalDurationMin: Number(accDur.toFixed(1)),
        totalCost: Number(accCost.toFixed(4)),
        isOptimal,
      });
      return;
    }

    const neighbors = adjacency.get(currentId) ?? [];
    for (const { to, edge } of neighbors) {
      if (visited.has(to)) continue;
      if (paths.length >= maxPaths) break;

      const stepCost = computeEdgeCost(edge, weights);
      visited.add(to);
      nodeChain.push(to);
      edgeChain.push(edge);

      dfs(
        to,
        accDist + Math.max(0, edge.distanceKm ?? 0),
        accDur + Math.max(0, edge.durationMin ?? 0),
        accCost + stepCost,
      );

      edgeChain.pop();
      nodeChain.pop();
      visited.delete(to);
    }
  };

  dfs(startNodeId, 0, 0, 0);
  paths.sort((a, b) => a.totalCost - b.totalCost);

  return {
    skipped: false,
    reason:
      paths.length >= maxPaths
        ? `Menampilkan ${maxPaths} rute kandidat pertama.`
        : null,
    paths,
  };
}

/**
 * Menjalankan Uniform Cost Search (UCS) untuk Pencarian Jalur Terdekat
 * dari 1 titik Start State menuju 1 titik Goal/End State.
 *
 * State      : currentNodeId
 * StartState : startNodeId (cost = 0)
 * GoalTest   : currentNodeId === endNodeId
 */
export function runShortestPathUCS({
  nodes,
  edges,
  weights,
  startNodeId,
  endNodeId,
}) {
  if (!nodes || nodes.length < 2) {
    return {
      success: false,
      error:
        "Tambahkan minimal 2 titik lokasi pada peta untuk mencari jalur terdekat.",
    };
  }

  const startNode = startNodeId
    ? (nodes.find((n) => n.id === startNodeId) ?? null)
    : null;
  const endNode = endNodeId
    ? (nodes.find((n) => n.id === endNodeId) ?? null)
    : null;

  if (!startNode) {
    return {
      success: false,
      error:
        "Titik Start State belum dipilih. Pilih titik awal terlebih dahulu.",
    };
  }

  if (!endNode) {
    return {
      success: false,
      error:
        "Titik Goal State belum dipilih. Pilih titik tujuan terlebih dahulu.",
    };
  }

  if (startNode.id === endNode.id) {
    return {
      success: false,
      error:
        "Titik Start State dan Goal State harus berbeda agar jalur dapat dicari.",
    };
  }

  const weightSum = (weights.w1 ?? 0) + (weights.w2 ?? 0);
  if (weightSum <= 0) {
    return {
      success: false,
      error:
        "Minimal satu bobot Composite Cost (w1 atau w2) harus lebih besar dari 0.",
    };
  }

  if (!edges || edges.length === 0) {
    return {
      success: false,
      error:
        "Graph belum memiliki edge jalur. Hubungkan antar-titik terlebih dahulu.",
    };
  }

  const startTime = performance.now();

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

  const isLargeGraph = nodes.length > 60;
  let maxQueueSize = openQueue.size;
  let expandedNodes = 0;
  let iteration = 0;
  const initialLogs = [];
  const tailLogs = [];
  let goalState = null;

  while (!openQueue.isEmpty()) {
    const current = openQueue.pop();

    // Lewati entri usang yang sudah masuk Closed List dengan biaya lebih rendah
    if (closedSet.has(current.nodeId)) {
      continue;
    }

    closedSet.add(current.nodeId);
    expandedNodes += 1;
    iteration += 1;

    const currentNode = nodeMap.get(current.nodeId);
    const parentNode = current.parent
      ? nodeMap.get(current.parent.nodeId)
      : null;
    const isGoal = current.nodeId === endNode.id;

    const logEntry = {
      iteration,
      nodeId: current.nodeId,
      nodeName: currentNode?.name ?? current.nodeId,
      parentName: parentNode?.name ?? "—",
      cumulativeCost: Number(current.cost.toFixed(4)),
      status: isGoal
        ? "Goal Reached"
        : iteration === 1
          ? "Start / Expanded"
          : "Closed (Expanded)",
    };

    if (initialLogs.length < INITIAL_TRACE_LIMIT) {
      initialLogs.push(logEntry);
    } else {
      tailLogs.push(logEntry);
      if (tailLogs.length > 15) {
        tailLogs.shift();
      }
    }

    if (isGoal && !goalState) {
      goalState = { state: current, logEntry };
      if (isLargeGraph) {
        break;
      }
    }

    // Ekspansi seluruh tetangga dari node saat ini
    const neighbors = adjacency.get(current.nodeId) ?? [];
    for (const { to, edge } of neighbors) {
      if (closedSet.has(to)) {
        continue;
      }

      const stepCost = computeEdgeCost(edge, weights);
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

  // Susun traceLogs (gabungkan 50 iterasi awal + 15 iterasi akhir menuju Goal)
  const traceLogs = [...initialLogs];
  for (const tEntry of tailLogs) {
    if (!traceLogs.some((e) => e.iteration === tEntry.iteration)) {
      traceLogs.push(tEntry);
    }
  }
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
        stepCost: step.stepCost,
      });
    }
  }

  const playbackFrames = buildStepByStepFrames({
    startNode,
    endNode,
    nodeMap,
    adjacency,
    weights,
  });

  const endStateMeta = {
    nodeId: endNode.id,
    nodeName: endNode.name,
    cost: Number(goalState.state.cost.toFixed(4)),
    label: endNode.name,
  };

  const primaryEdgeIds = pathEdges.map((e) => e.edgeId);
  const primarySet = new Set(primaryEdgeIds);
  const { deadEndEdgeIds, deadEndNodeIds, validEdgeIds } = classifyDeadEndEdges(
    {
      nodes,
      edges,
      startNodeId: startNode.id,
      endNodeId: endNode.id,
    },
  );
  const secondaryEdgeIds = validEdgeIds.filter((id) => !primarySet.has(id));
  const candidatePaths = findAllSimplePaths({
    nodes,
    nodeMap,
    adjacency,
    weights,
    startNodeId: startNode.id,
    endNodeId: endNode.id,
    optimalEdgeIds: primaryEdgeIds,
  });

  return {
    success: true,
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
      totalCost: Number(goalState.state.cost.toFixed(4)),
      totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
      totalDurationMin: Number(totalDurationMin.toFixed(1)),
    },
    routeClassification: {
      primaryEdgeIds,
      secondaryEdgeIds,
      deadEndEdgeIds,
      deadEndNodeIds,
    },
    candidatePaths,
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
