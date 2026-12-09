export interface LinkEdge {
  from: string;
  to: string;
  anchorText: string;
}

export interface LinkGraphAuditResult {
  totalNodes: number;
  reachableFromRoot: number;
  orphanUrls: string[];
  maxDepth: number;
  depthDistribution: Record<number, number>;
  excessiveDepthUrls: string[];
  anchorDiversity: {
    totalEdges: number;
    uniqueAnchors: number;
    repeatedExactMatchAnchors: Array<{ anchorText: string; count: number; targetCount: number }>;
  };
}

export function auditHtmlLinkGraph(input: {
  allPublishedUrls: readonly string[];
  edges: readonly LinkEdge[];
  rootPath?: string;
  maxAllowedDepth?: number;
}): LinkGraphAuditResult {
  const root = input.rootPath ?? '/';
  const maxAllowedDepth = input.maxAllowedDepth ?? 4;
  const nodeSet = new Set(input.allPublishedUrls);
  nodeSet.add(root);

  const adjacency = new Map<string, Set<string>>();
  for (const edge of input.edges) {
    if (!nodeSet.has(edge.from) || !nodeSet.has(edge.to)) continue;
    const neighbors = adjacency.get(edge.from) ?? new Set<string>();
    neighbors.add(edge.to);
    adjacency.set(edge.from, neighbors);
  }

  const depths = new Map<string, number>();
  depths.set(root, 0);
  const queue: string[] = [root];

  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    if (!current) continue;
    const currentDepth = depths.get(current) ?? 0;
    const neighbors = adjacency.get(current);
    if (!neighbors) continue;

    for (const next of neighbors) {
      if (!depths.has(next)) {
        depths.set(next, currentDepth + 1);
        queue.push(next);
      }
    }
  }

  const orphanUrls: string[] = [];
  const excessiveDepthUrls: string[] = [];
  const depthDistribution: Record<number, number> = {};
  let maxDepth = 0;

  for (const url of nodeSet) {
    const depth = depths.get(url);
    if (depth === undefined) {
      orphanUrls.push(url);
    } else {
      maxDepth = Math.max(maxDepth, depth);
      depthDistribution[depth] = (depthDistribution[depth] ?? 0) + 1;
      if (depth > maxAllowedDepth) {
        excessiveDepthUrls.push(url);
      }
    }
  }

  const anchorStats = new Map<string, { count: number; targets: Set<string> }>();
  for (const edge of input.edges) {
    const normalizedAnchor = edge.anchorText.trim().toLowerCase();
    if (!normalizedAnchor) continue;
    const entry = anchorStats.get(normalizedAnchor) ?? { count: 0, targets: new Set<string>() };
    entry.count += 1;
    entry.targets.add(edge.to);
    anchorStats.set(normalizedAnchor, entry);
  }

  const repeatedExactMatchAnchors = [...anchorStats.entries()]
    .filter(([, stats]) => stats.count >= 5 && stats.targets.size >= 3)
    .map(([anchorText, stats]) => ({
      anchorText,
      count: stats.count,
      targetCount: stats.targets.size,
    }))
    .sort((a, b) => b.count - a.count || a.anchorText.localeCompare(b.anchorText));

  return {
    totalNodes: nodeSet.size,
    reachableFromRoot: depths.size,
    orphanUrls: orphanUrls.sort(),
    maxDepth,
    depthDistribution,
    excessiveDepthUrls: excessiveDepthUrls.sort(),
    anchorDiversity: {
      totalEdges: input.edges.length,
      uniqueAnchors: anchorStats.size,
      repeatedExactMatchAnchors,
    },
  };
}
