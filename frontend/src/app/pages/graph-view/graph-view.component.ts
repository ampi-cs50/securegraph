import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SecureGraphDataService } from '../../services/securegraph-data.service';
import { GraphEdge, GraphNode } from '../../models/securegraph.models';

interface PositionedNode extends GraphNode {
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  highlighted: boolean;
  dimmed: boolean;
  searchMatched: boolean;
}

interface PositionedEdge extends GraphEdge {
  key: string;
  path: string;
  midX: number;
  midY: number;
  stroke: string;
  highlighted: boolean;
  dimmed: boolean;
}

interface DepthColumnHeader {
  depth: number;
  x: number;
  width: number;
  title: string;
}

@Component({
  selector: 'app-graph-view',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="graph-header">
      <div>
        <h2>Grafo de Dependencias y Rutas de Afectación (DAG)</h2>
        <p>
          @if (analysisId() > 0) {
            Análisis #{{ analysisId() }} — Visualización topológica desde el módulo raíz hasta los componentes vulnerables.
          } @else {
            Visualización topológica desde el módulo raíz hasta los componentes vulnerables.
          }
        </p>
      </div>
      <div class="header-actions">
        <a
          routerLink="/dashboard"
          [queryParams]="analysisId() > 0 ? { analysisId: analysisId() } : null"
          class="btn btn-outline"
        >
          Volver al Panel de Hallazgos
        </a>
      </div>
    </div>

    <div class="card controls-bar">
      <div class="control-group">
        <label>Vista del Grafo:</label>
        <button
          type="button"
          class="btn"
          [class.btn-primary]="filterMode() === 'all'"
          [class.btn-outline]="filterMode() !== 'all'"
          (click)="cambiarFiltro('all')"
        >
          Todos los Nodos ({{ nodes().length }})
        </button>
        <button
          type="button"
          class="btn"
          [class.btn-primary]="filterMode() === 'vulnerable-paths'"
          [class.btn-outline]="filterMode() !== 'vulnerable-paths'"
          (click)="cambiarFiltro('vulnerable-paths')"
        >
          Solo Rutas Vulnerables ({{ vulnerableCount() }})
        </button>
      </div>

      <div class="control-group">
        <input
          type="search"
          class="search-input"
          placeholder="Buscar componente (ej: log4j, yaml)..."
          [ngModel]="searchQuery()"
          (ngModelChange)="onSearchChange($event)"
        />
        @if (selectedNode()) {
          <button type="button" class="btn btn-outline btn-sm" (click)="limpiarSeleccion()">
            Ver Grafo Completo
          </button>
        }
      </div>
    </div>

    <div class="legend-bar">
      <span class="legend-item"><i class="dot root"></i> Módulo Raíz</span>
      <span class="legend-item"><i class="dot safe"></i> Dependencia Segura</span>
      <span class="legend-item"><i class="dot critical"></i> Vulnerable (CRITICAL)</span>
      <span class="legend-item"><i class="dot high"></i> Vulnerable (HIGH)</span>
      <span class="legend-item"><i class="dot medium"></i> Vulnerable (MEDIUM / LOW)</span>
      <span class="legend-item"><i class="line-sample direct"></i> Relación DIRECT</span>
      <span class="legend-item"><i class="line-sample transitive"></i> Relación TRANSITIVE</span>
    </div>

    @if (loading()) {
      <div class="card state-box">Cargando grafo de dependencias...</div>
    } @else if (noAnalysisAvailable()) {
      <div class="card state-box">
        <p>Aún no hay análisis registrados para renderizar el grafo. Importa un archivo SBOM CycloneDX primero.</p>
        <a routerLink="/carga-sbom" class="btn btn-primary">Importar SBOM CycloneDX</a>
      </div>
    } @else if (errorMessage()) {
      <div class="card state-box state-error">
        <p>{{ errorMessage() }}</p>
        <button class="btn btn-outline" (click)="cargarGrafo()">Reintentar</button>
      </div>
    } @else if (visibleNodes().length === 0) {
      <div class="card state-box">
        <p>No se detectaron rutas con vulnerabilidades conocidas en este análisis.</p>
        <button class="btn btn-outline" (click)="cambiarFiltro('all')">Mostrar todos los componentes</button>
      </div>
    } @else {
      <div class="graph-layout">
        <section class="card canvas-box">
          <svg
            [attr.viewBox]="'0 0 ' + svgDimensions().width + ' ' + svgDimensions().height"
            class="dag-svg"
            (click)="onCanvasBackgroundClick($event)"
          >
            <defs>
              <marker id="arrow-default" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b" />
              </marker>
              <marker id="arrow-active" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#38bdf8" />
              </marker>
            </defs>

            @for (col of columnHeaders(); track col.depth) {
              <g class="col-header">
                <rect
                  [attr.x]="col.x"
                  y="10"
                  [attr.width]="col.width"
                  height="24"
                  rx="6"
                  fill="#111827"
                  stroke="#1e293b"
                />
                <text
                  [attr.x]="col.x + col.width / 2"
                  y="26"
                  text-anchor="middle"
                  fill="#94a3b8"
                  font-size="10.5"
                  font-weight="600"
                >
                  {{ col.title }}
                </text>
              </g>
            }

            @for (edge of positionedEdges(); track edge.key) {
              <g [attr.opacity]="edge.dimmed ? '0.18' : '1'">
                <path
                  [attr.d]="edge.path"
                  fill="none"
                  [attr.stroke]="edge.highlighted ? '#38bdf8' : edge.stroke"
                  [attr.stroke-width]="edge.highlighted ? '3' : (edge.relation === 'DIRECT' ? '2.2' : '1.8')"
                  [attr.stroke-dasharray]="edge.relation === 'TRANSITIVE' ? '6,4' : null"
                  [attr.marker-end]="edge.highlighted ? 'url(#arrow-active)' : 'url(#arrow-default)'"
                />
                <text
                  [attr.x]="edge.midX"
                  [attr.y]="edge.midY"
                  [attr.fill]="edge.highlighted ? '#e0f2fe' : '#94a3b8'"
                  font-size="9.5"
                  font-weight="600"
                  text-anchor="middle"
                >
                  {{ edge.relation }}
                </text>
              </g>
            }

            @for (node of positionedNodes(); track node.id) {
              <g
                class="node-group"
                [attr.opacity]="node.dimmed ? '0.22' : '1'"
                (click)="seleccionarNodo(node.id, $event)"
              >
                @if (node.searchMatched) {
                  <rect
                    [attr.x]="node.x - 4"
                    [attr.y]="node.y - 4"
                    [attr.width]="node.width + 8"
                    [attr.height]="node.height + 8"
                    rx="12"
                    fill="none"
                    stroke="#38bdf8"
                    stroke-width="2"
                    stroke-dasharray="4,3"
                  />
                }
                <rect
                  [attr.x]="node.x"
                  [attr.y]="node.y"
                  [attr.width]="node.width"
                  [attr.height]="node.height"
                  rx="10"
                  [attr.fill]="getNodeFill(node)"
                  [attr.stroke]="selectedNode()?.id === node.id ? '#f8fafc' : (node.highlighted ? '#38bdf8' : getNodeStroke(node))"
                  [attr.stroke-width]="selectedNode()?.id === node.id ? '3' : (node.highlighted ? '2.5' : '2')"
                />
                <text
                  [attr.x]="node.x + node.width / 2"
                  [attr.y]="node.y + 25"
                  text-anchor="middle"
                  fill="#f8fafc"
                  font-size="11"
                  font-weight="bold"
                >
                  {{ formatNodeTitle(node.label) }}
                </text>
                <text
                  [attr.x]="node.x + node.width / 2"
                  [attr.y]="node.y + 43"
                  text-anchor="middle"
                  fill="#cbd5e1"
                  font-size="9.5"
                >
                  {{ formatNodeSubtitle(node) }}
                </text>
              </g>
            }
          </svg>
        </section>

        <aside class="card inspector">
          <h3>Inspector de Topología</h3>
          @if (selectedNode(); as n) {
            <div class="node-detail">
              <div class="inspector-title">
                <strong>{{ n.label }}</strong>
                <span class="badge" [ngClass]="getSeverityBadgeClass(n)">
                  {{ n.type === 'MODULE' ? 'ROOT MODULE' : (n.vulnerable ? (n.severity || 'VULNERABLE') : 'SEGURA') }}
                </span>
              </div>

              <p>
                <strong>Nivel Topológico:</strong>
                @if (selectedNodeDepth() === 0) {
                  Nivel 0 (Módulo Raíz)
                } @else if (selectedNodeDepth() === 1) {
                  Nivel 1 (Dependencia Directa)
                } @else {
                  Nivel {{ selectedNodeDepth() }} (Dependencia Transitiva)
                }
              </p>
              <p><strong>Referencia SBOM:</strong> <code class="bom-code">{{ n.id }}</code></p>
              <p>
                <strong>Estado:</strong>
                {{ n.vulnerable ? 'Componente con vulnerabilidades (' + n.severity + ')' : 'Sin vulnerabilidades conocidas' }}
              </p>
            </div>

            @if (rootPathNodes().length > 1) {
              <hr />
              <h4>Ruta de Inclusión desde la Raíz</h4>
              <div class="path-chain">
                @for (step of rootPathNodes(); track step.id; let last = $last) {
                  <button
                    type="button"
                    class="path-step"
                    [class.path-step-active]="step.id === n.id"
                    (click)="seleccionarNodo(step.id)"
                  >
                    {{ formatNodeTitle(step.label) }}
                  </button>
                  @if (!last) {
                    <span class="path-arrow">&rarr;</span>
                  }
                }
              </div>
            }

            <hr />
            <h4>Conexiones Directas del Nodo</h4>
            <div class="connections-group">
              <span class="conn-label">Requerido por ({{ incomingNodes().length }}):</span>
              @if (incomingNodes().length === 0) {
                <small class="muted">Nodo origen (sin padres en el grafo)</small>
              } @else {
                <div class="chip-list">
                  @for (parent of incomingNodes(); track parent.id) {
                    <button type="button" class="node-chip" (click)="seleccionarNodo(parent.id)">
                      {{ formatNodeTitle(parent.label) }}
                    </button>
                  }
                </div>
              }
            </div>

            <div class="connections-group">
              <span class="conn-label">Introduce dependencias ({{ outgoingNodes().length }}):</span>
              @if (outgoingNodes().length === 0) {
                <small class="muted">Nodo hoja (no arrastra dependencias adicionales)</small>
              } @else {
                <div class="chip-list">
                  @for (child of outgoingNodes(); track child.id) {
                    <button type="button" class="node-chip" (click)="seleccionarNodo(child.id)">
                      {{ formatNodeTitle(child.label) }}
                    </button>
                  }
                </div>
              }
            </div>
          } @else {
            <p class="empty-inspector">
              Haz clic en cualquier nodo del lienzo SVG para resaltar su ruta de inclusión desde la raíz e inspeccionar sus dependencias entrantes y salientes.
            </p>
          }

          <hr />
          <h4>Resumen Topológico</h4>
          <ul class="summary-list">
            <li><strong>Nodos visibles:</strong> {{ visibleNodes().length }} de {{ nodes().length }}</li>
            <li><strong>Aristas visibles:</strong> {{ visibleEdges().length }} de {{ edges().length }}</li>
            <li><strong>Componentes vulnerables:</strong> {{ vulnerableCount() }}</li>
          </ul>
        </aside>
      </div>
    }
  `,
  styles: [`
    .graph-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 1.25rem;
      flex-wrap: wrap;
      gap: 0.75rem;
    }
    .graph-header p {
      color: var(--text-secondary);
      font-size: 0.9rem;
    }
    .header-actions {
      display: flex;
      gap: 0.75rem;
    }
    .controls-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.75rem;
      margin-bottom: 1rem;
    }
    .control-group {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.65rem;
      font-size: 0.85rem;
    }
    .search-input {
      background: #0f172a;
      color: var(--text-primary);
      border: 0.0625rem solid var(--border-color);
      border-radius: 0.375rem;
      padding: 0.45rem 0.75rem;
      font-family: inherit;
      font-size: 0.85rem;
      min-width: 15.5rem;
    }
    .search-input:focus {
      outline: none;
      border-color: var(--accent);
    }
    .btn-sm {
      padding: 0.42rem 0.75rem;
      font-size: 0.8rem;
    }
    .legend-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 1rem;
      font-size: 0.78rem;
      color: var(--text-secondary);
      margin-bottom: 1rem;
      padding: 0.5rem 0.75rem;
      border-radius: 0.375rem;
      background: rgba(15, 23, 42, 0.65);
      border: 0.0625rem solid var(--border-color);
    }
    .legend-item {
      display: flex;
      align-items: center;
      gap: 0.4rem;
    }
    .dot {
      width: 0.625rem;
      height: 0.625rem;
      border-radius: 50%;
      display: inline-block;
    }
    .dot.root { background: #38bdf8; }
    .dot.safe { background: #64748b; }
    .dot.critical { background: #ef4444; }
    .dot.high { background: #f97316; }
    .dot.medium { background: #eab308; }
    .line-sample {
      display: inline-block;
      width: 1.35rem;
      height: 0;
      border-top: 0.125rem solid #94a3b8;
    }
    .line-sample.transitive {
      border-top-style: dashed;
    }
    .graph-layout {
      display: grid;
      grid-template-columns: 1fr 21.5rem;
      gap: 1.25rem;
      align-items: start;
    }
    .canvas-box {
      background: #0b1120;
      overflow-x: auto;
      padding: 1rem;
    }
    .dag-svg {
      width: 100%;
      min-width: 44rem;
      height: auto;
      display: block;
    }
    .node-group {
      cursor: pointer;
      transition: opacity 0.18s ease;
    }
    .inspector h3, .inspector h4 {
      margin-bottom: 0.65rem;
    }
    .inspector h4 {
      font-size: 0.85rem;
      color: var(--text-secondary);
      text-transform: uppercase;
      letter-spacing: 0.03rem;
    }
    .inspector-title {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.5rem;
      flex-wrap: wrap;
      margin-bottom: 0.65rem;
    }
    .node-detail p {
      font-size: 0.84rem;
      margin-bottom: 0.45rem;
      word-break: break-word;
    }
    .bom-code {
      font-size: 0.74rem;
      background: #0f172a;
      padding: 0.12rem 0.35rem;
      border-radius: 0.25rem;
      color: #cbd5e1;
    }
    .path-chain {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.35rem;
    }
    .path-step {
      background: #0f172a;
      color: #cbd5e1;
      border: 0.0625rem solid var(--border-color);
      border-radius: 0.3125rem;
      padding: 0.25rem 0.5rem;
      font-size: 0.75rem;
      font-family: inherit;
      cursor: pointer;
    }
    .path-step:hover {
      border-color: var(--accent);
      color: var(--accent);
    }
    .path-step-active {
      border-color: var(--accent);
      background: rgba(56, 189, 248, 0.16);
      color: #f8fafc;
      font-weight: 600;
    }
    .path-arrow {
      color: var(--accent);
      font-size: 0.8rem;
      font-weight: 700;
    }
    .connections-group {
      margin-bottom: 0.75rem;
    }
    .conn-label {
      display: block;
      font-size: 0.78rem;
      color: var(--text-secondary);
      margin-bottom: 0.35rem;
    }
    .chip-list {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
    }
    .node-chip {
      background: #0f172a;
      color: var(--text-primary);
      border: 0.0625rem solid var(--border-color);
      border-radius: 0.3125rem;
      padding: 0.25rem 0.55rem;
      font-size: 0.76rem;
      font-family: inherit;
      cursor: pointer;
      transition: border-color 0.15s ease;
    }
    .node-chip:hover {
      border-color: var(--accent);
      color: var(--accent);
    }
    .muted {
      color: var(--text-secondary);
      font-size: 0.76rem;
    }
    .empty-inspector {
      font-size: 0.84rem;
      color: var(--text-secondary);
      line-height: 1.45;
    }
    hr {
      border: 0;
      border-top: 0.0625rem solid var(--border-color);
      margin: 0.9rem 0;
    }
    .summary-list {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
      font-size: 0.82rem;
      color: #cbd5e1;
    }
    .state-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.75rem;
      padding: 2rem 1.5rem;
      text-align: center;
      color: var(--text-secondary);
      font-size: 0.9rem;
    }
    .state-error {
      border-color: var(--critical);
      color: #fca5a5;
    }
    @media (max-width: 68rem) {
      .graph-layout {
        grid-template-columns: 1fr;
      }
    }
    @media (max-width: 40rem) {
      .search-input {
        min-width: 100%;
      }
    }
  `]
})
export class GraphViewComponent implements OnInit {
  private readonly dataService = inject(SecureGraphDataService);
  private readonly route = inject(ActivatedRoute);

  readonly analysisId = signal<number>(42);
  readonly nodes = signal<GraphNode[]>([]);
  readonly edges = signal<GraphEdge[]>([]);
  readonly selectedNodeId = signal<string | null>(null);
  readonly filterMode = signal<'all' | 'vulnerable-paths'>('all');
  readonly searchQuery = signal<string>('');
  readonly loading = signal<boolean>(false);
  readonly noAnalysisAvailable = signal<boolean>(false);
  readonly errorMessage = signal<string>('');

  readonly vulnerableCount = computed(
    () => this.nodes().filter((n) => n.vulnerable).length
  );

  readonly selectedNode = computed<GraphNode | null>(() => {
    const id = this.selectedNodeId();
    if (!id) return null;
    return this.visibleNodes().find((n) => n.id === id) ?? null;
  });

  readonly visibleSubgraph = computed<{ nodes: GraphNode[]; edges: GraphEdge[] }>(() => {
    const allNodes = this.nodes();
    const allEdges = this.edges();
    if (this.filterMode() === 'all') {
      return { nodes: allNodes, edges: allEdges };
    }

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
  });

  readonly visibleNodes = computed(() => this.visibleSubgraph().nodes);
  readonly visibleEdges = computed(() => this.visibleSubgraph().edges);

  readonly nodeDepthMap = computed<Map<string, number>>(() => {
    const vNodes = this.visibleNodes();
    const vEdges = this.visibleEdges();
    const depths = new Map<string, number>();
    if (vNodes.length === 0) return depths;

    const forwardAdj = new Map<string, string[]>();
    const inDegree = new Map<string, number>();
    for (const n of vNodes) {
      inDegree.set(n.id, 0);
    }
    for (const e of vEdges) {
      const list = forwardAdj.get(e.source) ?? [];
      list.push(e.target);
      forwardAdj.set(e.source, list);
      inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
    }

    const roots = vNodes.filter((n) => n.type === 'MODULE');
    const seeds = roots.length > 0 ? roots : vNodes.filter((n) => (inDegree.get(n.id) ?? 0) === 0);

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
    for (const n of vNodes) {
      if (!depths.has(n.id)) {
        depths.set(n.id, maxReached + 1);
      }
    }

    return depths;
  });

  readonly connectedGraphSets = computed<{ nodeIds: Set<string>; edgeKeys: Set<string> } | null>(() => {
    const sel = this.selectedNode();
    if (!sel) return null;

    const vEdges = this.visibleEdges();
    const forwardAdj = new Map<string, GraphEdge[]>();
    const reverseAdj = new Map<string, GraphEdge[]>();

    for (const e of vEdges) {
      const fList = forwardAdj.get(e.source) ?? [];
      fList.push(e);
      forwardAdj.set(e.source, fList);

      const rList = reverseAdj.get(e.target) ?? [];
      rList.push(e);
      reverseAdj.set(e.target, rList);
    }

    const nodeIds = new Set<string>([sel.id]);
    const edgeKeys = new Set<string>();

    // Ancestors (towards root)
    const upQueue = [sel.id];
    const visitedUp = new Set<string>([sel.id]);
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

    // Descendants (pulled dependencies)
    const downQueue = [sel.id];
    const visitedDown = new Set<string>([sel.id]);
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
  });

  private readonly colWidth = 172;
  private readonly colGap = 96;
  private readonly padX = 28;
  private readonly topOffset = 52;
  private readonly nodeHeight = 60;
  private readonly rowGap = 24;

  readonly svgDimensions = computed<{ width: number; height: number; maxDepth: number }>(() => {
    const vNodes = this.visibleNodes();
    const depths = this.nodeDepthMap();
    if (vNodes.length === 0) {
      return { width: 820, height: 380, maxDepth: 0 };
    }

    const countsByDepth = new Map<number, number>();
    let maxDepth = 0;
    for (const n of vNodes) {
      const d = depths.get(n.id) ?? 0;
      if (d > maxDepth) maxDepth = d;
      countsByDepth.set(d, (countsByDepth.get(d) ?? 0) + 1);
    }

    const numCols = maxDepth + 1;
    const maxRows = Math.max(1, ...countsByDepth.values());
    const width = Math.max(
      820,
      this.padX * 2 + numCols * this.colWidth + Math.max(0, numCols - 1) * this.colGap
    );
    const height = Math.max(
      390,
      this.topOffset + 32 + maxRows * this.nodeHeight + Math.max(0, maxRows - 1) * this.rowGap
    );

    return { width, height, maxDepth };
  });

  readonly columnHeaders = computed<DepthColumnHeader[]>(() => {
    const { maxDepth } = this.svgDimensions();
    const headers: DepthColumnHeader[] = [];
    for (let d = 0; d <= maxDepth; d++) {
      const title =
        d === 0
          ? 'Nivel 0 · Módulo Raíz'
          : d === 1
            ? 'Nivel 1 · Directas'
            : `Nivel ${d} · Transitivas`;
      headers.push({
        depth: d,
        x: this.padX + d * (this.colWidth + this.colGap),
        width: this.colWidth,
        title
      });
    }
    return headers;
  });

  readonly positionedNodes = computed<PositionedNode[]>(() => {
    const vNodes = this.visibleNodes();
    const depths = this.nodeDepthMap();
    const connected = this.connectedGraphSets();
    const { height } = this.svgDimensions();
    const query = this.searchQuery().trim().toLowerCase();

    const grouped = new Map<number, GraphNode[]>();
    for (const n of vNodes) {
      const d = depths.get(n.id) ?? 0;
      const list = grouped.get(d) ?? [];
      list.push(n);
      grouped.set(d, list);
    }

    const usableHeight = height - this.topOffset - 20;
    const result: PositionedNode[] = [];

    for (const [depth, colNodes] of grouped.entries()) {
      const x = this.padX + depth * (this.colWidth + this.colGap);
      const count = colNodes.length;
      const totalColumnStack = count * this.nodeHeight + Math.max(0, count - 1) * this.rowGap;
      const startY = this.topOffset + Math.max(8, Math.round((usableHeight - totalColumnStack) / 2));

      colNodes.forEach((node, idx) => {
        const y = startY + idx * (this.nodeHeight + this.rowGap);
        const inConnected = connected ? connected.nodeIds.has(node.id) : false;
        const searchMatched =
          query.length > 0 &&
          (node.label.toLowerCase().includes(query) || node.id.toLowerCase().includes(query));

        result.push({
          ...node,
          x,
          y,
          width: this.colWidth,
          height: this.nodeHeight,
          depth,
          highlighted: inConnected,
          dimmed: connected !== null && !inConnected,
          searchMatched
        });
      });
    }

    return result;
  });

  readonly positionedEdges = computed<PositionedEdge[]>(() => {
    const nodeMap = new Map(this.positionedNodes().map((n) => [n.id, n]));
    const connected = this.connectedGraphSets();

    return this.visibleEdges()
      .map((edge) => {
        const sourceNode = nodeMap.get(edge.source);
        const targetNode = nodeMap.get(edge.target);
        if (!sourceNode || !targetNode) return null;

        const x1 = sourceNode.x + sourceNode.width;
        const y1 = sourceNode.y + sourceNode.height / 2;
        const x2 = targetNode.x;
        const y2 = targetNode.y + targetNode.height / 2;
        const dx = Math.max(40, Math.abs(x2 - x1) * 0.45);
        const path = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

        const key = `${edge.source}->${edge.target}`;
        const inConnected = connected ? connected.edgeKeys.has(key) : false;

        return {
          ...edge,
          key,
          path,
          midX: Math.round((x1 + x2) / 2),
          midY: Math.round((y1 + y2) / 2 - 7),
          stroke: this.getNodeStroke(targetNode),
          highlighted: inConnected,
          dimmed: connected !== null && !inConnected
        };
      })
      .filter((e): e is PositionedEdge => e !== null);
  });

  readonly selectedNodeDepth = computed<number>(() => {
    const sel = this.selectedNode();
    if (!sel) return 0;
    return this.nodeDepthMap().get(sel.id) ?? 0;
  });

  readonly rootPathNodes = computed<GraphNode[]>(() => {
    const sel = this.selectedNode();
    if (!sel) return [];

    const vNodes = this.visibleNodes();
    const nodeById = new Map(vNodes.map((n) => [n.id, n]));
    const depths = this.nodeDepthMap();
    const reverseAdj = new Map<string, string[]>();
    for (const e of this.visibleEdges()) {
      const list = reverseAdj.get(e.target) ?? [];
      list.push(e.source);
      reverseAdj.set(e.target, list);
    }

    const chain: GraphNode[] = [sel];
    let curr = sel.id;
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
  });

  readonly incomingNodes = computed<GraphNode[]>(() => {
    const sel = this.selectedNode();
    if (!sel) return [];
    const nodeById = new Map(this.visibleNodes().map((n) => [n.id, n]));
    return this.visibleEdges()
      .filter((e) => e.target === sel.id)
      .map((e) => nodeById.get(e.source))
      .filter((n): n is GraphNode => n !== undefined);
  });

  readonly outgoingNodes = computed<GraphNode[]>(() => {
    const sel = this.selectedNode();
    if (!sel) return [];
    const nodeById = new Map(this.visibleNodes().map((n) => [n.id, n]));
    return this.visibleEdges()
      .filter((e) => e.source === sel.id)
      .map((e) => nodeById.get(e.target))
      .filter((n): n is GraphNode => n !== undefined);
  });

  ngOnInit(): void {
    const queryAnalysisId = Number(this.route.snapshot.queryParamMap.get('analysisId'));
    if (queryAnalysisId > 0) {
      this.analysisId.set(queryAnalysisId);
      this.cargarGrafo();
      return;
    }

    this.loading.set(true);
    this.dataService.resolveLatestAnalysisId().subscribe({
      next: (resolvedId) => {
        if (resolvedId === null) {
          this.analysisId.set(0);
          this.loading.set(false);
          this.noAnalysisAvailable.set(true);
          return;
        }
        this.analysisId.set(resolvedId);
        this.cargarGrafo();
      },
      error: () => {
        this.loading.set(false);
        this.errorMessage.set(
          'No se pudo obtener el grafo de dependencias. Verifica que el backend esté activo o cambia a Modo Mock.'
        );
      }
    });
  }

  cargarGrafo(): void {
    const id = this.analysisId();
    if (id <= 0) return;

    this.loading.set(true);
    this.noAnalysisAvailable.set(false);
    this.errorMessage.set('');

    this.dataService.getGrafo(id).subscribe({
      next: (graph) => {
        this.nodes.set(graph.nodes);
        this.edges.set(graph.edges);
        const firstVuln = graph.nodes.find((n) => n.vulnerable);
        this.selectedNodeId.set(firstVuln?.id ?? graph.nodes[0]?.id ?? null);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.errorMessage.set(
          'No se pudo obtener el grafo de dependencias. Verifica que el backend esté activo o cambia a Modo Mock.'
        );
      }
    });
  }

  seleccionarNodo(nodeId: string, event?: MouseEvent): void {
    event?.stopPropagation();
    this.selectedNodeId.set(nodeId);
  }

  limpiarSeleccion(): void {
    this.selectedNodeId.set(null);
  }

  onCanvasBackgroundClick(event: MouseEvent): void {
    if ((event.target as Element)?.tagName?.toLowerCase() === 'svg') {
      this.selectedNodeId.set(null);
    }
  }

  cambiarFiltro(modo: 'all' | 'vulnerable-paths'): void {
    this.filterMode.set(modo);
  }

  onSearchChange(term: string): void {
    this.searchQuery.set(term);
    const clean = term.trim().toLowerCase();
    if (!clean) return;
    const match = this.visibleNodes().find(
      (n) => n.label.toLowerCase().includes(clean) || n.id.toLowerCase().includes(clean)
    );
    if (match) {
      this.selectedNodeId.set(match.id);
    }
  }

  getSeverityBadgeClass(node: GraphNode): string {
    if (node.type === 'MODULE') return 'badge-none';
    if (!node.vulnerable) return 'badge-low';
    return 'badge-' + (node.severity ?? 'unknown').toLowerCase();
  }

  getNodeFill(node: GraphNode): string {
    if (node.type === 'MODULE') return '#0284c7';
    if (!node.vulnerable) return '#1e293b';
    switch (node.severity) {
      case 'CRITICAL':
        return '#450a0a';
      case 'HIGH':
        return '#431407';
      case 'MEDIUM':
        return '#422006';
      case 'LOW':
        return '#052e16';
      default:
        return '#334155';
    }
  }

  getNodeStroke(node: GraphNode): string {
    if (node.type === 'MODULE') return '#38bdf8';
    if (!node.vulnerable) return '#475569';
    switch (node.severity) {
      case 'CRITICAL':
        return '#ef4444';
      case 'HIGH':
        return '#f97316';
      case 'MEDIUM':
        return '#eab308';
      case 'LOW':
        return '#22c55e';
      default:
        return '#94a3b8';
    }
  }

  formatNodeTitle(label: string): string {
    const clean = label.replace(' (Root)', '');
    return clean.length > 22 ? clean.slice(0, 20) + '...' : clean;
  }

  formatNodeSubtitle(node: GraphNode): string {
    if (node.type === 'MODULE') return 'MODULE (Root)';
    return node.vulnerable ? `${node.severity} (Vulnerable)` : 'Sin hallazgos';
  }
}
