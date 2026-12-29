import { Injectable, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { delay, map } from 'rxjs/operators';
import {
  AnalysisHistoryItem,
  AnalysisSummary,
  CreateProyectoRequest,
  FindingsResponse,
  GraphResponse,
  HealthResponse,
  Proyecto,
  ReportResponse
} from '../models/securegraph.models';
import { MOCK_FINDINGS_RESPONSE, MOCK_GRAPH_RESPONSE } from './securegraph-mock-data';

@Injectable({
  providedIn: 'root'
})
export class SecureGraphDataService {
  private readonly baseUrl = 'http://localhost:8080/api';

  private static readonly MODE_STORAGE_KEY = 'securegraph.dataMode';

  readonly useMockMode = signal<boolean>(SecureGraphDataService.readStoredMode());

  private mockProjects: Proyecto[] = [
    {
      id: 1,
      nombre: 'facturacion-core-service',
      descripcion: 'Microservicio principal de facturación electrónica (Java 21 / Maven)',
      createdAt: '2026-11-04T14:20:00Z',
      ultimoAnalisisId: 42,
      totalAnalisis: 1
    },
    {
      id: 2,
      nombre: 'pagos-gateway-api',
      descripcion: 'Integrador de medios de pago y conciliación bancaria',
      createdAt: '2026-11-03T10:15:00Z',
      ultimoAnalisisId: 41,
      totalAnalisis: 1
    }
  ];

  private readonly mockFindingsResponse = MOCK_FINDINGS_RESPONSE;

  private readonly mockGraphResponse = MOCK_GRAPH_RESPONSE;

  constructor(private readonly http: HttpClient) {}

  private static readStoredMode(): boolean {
    try {
      return localStorage.getItem(SecureGraphDataService.MODE_STORAGE_KEY) !== 'api';
    } catch {
      return true;
    }
  }

  toggleMode(): void {
    const nextMock = !this.useMockMode();
    this.useMockMode.set(nextMock);
    try {
      localStorage.setItem(SecureGraphDataService.MODE_STORAGE_KEY, nextMock ? 'mock' : 'api');
    } catch {
      // Storage unavailable: the mode simply will not persist across reloads.
    }
  }

  checkHealth(): Observable<HealthResponse> {
    if (this.useMockMode()) {
      return of({
        status: 'UP (MOCK)',
        service: 'securegraph-mock-service',
        database: 'Simulado en Memoria',
        timestamp: new Date().toISOString()
      });
    }
    return this.http.get<HealthResponse>(`${this.baseUrl}/health`);
  }

  getProyectos(): Observable<Proyecto[]> {
    if (this.useMockMode()) {
      return of([...this.mockProjects]).pipe(delay(150));
    }
    return this.http.get<Proyecto[]>(`${this.baseUrl}/proyectos`);
  }

  getHistorial(proyectoId: number): Observable<AnalysisHistoryItem[]> {
    if (this.useMockMode()) {
      const target = this.mockProjects.find((p) => p.id === proyectoId);
      const { components, vulnerabilities } = this.mockFindingsResponse.summary;
      return of(
        target?.ultimoAnalisisId
          ? [{ id: target.ultimoAnalisisId, fechaAnalisis: target.createdAt, components, vulnerabilities }]
          : []
      ).pipe(delay(100));
    }
    return this.http.get<AnalysisHistoryItem[]>(`${this.baseUrl}/proyectos/${proyectoId}/analisis`);
  }

  crearProyecto(payload: CreateProyectoRequest): Observable<Proyecto> {
    if (this.useMockMode()) {
      const nuevo: Proyecto = {
        id: this.mockProjects.length + 1,
        nombre: payload.nombre,
        descripcion: payload.descripcion,
        createdAt: new Date().toISOString(),
        ultimoAnalisisId: null,
        totalAnalisis: 0
      };
      this.mockProjects = [nuevo, ...this.mockProjects];
      return of(nuevo).pipe(delay(200));
    }
    return this.http.post<Proyecto>(`${this.baseUrl}/proyectos`, payload);
  }

  subirSbom(proyectoId: number, file: File): Observable<{ projectId: number; analysisId: number; status: string }> {
    if (this.useMockMode()) {
      const target = this.mockProjects.find((p) => p.id === proyectoId);
      if (target) {
        target.totalAnalisis += 1;
        target.ultimoAnalisisId = 42;
      }
      return of({
        projectId: proyectoId,
        analysisId: 42,
        status: 'COMPLETED'
      }).pipe(delay(400));
    }
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<{ projectId: number; analysisId: number; status: string }>(
      `${this.baseUrl}/proyectos/${proyectoId}/analisis`,
      formData
    );
  }

  getResumen(analysisId: number): Observable<AnalysisSummary> {
    if (this.useMockMode()) {
      return of(this.mockFindingsResponse.summary).pipe(delay(100));
    }
    return this.http.get<AnalysisSummary>(`${this.baseUrl}/analisis/${analysisId}/resumen`);
  }

  getHallazgos(analysisId: number, orden: 'score' | 'cvss' = 'score', severidad = ''): Observable<FindingsResponse> {
    if (this.useMockMode()) {
      const items = [...this.mockFindingsResponse.findings]
        .filter((f) => !severidad || f.severity === severidad)
        .sort((a, b) => {
          const diff =
            orden === 'cvss'
              ? (b.cvss ?? -1) - (a.cvss ?? -1)
              : b.secureGraphScore - a.secureGraphScore;
          return diff !== 0 ? diff : a.id - b.id;
        });

      return of({
        analysisId,
        summary: this.mockFindingsResponse.summary,
        findings: items
      }).pipe(delay(150));
    }

    let params = new HttpParams().set('orden', orden);
    if (severidad) {
      params = params.set('severidad', severidad);
    }
    return this.http.get<FindingsResponse>(`${this.baseUrl}/analisis/${analysisId}/hallazgos`, { params });
  }

  resolveLatestAnalysisId(): Observable<number | null> {
    if (this.useMockMode()) {
      return of(42);
    }
    return this.getProyectos().pipe(
      map((proyectos) => {
        const ids = proyectos
          .map((p) => p.ultimoAnalisisId)
          .filter((id): id is number => typeof id === 'number' && id > 0);
        return ids.length > 0 ? Math.max(...ids) : null;
      })
    );
  }

  getGrafo(analysisId: number): Observable<GraphResponse> {
    if (this.useMockMode()) {
      return of(this.mockGraphResponse).pipe(delay(150));
    }
    return this.http.get<GraphResponse>(`${this.baseUrl}/analisis/${analysisId}/grafo`);
  }

  getReporte(analysisId: number, orden: 'score' | 'cvss' = 'score'): Observable<ReportResponse> {
    if (this.useMockMode()) {
      const matchedProject = this.mockProjects.find((p) => p.ultimoAnalisisId === analysisId);
      const sortedFindings = [...this.mockFindingsResponse.findings].sort((a, b) => {
        const diff =
          orden === 'cvss'
            ? (b.cvss ?? -1) - (a.cvss ?? -1)
            : b.secureGraphScore - a.secureGraphScore;
        return diff !== 0 ? diff : a.id - b.id;
      });
      return of({
        analysisId,
        projectName: matchedProject?.nombre ?? 'facturacion-core-service',
        sbomFormat: 'CycloneDX-JSON',
        generatedAt: new Date().toISOString(),
        orderingCriterion: orden,
        summary: this.mockFindingsResponse.summary,
        findings: sortedFindings
      }).pipe(delay(150));
    }
    const params = new HttpParams().set('orden', orden);
    return this.http.get<ReportResponse>(`${this.baseUrl}/analisis/${analysisId}/reporte`, { params });
  }
}
