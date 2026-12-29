import type { FindingItem, FindingsResponse, GraphResponse } from '../models/securegraph.models';

// Mismos valores y razones que produce SecureGraphScoreEngine para estos componentes.
const findings: FindingItem[] = [
  {
    id: 1,
    vulnerabilityId: 'GHSA-jfh8-c2jp-5v3q',
    cveId: 'CVE-2021-44228',
    component: 'org.apache.logging.log4j:log4j-core',
    version: '2.14.1',
    cvss: 10.0,
    severity: 'CRITICAL',
    direct: true,
    depth: 1,
    secureGraphScore: 100.0,
    reasons: [
      'CVSS base 10. Factor de severidad 1.',
      'Profundidad mínima 1 desde la raíz. Aporta 15 / 1 puntos antes de aplicar severidad.',
      'Dependencia directa del proyecto. Aporta 10 puntos antes de aplicar severidad.',
      'Alcance required. Aporta 5 puntos antes de aplicar severidad.'
    ]
  },
  {
    id: 2,
    vulnerabilityId: 'GHSA-599f-7c49-w659',
    cveId: 'CVE-2022-42889',
    component: 'org.apache.commons:commons-text',
    version: '1.9',
    cvss: 9.8,
    severity: 'CRITICAL',
    direct: false,
    depth: 3,
    secureGraphScore: 73.5,
    reasons: [
      'CVSS base 9.8. Factor de severidad 0.98.',
      'Profundidad mínima 3 desde la raíz. Aporta 15 / 3 puntos antes de aplicar severidad.',
      'Dependencia transitiva del proyecto. El carácter de la dependencia no suma puntos.',
      'Alcance excluded. Aporta 0 puntos antes de aplicar severidad.'
    ]
  },
  {
    id: 3,
    vulnerabilityId: 'GHSA-mjmj-j48q-9wg2',
    cveId: 'CVE-2022-1471',
    component: 'org.yaml:snakeyaml',
    version: '1.30',
    cvss: 8.3,
    severity: 'HIGH',
    direct: true,
    depth: 1,
    secureGraphScore: 83.0,
    reasons: [
      'CVSS base 8.3. Factor de severidad 0.83.',
      'Profundidad mínima 1 desde la raíz. Aporta 15 / 1 puntos antes de aplicar severidad.',
      'Dependencia directa del proyecto. Aporta 10 puntos antes de aplicar severidad.',
      'Alcance required. Aporta 5 puntos antes de aplicar severidad.'
    ]
  },
  {
    id: 4,
    vulnerabilityId: 'GHSA-qv9r-c865-cp47',
    cveId: 'CVE-2026-49844',
    component: 'org.apache.logging.log4j:log4j-api',
    version: '2.14.1',
    cvss: 6.3,
    severity: 'MEDIUM',
    direct: false,
    depth: 2,
    secureGraphScore: 52.0,
    reasons: [
      'CVSS base 6.3. Factor de severidad 0.63.',
      'Profundidad mínima 2 desde la raíz. Aporta 15 / 2 puntos antes de aplicar severidad.',
      'Dependencia transitiva del proyecto. El carácter de la dependencia no suma puntos.',
      'Alcance required. Aporta 5 puntos antes de aplicar severidad.'
    ]
  }
];

export const MOCK_FINDINGS_RESPONSE: FindingsResponse = {
  analysisId: 42,
  summary: { components: 7, vulnerabilities: 4, critical: 2, high: 1, medium: 1, low: 0 },
  findings
};

export const MOCK_GRAPH_RESPONSE: GraphResponse = {
  analysisId: 42,
  nodes: [
    { id: 'mod-root', label: 'facturacion-core-service (Root)', type: 'MODULE', vulnerable: false, severity: 'NONE' },
    { id: 'dep-1', label: 'log4j-core:2.14.1', type: 'DEPENDENCY', vulnerable: true, severity: 'CRITICAL' },
    { id: 'dep-2', label: 'spring-boot-starter:3.1.0', type: 'DEPENDENCY', vulnerable: false, severity: 'NONE' },
    { id: 'dep-3', label: 'snakeyaml:1.30', type: 'DEPENDENCY', vulnerable: true, severity: 'HIGH' },
    { id: 'dep-4', label: 'log4j-api:2.14.1', type: 'DEPENDENCY', vulnerable: true, severity: 'MEDIUM' },
    { id: 'dep-5', label: 'spring-boot-autoconfigure:3.1.0', type: 'DEPENDENCY', vulnerable: false, severity: 'NONE' },
    { id: 'dep-6', label: 'slf4j-api:2.0.7', type: 'DEPENDENCY', vulnerable: false, severity: 'NONE' },
    { id: 'dep-7', label: 'commons-text:1.9', type: 'DEPENDENCY', vulnerable: true, severity: 'CRITICAL' }
  ],
  edges: [
    { source: 'mod-root', target: 'dep-1', relation: 'DIRECT' },
    { source: 'mod-root', target: 'dep-2', relation: 'DIRECT' },
    { source: 'mod-root', target: 'dep-3', relation: 'DIRECT' },
    { source: 'mod-root', target: 'dep-6', relation: 'DIRECT' },
    { source: 'dep-1', target: 'dep-4', relation: 'TRANSITIVE' },
    { source: 'dep-2', target: 'dep-5', relation: 'TRANSITIVE' },
    { source: 'dep-5', target: 'dep-7', relation: 'TRANSITIVE' }
  ]
};
