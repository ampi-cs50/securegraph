import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SecureGraphDataService } from '../../services/securegraph-data.service';
import { AnalysisSummary, FindingItem } from '../../models/securegraph.models';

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
        <button class="btn btn-primary" [disabled]="analysisId <= 0" (click)="exportarReporteJson()">
          Exportar Informe JSON
        </button>
      </div>
    </div>

    @if (summary(); as s) {
      <div class="metrics-grid">
        <div class="card metric-card">
          <span>Total Componentes</span>
          <strong>{{ s.components }}</strong>
        </div>
        <div class="card metric-card">
          <span>Hallazgos Detectados</span>
          <strong>{{ s.vulnerabilities }}</strong>
        </div>
        <div class="card metric-card critical">
          <span>Críticas (CRITICAL)</span>
          <strong>{{ s.critical }}</strong>
        </div>
        <div class="card metric-card high">
          <span>Altas (HIGH)</span>
          <strong>{{ s.high }}</strong>
        </div>
        <div class="card metric-card medium">
          <span>Medias (MEDIUM)</span>
          <strong>{{ s.medium }}</strong>
        </div>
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
        <label>Filtrar Severidad:</label>
        <select [ngModel]="filtroSeveridad()" (ngModelChange)="cambiarSeveridad($event)">
          <option value="">Todas las severidades</option>
          <option value="CRITICAL">CRITICAL</option>
          <option value="HIGH">HIGH</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="LOW">LOW</option>
        </select>
      </div>
    </div>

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
    } @else if (findings().length === 0) {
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
            <th>Prioridad</th>
            <th>Componente Maven</th>
            <th>Versión</th>
            <th>Identificador (CVE / OSV)</th>
            <th>Relación / Nivel</th>
            <th>CVSS</th>
            <th>SecureGraph Score</th>
            <th>Explicación de Factores</th>
          </tr>
        </thead>
        <tbody>
          @for (item of findings(); track item.id; let idx = $index) {
            <tr>
              <td><strong>#{{ idx + 1 }}</strong></td>
              <td><code>{{ item.component }}</code></td>
              <td>{{ item.version }}</td>
              <td>
                <div>{{ item.cveId || 'Sin alias CVE' }}</div>
                <small class="muted">{{ item.vulnerabilityId }}</small>
              </td>
              <td>
                {{ item.direct ? 'Directa' : 'Transitiva' }}
                <small class="muted">(Profundidad {{ item.depth ?? 'N/A' }})</small>
              </td>
              <td>
                <span class="badge" [ngClass]="'badge-' + item.severity.toLowerCase()">
                  {{ item.severity }} ({{ item.cvss !== null ? (item.cvss | number:'1.1-1') : 'N/A' }})
                </span>
              </td>
              <td>
                <span class="score-pill">{{ item.secureGraphScore | number:'1.1-1' }} / 100</span>
              </td>
              <td>
                <ul class="reasons-list">
                  @for (reason of item.reasons; track reason) {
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
    }
    .metrics-grid {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 1rem;
      margin-bottom: 1.25rem;
    }
    .metric-card {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
    }
    .metric-card span {
      font-size: 0.8rem;
      color: var(--text-secondary);
    }
    .metric-card strong {
      font-size: 1.75rem;
    }
    .metric-card.critical strong { color: #f87171; }
    .metric-card.high strong { color: #fb923c; }
    .metric-card.medium strong { color: #facc15; }
    .controls-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 1.25rem;
    }
    .control-group {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      font-size: 0.85rem;
    }
    select {
      background: #0f172a;
      color: var(--text-primary);
      border: 0.0625rem solid var(--border-color);
      border-radius: 0.375rem;
      padding: 0.45rem 0.75rem;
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
    this.ordenActual.set(nuevoOrden);
    this.cargarDatos();
  }

  cambiarSeveridad(sev: string): void {
    this.filtroSeveridad.set(sev);
    this.cargarDatos();
  }

  exportarReporteJson(): void {
    this.dataService.getReporte(this.analysisId, this.ordenActual()).subscribe((reporte) => {
      const blob = new Blob([JSON.stringify(reporte, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `securegraph-reporte-analisis-${this.analysisId}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
    });
  }
}
