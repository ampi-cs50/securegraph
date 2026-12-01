import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SecureGraphDataService } from '../../services/securegraph-data.service';
import { AnalysisSummary, FindingItem, ReportResponse } from '../../models/securegraph.models';

interface ComparedFinding {
  item: FindingItem;
  currentRank: number;
  otherRank: number;
  rankDelta: number;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="dashboard-header">
      <div>
        <h2>Panel de Consulta y Priorización Explicable</h2>
        <p>
          @if (analysisId > 0) {
            Análisis #{{ analysisId }} — Comparación entre SecureGraph Score y Severidad CVSS estándar
          } @else {
            Comparación entre SecureGraph Score y Severidad CVSS estándar
          }
        </p>
      </div>
      <div class="header-actions">
        <a
          routerLink="/grafo"
          [queryParams]="analysisId > 0 ? { analysisId: analysisId } : null"
          class="btn btn-outline"
        >
          Explorar en Grafo
        </a>
        <button
          type="button"
          class="btn btn-primary"
          [disabled]="analysisId <= 0 || loading() || exporting()"
          (click)="exportarReporteJson()"
        >
          {{ exporting() ? 'Generando Informe JSON...' : 'Exportar Informe JSON' }}
        </button>
      </div>
    </div>

    @if (exportError()) {
      <div class="export-alert export-alert-error">
        <span>{{ exportError() }}</span>
        <button type="button" class="btn btn-outline btn-clear" (click)="exportError.set('')">
          Cerrar
        </button>
      </div>
    }

    @if (lastExportedReport(); as exported) {
      <div class="export-alert export-alert-success">
        <div class="export-alert-info">
          <strong>Informe técnico exportado:</strong>
          <code>{{ exported.filename }}</code>
          <span class="export-meta">
            Proyecto: <strong>{{ exported.report.projectName }}</strong> ·
            Formato: {{ exported.report.sbomFormat }} ·
            Criterio: <strong>{{ exported.report.orderingCriterion.toUpperCase() }}</strong> ·
            Hallazgos: {{ exported.report.findings.length }}
          </span>
        </div>
        <div class="export-alert-actions">
          <button
            type="button"
            class="btn btn-outline btn-clear"
            (click)="showReportPreview.set(!showReportPreview())"
          >
            {{ showReportPreview() ? 'Ocultar JSON' : 'Previsualizar JSON' }}
          </button>
          <button type="button" class="btn btn-outline btn-clear" (click)="cerrarAvisoExportacion()">
            Cerrar
          </button>
        </div>
      </div>

      @if (showReportPreview()) {
        <div class="card json-preview-card">
          <div class="json-preview-header">
            <span>Vista previa consolidada — <code>GET /api/analisis/{{ analysisId }}/reporte?orden={{ exported.report.orderingCriterion }}</code></span>
            <button type="button" class="btn btn-outline btn-clear" (click)="copiarReportePortapapeles()">
              {{ copiedJson() ? 'Copiado' : 'Copiar JSON' }}
            </button>
          </div>
          <pre class="json-preview-pre"><code>{{ exported.formattedJson }}</code></pre>
        </div>
      }
    }

    @if (summary(); as s) {
      <div class="metrics-grid">
        <div class="card metric-card">
          <span>Total Componentes</span>
          <strong>{{ s.components }}</strong>
        </div>
        <button
          type="button"
          class="card metric-card metric-filter"
          [class.metric-active]="filtroSeveridad() === ''"
          (click)="cambiarSeveridad('')"
        >
          <span>Hallazgos Detectados</span>
          <strong>{{ s.vulnerabilities }}</strong>
        </button>
        <button
          type="button"
          class="card metric-card metric-filter critical"
          [class.metric-active]="filtroSeveridad() === 'CRITICAL'"
          (click)="alternarSeveridad('CRITICAL')"
        >
          <span>Críticas (CRITICAL)</span>
          <strong>{{ s.critical }}</strong>
        </button>
        <button
          type="button"
          class="card metric-card metric-filter high"
          [class.metric-active]="filtroSeveridad() === 'HIGH'"
          (click)="alternarSeveridad('HIGH')"
        >
          <span>Altas (HIGH)</span>
          <strong>{{ s.high }}</strong>
        </button>
        <button
          type="button"
          class="card metric-card metric-filter medium"
          [class.metric-active]="filtroSeveridad() === 'MEDIUM'"
          (click)="alternarSeveridad('MEDIUM')"
        >
          <span>Medias (MEDIUM)</span>
          <strong>{{ s.medium }}</strong>
        </button>
        <button
          type="button"
          class="card metric-card metric-filter low"
          [class.metric-active]="filtroSeveridad() === 'LOW'"
          (click)="alternarSeveridad('LOW')"
        >
          <span>Bajas (LOW)</span>
          <strong>{{ s.low }}</strong>
        </button>
      </div>
    }

    <div class="card controls-bar">
      <div class="control-group">
        <label>Criterio de Priorización:</label>
        <button
          class="btn"
          [class.btn-primary]="ordenActual() === 'score'"
          [class.btn-outline]="ordenActual() !== 'score'"
          (click)="cambiarOrden('score')"
        >
          SecureGraph Score (Contextual)
        </button>
        <button
          class="btn"
          [class.btn-primary]="ordenActual() === 'cvss'"
          [class.btn-outline]="ordenActual() !== 'cvss'"
          (click)="cambiarOrden('cvss')"
        >
          Severidad CVSS Pura
        </button>
      </div>

      <div class="control-group">
        <label for="severityFilter">Filtrar Severidad:</label>
        <select id="severityFilter" [ngModel]="filtroSeveridad()" (ngModelChange)="cambiarSeveridad($event)">
          <option value="">Todas las severidades</option>
          <option value="CRITICAL">CRITICAL</option>
          <option value="HIGH">HIGH</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="LOW">LOW</option>
          <option value="UNKNOWN">UNKNOWN</option>
          <option value="NONE">NONE</option>
        </select>
        @if (filtroSeveridad()) {
          <button type="button" class="btn btn-outline btn-clear" (click)="cambiarSeveridad('')">
            Limpiar filtro
          </button>
        }
      </div>
    </div>

    @if (!loading() && !noAnalysisAvailable() && !errorMessage() && comparedFindings().length > 0) {
      <div class="comparison-banner">
        <div class="comparison-summary">
          <span class="criterion-tag">
            Orden activo: {{ ordenActual() === 'score' ? 'SecureGraph Score (Contextual)' : 'Severidad CVSS Pura' }}
          </span>
          <span class="comparison-count">
            Mostrando <strong>{{ comparedFindings().length }}</strong>
            {{ comparedFindings().length === 1 ? 'hallazgo' : 'hallazgos' }}
            @if (filtroSeveridad()) {
              (filtro: <strong>{{ filtroSeveridad() }}</strong>)
            }
          </span>
        </div>
        <div class="comparison-highlight">
          @if (reorderedCount() > 0) {
            <span class="delta-badge delta-up">
              {{ reorderedCount() }} de {{ comparedFindings().length }} cambian de prioridad entre Score y CVSS
            </span>
          } @else {
            <span class="delta-badge delta-same">
              El orden coincide entre SecureGraph Score y CVSS para esta vista
            </span>
          }
        </div>
      </div>
    }

    @if (loading()) {
      <div class="card state-box">Cargando hallazgos del análisis...</div>
    } @else if (noAnalysisAvailable()) {
      <div class="card state-box">
        <p>Aún no hay análisis registrados en el servidor. Importa un archivo SBOM CycloneDX para comenzar.</p>
        <a routerLink="/carga-sbom" class="btn btn-primary">Importar SBOM CycloneDX</a>
      </div>
    } @else if (errorMessage()) {
      <div class="card state-box state-error">
        <p>{{ errorMessage() }}</p>
        <button class="btn btn-outline" (click)="cargarDatos()">Reintentar</button>
      </div>
    } @else if (comparedFindings().length === 0) {
      <div class="card state-box">
        @if (filtroSeveridad()) {
          <p>No hay hallazgos de severidad {{ filtroSeveridad() }} en este análisis.</p>
          <button class="btn btn-outline" (click)="cambiarSeveridad('')">Mostrar todas las severidades</button>
        } @else {
          <p>Este análisis no detectó vulnerabilidades conocidas en las dependencias.</p>
        }
      </div>
    } @else {
      <div class="card table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Prioridad / Variación</th>
              <th>Componente Maven</th>
              <th>Versión</th>
              <th>Identificador (CVE / OSV)</th>
              <th>Relación / Nivel</th>
              <th [class.active-col]="ordenActual() === 'cvss'">CVSS</th>
              <th [class.active-col]="ordenActual() === 'score'">SecureGraph Score</th>
              <th>Explicación de Factores</th>
            </tr>
          </thead>
          <tbody>
            @for (row of comparedFindings(); track row.item.id) {
              <tr [class.row-shifted]="row.rankDelta !== 0">
                <td>
                  <div class="rank-cell">
                    <strong class="rank-number">#{{ row.currentRank }}</strong>
                    @if (row.rankDelta > 0) {
                      <span
                        class="delta-badge delta-up"
                        [title]="'Sube ' + row.rankDelta + ' puesto(s) respecto a ' + otroCriterioLabel()"
                      >
                        &uarr; +{{ row.rankDelta }} vs {{ otroCriterioLabel() }} (#{{ row.otherRank }})
                      </span>
                    } @else if (row.rankDelta < 0) {
                      <span
                        class="delta-badge delta-down"
                        [title]="'Baja ' + (-row.rankDelta) + ' puesto(s) respecto a ' + otroCriterioLabel()"
                      >
                        &darr; {{ row.rankDelta }} vs {{ otroCriterioLabel() }} (#{{ row.otherRank }})
                      </span>
                    } @else {
                      <span class="delta-badge delta-same">
                        = igual ({{ otroCriterioLabel() }} #{{ row.otherRank }})
                      </span>
                    }
                  </div>
                </td>
                <td><code>{{ row.item.component }}</code></td>
                <td>{{ row.item.version }}</td>
                <td>
                  <div>{{ row.item.cveId || 'Sin alias CVE' }}</div>
                  <small class="muted">{{ row.item.vulnerabilityId }}</small>
                </td>
                <td>
                  {{ row.item.direct ? 'Directa' : 'Transitiva' }}
                  <small class="muted">(Profundidad {{ row.item.depth ?? 'N/A' }})</small>
                </td>
                <td [class.active-cell]="ordenActual() === 'cvss'">
                  <span class="badge" [ngClass]="'badge-' + row.item.severity.toLowerCase()">
                    {{ row.item.severity }} ({{ row.item.cvss !== null ? (row.item.cvss | number:'1.1-1') : 'N/A' }})
                  </span>
                </td>
                <td [class.active-cell]="ordenActual() === 'score'">
                  <span class="score-pill">{{ row.item.secureGraphScore | number:'1.1-1' }} / 100</span>
                </td>
                <td>
                  <ul class="reasons-list">
                    @for (reason of row.item.reasons; track reason) {
                      <li>{{ reason }}</li>
                    }
                  </ul>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
  `,
  styles: [`
    .dashboard-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 1.5rem;
    }
    .dashboard-header p {
      color: var(--text-secondary);
      font-size: 0.9rem;
    }
    .header-actions {
      display: flex;
      gap: 0.75rem;
      flex-wrap: wrap;
    }
    .export-alert {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.75rem;
      padding: 0.75rem 1rem;
      border-radius: 0.5rem;
      margin-bottom: 1rem;
      font-size: 0.83rem;
    }
    .export-alert-success {
      background: rgba(16, 185, 129, 0.12);
      border: 0.0625rem solid rgba(16, 185, 129, 0.45);
      color: #d1fae5;
    }
    .export-alert-error {
      background: rgba(239, 68, 68, 0.12);
      border: 0.0625rem solid var(--critical);
      color: #fca5a5;
    }
    .export-alert-info {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    .export-alert-info code {
      background: rgba(15, 23, 42, 0.75);
      padding: 0.15rem 0.45rem;
      border-radius: 0.25rem;
      color: #6ee7b7;
      font-size: 0.78rem;
    }
    .export-meta {
      color: #cbd5e1;
      font-size: 0.78rem;
    }
    .export-alert-actions {
      display: flex;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .json-preview-card {
      margin-bottom: 1.25rem;
      background: #0b1120;
    }
    .json-preview-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-bottom: 0.65rem;
      font-size: 0.8rem;
      color: var(--text-secondary);
    }
    .json-preview-pre {
      max-height: 18rem;
      overflow: auto;
      padding: 0.85rem;
      border-radius: 0.375rem;
      background: #0f172a;
      border: 0.0625rem solid var(--border-color);
      font-size: 0.75rem;
      line-height: 1.4;
      color: #e2e8f0;
    }
    .metrics-grid {
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      gap: 0.85rem;
      margin-bottom: 1.25rem;
    }
    .metric-card {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
      text-align: left;
      font-family: inherit;
      color: inherit;
    }
    .metric-filter {
      cursor: pointer;
      transition: border-color 0.15s ease, transform 0.15s ease;
    }
    .metric-filter:hover {
      border-color: var(--accent);
      transform: translateY(-0.0625rem);
    }
    .metric-active {
      border-color: var(--accent);
      box-shadow: 0 0 0 0.0625rem var(--accent);
    }
    .metric-card span {
      font-size: 0.78rem;
      color: var(--text-secondary);
    }
    .metric-card strong {
      font-size: 1.65rem;
    }
    .metric-card.critical strong { color: #f87171; }
    .metric-card.high strong { color: #fb923c; }
    .metric-card.medium strong { color: #facc15; }
    .metric-card.low strong { color: #4ade80; }
    .controls-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 1rem;
      gap: 0.75rem;
      flex-wrap: wrap;
    }
    .control-group {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      font-size: 0.85rem;
      flex-wrap: wrap;
    }
    .btn-clear {
      padding: 0.4rem 0.7rem;
      font-size: 0.78rem;
    }
    select {
      background: #0f172a;
      color: var(--text-primary);
      border: 0.0625rem solid var(--border-color);
      border-radius: 0.375rem;
      padding: 0.45rem 0.75rem;
      font-family: inherit;
      font-size: 0.85rem;
    }
    .comparison-banner {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.75rem;
      margin-bottom: 1rem;
      padding: 0.75rem 1rem;
      border-radius: 0.5rem;
      background: rgba(15, 23, 42, 0.85);
      border: 0.0625rem solid var(--border-color);
      font-size: 0.82rem;
    }
    .comparison-summary {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      flex-wrap: wrap;
    }
    .criterion-tag {
      display: inline-block;
      padding: 0.2rem 0.55rem;
      border-radius: 0.3125rem;
      background: rgba(56, 189, 248, 0.14);
      color: var(--accent);
      border: 0.0625rem solid rgba(56, 189, 248, 0.4);
      font-weight: 600;
      font-size: 0.76rem;
    }
    .comparison-count {
      color: var(--text-secondary);
    }
    .comparison-count strong {
      color: var(--text-primary);
    }
    .table-wrapper {
      overflow-x: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.875rem;
    }
    th, td {
      text-align: left;
      padding: 0.85rem 0.75rem;
      border-bottom: 0.0625rem solid var(--border-color);
      vertical-align: top;
    }
    th {
      color: var(--text-secondary);
      font-weight: 600;
      font-size: 0.78rem;
      text-transform: uppercase;
    }
    th.active-col {
      color: var(--accent);
    }
    td.active-cell {
      background: rgba(56, 189, 248, 0.05);
    }
    tr.row-shifted {
      background: rgba(56, 189, 248, 0.04);
    }
    tr.row-shifted td:first-child {
      border-left: 0.1875rem solid var(--accent);
    }
    .rank-cell {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
      min-width: 8.5rem;
    }
    .rank-number {
      font-size: 0.95rem;
    }
    .delta-badge {
      display: inline-block;
      width: fit-content;
      padding: 0.15rem 0.45rem;
      border-radius: 0.25rem;
      font-size: 0.7rem;
      font-weight: 700;
      letter-spacing: 0.01rem;
    }
    .delta-up {
      background: rgba(34, 197, 94, 0.16);
      color: #86efac;
      border: 0.0625rem solid rgba(34, 197, 94, 0.5);
    }
    .delta-down {
      background: rgba(249, 115, 22, 0.16);
      color: #fdba74;
      border: 0.0625rem solid rgba(249, 115, 22, 0.5);
    }
    .delta-same {
      background: rgba(148, 163, 184, 0.12);
      color: var(--text-secondary);
      border: 0.0625rem solid rgba(148, 163, 184, 0.3);
      font-weight: 500;
    }
    .muted {
      display: block;
      color: var(--text-secondary);
      font-size: 0.75rem;
    }
    .score-pill {
      display: inline-block;
      background: rgba(56, 189, 248, 0.16);
      color: var(--accent);
      border: 0.0625rem solid var(--accent);
      padding: 0.25rem 0.6rem;
      border-radius: 0.375rem;
      font-weight: 700;
    }
    .reasons-list {
      padding-left: 1.1rem;
      color: #cbd5e1;
      font-size: 0.8rem;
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
    @media (max-width: 72rem) {
      .metrics-grid {
        grid-template-columns: repeat(3, 1fr);
      }
    }
    @media (max-width: 60rem) {
      .metrics-grid {
        grid-template-columns: repeat(2, 1fr);
      }
      .dashboard-header,
      .controls-bar {
        flex-direction: column;
        align-items: flex-start;
        gap: 0.75rem;
      }
    }
    @media (max-width: 40rem) {
      .metrics-grid {
        grid-template-columns: 1fr;
      }
      .control-group {
        flex-wrap: wrap;
      }
    }
  `]
})
export class DashboardComponent implements OnInit {
  private readonly dataService = inject(SecureGraphDataService);
  private readonly route = inject(ActivatedRoute);

  analysisId = 42;
  readonly summary = signal<AnalysisSummary | null>(null);
  readonly findings = signal<FindingItem[]>([]);
  readonly ordenActual = signal<'score' | 'cvss'>('score');
  readonly filtroSeveridad = signal<string>('');
  readonly loading = signal<boolean>(false);
  readonly noAnalysisAvailable = signal<boolean>(false);
  readonly errorMessage = signal<string>('');
  readonly exporting = signal<boolean>(false);
  readonly exportError = signal<string>('');
  readonly showReportPreview = signal<boolean>(false);
  readonly copiedJson = signal<boolean>(false);
  readonly lastExportedReport = signal<{
    filename: string;
    report: ReportResponse;
    formattedJson: string;
  } | null>(null);

  readonly otroCriterioLabel = computed(() =>
    this.ordenActual() === 'score' ? 'CVSS' : 'Score'
  );

  readonly comparedFindings = computed<ComparedFinding[]>(() => {
    const items = this.findings();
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
    const isScore = this.ordenActual() === 'score';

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
    });
  });

  readonly reorderedCount = computed(
    () => this.comparedFindings().filter((row) => row.rankDelta !== 0).length
  );

  ngOnInit(): void {
    const queryAnalysisId = Number(this.route.snapshot.queryParamMap.get('analysisId'));
    if (queryAnalysisId > 0) {
      this.analysisId = queryAnalysisId;
      this.cargarDatos();
      return;
    }

    this.loading.set(true);
    this.dataService.resolveLatestAnalysisId().subscribe({
      next: (resolvedId) => {
        if (resolvedId === null) {
          this.analysisId = 0;
          this.loading.set(false);
          this.noAnalysisAvailable.set(true);
          return;
        }
        this.analysisId = resolvedId;
        this.cargarDatos();
      },
      error: () => {
        this.loading.set(false);
        this.errorMessage.set(
          'No se pudieron obtener los hallazgos del análisis. Verifica que el backend esté activo o cambia a Modo Mock.'
        );
      }
    });
  }

  cargarDatos(): void {
    if (this.analysisId <= 0) return;
    this.loading.set(true);
    this.noAnalysisAvailable.set(false);
    this.errorMessage.set('');
    this.dataService
      .getHallazgos(this.analysisId, this.ordenActual(), this.filtroSeveridad())
      .subscribe({
        next: (resp) => {
          this.summary.set(resp.summary);
          this.findings.set(resp.findings);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.errorMessage.set(
            'No se pudieron obtener los hallazgos del análisis. Verifica que el backend esté activo o cambia a Modo Mock.'
          );
        }
      });
  }

  cambiarOrden(nuevoOrden: 'score' | 'cvss'): void {
    if (this.ordenActual() === nuevoOrden) return;
    this.ordenActual.set(nuevoOrden);
    this.cargarDatos();
  }

  cambiarSeveridad(sev: string): void {
    this.filtroSeveridad.set(sev);
    this.cargarDatos();
  }

  alternarSeveridad(sev: string): void {
    const siguiente = this.filtroSeveridad() === sev ? '' : sev;
    this.cambiarSeveridad(siguiente);
  }

  exportarReporteJson(): void {
    if (this.analysisId <= 0 || this.exporting()) return;

    const criterio = this.ordenActual();
    this.exporting.set(true);
    this.exportError.set('');
    this.copiedJson.set(false);

    this.dataService.getReporte(this.analysisId, criterio).subscribe({
      next: (reporte) => {
        const formattedJson = JSON.stringify(reporte, null, 2);
        const criterioArchivo = (reporte.orderingCriterion || criterio).toLowerCase();
        const filename = `securegraph-reporte-analisis-${this.analysisId}-${criterioArchivo}.json`;

        const blob = new Blob([formattedJson], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        URL.revokeObjectURL(url);

        this.lastExportedReport.set({ filename, report: reporte, formattedJson });
        this.exporting.set(false);
      },
      error: () => {
        this.exporting.set(false);
        this.exportError.set(
          'No se pudo generar el informe técnico JSON. Verifica la conexión con el servidor o intenta nuevamente.'
        );
      }
    });
  }

  cerrarAvisoExportacion(): void {
    this.lastExportedReport.set(null);
    this.showReportPreview.set(false);
    this.copiedJson.set(false);
  }

  copiarReportePortapapeles(): void {
    const exported = this.lastExportedReport();
    if (!exported || !navigator.clipboard) return;
    navigator.clipboard.writeText(exported.formattedJson).then(() => {
      this.copiedJson.set(true);
    });
  }
}
