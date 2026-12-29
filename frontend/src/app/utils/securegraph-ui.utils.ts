import type { FindingItem, GraphEdge, GraphNode } from '../models/securegraph.models';

export interface SbomPreviewMetadata {
  bomFormat: string;
  specVersion: string;
  serialNumber?: string;
  rootComponent?: string;
  componentsCount: number;
  dependenciesCount: number;
}

export const MAX_SBOM_BYTES = 15 * 1024 * 1024;

const SUPPORTED_SPEC_VERSIONS = ['1.2', '1.3', '1.4', '1.5', '1.6'];

/** Prefiere el motivo que informa el servidor; status 0 indica que no hubo respuesta. */
export function describeHttpError(error: unknown, fallback: string): string {
  const response = error as { status?: number; error?: { message?: unknown } | null } | null;
  if (response?.status === 0) {
    return 'No hay conexión con el servidor. Verifica que el backend esté activo o cambia a Modo Mock.';
  }
  const message = response?.error?.message;
  return typeof message === 'string' && message.trim() ? message : fallback;
}

export type SbomValidationResult =
  | { valid: true; preview: SbomPreviewMetadata }
  | { valid: false; error: string };

export interface ComparedFinding {
  item: FindingItem;
  currentRank: number;
  otherRank: number;
  rankDelta: number;
}

export function validateCycloneDxContent(
  filename: string,
  rawContent: string
): SbomValidationResult {
  if (!filename.toLowerCase().endsWith('.json')) {
    return {
      valid: false,
      error:
        'Extensión inválida: El archivo debe tener extensión .json y responder al formato CycloneDX.'
    };
  }

  try {
    const content = JSON.parse(rawContent);
    if (!content || typeof content !== 'object' || Array.isArray(content)) {
      return {
        valid: false,
        error: 'El archivo no contiene un objeto JSON válido.'
      };
    }

    const bomFormat = String(content.bomFormat || '').trim().toLowerCase();
    if (bomFormat !== 'cyclonedx') {
      return {
        valid: false,
        error:
          'Estructura incompatible: El archivo no es un SBOM CycloneDX. Debe contener la propiedad "bomFormat": "CycloneDX".'
      };
    }

    const specVersion = String(content.specVersion ?? '');
    if (!SUPPORTED_SPEC_VERSIONS.includes(specVersion)) {
      return {
        valid: false,
        error: `Versión no admitida: el archivo declara specVersion "${specVersion || 'ausente'}" y se admiten las versiones 1.2 a 1.6.`
      };
    }
    if (!content.metadata?.component) {
      return {
        valid: false,
        error:
          'Falta el componente raíz: el SBOM debe incluir "metadata.component" para ubicar el proyecto en el grafo.'
      };
    }
    const components = Array.isArray(content.components) ? content.components : [];
    const dependencies = Array.isArray(content.dependencies) ? content.dependencies : [];
    const rootComponent =
      content.metadata?.component?.name ||
      content.metadata?.component?.['bom-ref'] ||
      undefined;

    return {
      valid: true,
      preview: {
        bomFormat: 'CycloneDX',
        specVersion,
        serialNumber: content.serialNumber,
        rootComponent,
        componentsCount: components.length,
        dependenciesCount: dependencies.reduce(
          (total: number, entry: { dependsOn?: unknown }) =>
            total + (Array.isArray(entry?.dependsOn) ? new Set(entry.dependsOn).size : 0),
          0
        )
      }
    };
  } catch {
    return {
      valid: false,
      error:
        'Error de sintaxis: No se pudo parsear el archivo como JSON válido. Verifica la integridad del archivo.'
    };
  }
}

/** Los puestos se calculan sobre todos los hallazgos; el filtro de severidad solo oculta filas. */
export function computeComparedFindings(
  items: FindingItem[],
  activeCriterion: 'score' | 'cvss',
  severity = ''
): ComparedFinding[] {
  if (items.length === 0) return [];

  const byScore = [...items].sort((a, b) => {
    const diff = b.secureGraphScore - a.secureGraphScore;
    return diff !== 0 ? diff : a.id - b.id;
  });

  const byCvss = [...items].sort((a, b) => {
    const aCvss = a.cvss ?? Number.NEGATIVE_INFINITY;
    const bCvss = b.cvss ?? Number.NEGATIVE_INFINITY;
    const diff = bCvss - aCvss;
    return diff !== 0 ? diff : a.id - b.id;
  });

  const scoreRanks = new Map<number, number>(byScore.map((f, idx) => [f.id, idx + 1]));
  const cvssRanks = new Map<number, number>(byCvss.map((f, idx) => [f.id, idx + 1]));
  const isScore = activeCriterion === 'score';

  return items.map((item, idx) => {
    const currentRank = idx + 1;
    const otherRank = isScore
      ? (cvssRanks.get(item.id) ?? currentRank)
      : (scoreRanks.get(item.id) ?? currentRank);
    return {
      item,
      currentRank,
      otherRank,
      rankDelta: otherRank - currentRank
    };
  }).filter((row) => !severity || row.item.severity === severity);
}

export function filterVulnerablePathsSubgraph(
  allNodes: GraphNode[],
  allEdges: GraphEdge[]
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const reverseAdj = new Map<string, string[]>();
  for (const e of allEdges) {
    const list = reverseAdj.get(e.target) ?? [];
    list.push(e.source);
    reverseAdj.set(e.target, list);
  }

  const keepIds = new Set<string>();
  const queue: string[] = [];
  for (const n of allNodes) {
    if (n.vulnerable) {
      keepIds.add(n.id);
      queue.push(n.id);
    }
  }

  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const parentId of reverseAdj.get(curr) ?? []) {
      if (!keepIds.has(parentId)) {
        keepIds.add(parentId);
        queue.push(parentId);
      }
    }
  }

  return {
    nodes: allNodes.filter((n) => keepIds.has(n.id)),
    edges: allEdges.filter((e) => keepIds.has(e.source) && keepIds.has(e.target))
  };
}

export function computeNodeDepthMap(
  nodes: GraphNode[],
  edges: GraphEdge[]
): Map<string, number> {
  const depths = new Map<string, number>();
  if (nodes.length === 0) return depths;

  const forwardAdj = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const n of nodes) {
    inDegree.set(n.id, 0);
  }
  for (const e of edges) {
    const list = forwardAdj.get(e.source) ?? [];
    list.push(e.target);
    forwardAdj.set(e.source, list);
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  }

  const roots = nodes.filter((n) => n.type === 'MODULE');
  const seeds =
    roots.length > 0 ? roots : nodes.filter((n) => (inDegree.get(n.id) ?? 0) === 0);

  const queue: string[] = [];
  for (const r of seeds) {
    depths.set(r.id, 0);
    queue.push(r.id);
  }

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const currDepth = depths.get(curr) ?? 0;
    for (const next of forwardAdj.get(curr) ?? []) {
      if (!depths.has(next)) {
        depths.set(next, currDepth + 1);
        queue.push(next);
      }
    }
  }

  const maxReached = depths.size > 0 ? Math.max(...depths.values()) : 0;
  for (const n of nodes) {
    if (!depths.has(n.id)) {
      depths.set(n.id, maxReached + 1);
    }
  }

  return depths;
}

export function computeConnectedGraphSets(
  selectedId: string,
  edges: GraphEdge[]
): { nodeIds: Set<string>; edgeKeys: Set<string> } {
  const forwardAdj = new Map<string, GraphEdge[]>();
  const reverseAdj = new Map<string, GraphEdge[]>();

  for (const e of edges) {
    const fList = forwardAdj.get(e.source) ?? [];
    fList.push(e);
    forwardAdj.set(e.source, fList);

    const rList = reverseAdj.get(e.target) ?? [];
    rList.push(e);
    reverseAdj.set(e.target, rList);
  }

  const nodeIds = new Set<string>([selectedId]);
  const edgeKeys = new Set<string>();

  const upQueue = [selectedId];
  const visitedUp = new Set<string>([selectedId]);
  while (upQueue.length > 0) {
    const curr = upQueue.shift()!;
    for (const e of reverseAdj.get(curr) ?? []) {
      edgeKeys.add(`${e.source}->${e.target}`);
      nodeIds.add(e.source);
      if (!visitedUp.has(e.source)) {
        visitedUp.add(e.source);
        upQueue.push(e.source);
      }
    }
  }

  const downQueue = [selectedId];
  const visitedDown = new Set<string>([selectedId]);
  while (downQueue.length > 0) {
    const curr = downQueue.shift()!;
    for (const e of forwardAdj.get(curr) ?? []) {
      edgeKeys.add(`${e.source}->${e.target}`);
      nodeIds.add(e.target);
      if (!visitedDown.has(e.target)) {
        visitedDown.add(e.target);
        downQueue.push(e.target);
      }
    }
  }

  return { nodeIds, edgeKeys };
}

export function computeRootInclusionPath(
  selectedId: string,
  nodes: GraphNode[],
  edges: GraphEdge[],
  depths: Map<string, number>
): GraphNode[] {
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const selected = nodeById.get(selectedId);
  if (!selected) return [];

  const reverseAdj = new Map<string, string[]>();
  for (const e of edges) {
    const list = reverseAdj.get(e.target) ?? [];
    list.push(e.source);
    reverseAdj.set(e.target, list);
  }

  const chain: GraphNode[] = [selected];
  let curr = selectedId;
  const visited = new Set<string>([curr]);

  while (true) {
    const parents = reverseAdj.get(curr) ?? [];
    if (parents.length === 0) break;
    parents.sort((a, b) => (depths.get(a) ?? 999) - (depths.get(b) ?? 999));
    const bestParent = parents.find((p) => !visited.has(p));
    if (!bestParent) break;
    visited.add(bestParent);
    const parentNode = nodeById.get(bestParent);
    if (!parentNode) break;
    chain.unshift(parentNode);
    if (parentNode.type === 'MODULE') break;
    curr = bestParent;
  }

  return chain;
}

export function buildReportExportFilename(analysisId: number, criterion: string): string {
  const cleanCriterion = (criterion || 'score').trim().toLowerCase() === 'cvss' ? 'cvss' : 'score';
  return `securegraph-reporte-analisis-${analysisId}-${cleanCriterion}.json`;
}
