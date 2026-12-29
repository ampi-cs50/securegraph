import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildReportExportFilename,
  computeComparedFindings,
  computeConnectedGraphSets,
  computeNodeDepthMap,
  computeRootInclusionPath,
  describeHttpError,
  filterVulnerablePathsSubgraph,
  validateCycloneDxContent
} from '../src/app/utils/securegraph-ui.utils.ts';
import { MOCK_FINDINGS_RESPONSE, MOCK_GRAPH_RESPONSE } from '../src/app/services/securegraph-mock-data.ts';
import type { FindingItem, GraphEdge, GraphNode } from '../src/app/models/securegraph.models.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const frontendSrcDir = path.resolve(__dirname, '../src');

test('RF-02: validates official sample-maven-cyclonedx.json and extracts metadata', () => {
  const samplePath = path.join(repoRoot, 'samples', 'sample-maven-cyclonedx.json');
  const raw = fs.readFileSync(samplePath, 'utf-8');
  const result = validateCycloneDxContent('sample-maven-cyclonedx.json', raw);

  assert.equal(result.valid, true);
  if (result.valid) {
    assert.equal(result.preview.bomFormat, 'CycloneDX');
    assert.equal(result.preview.specVersion, '1.5');
    assert.equal(result.preview.rootComponent, 'facturacion-core-service');
    assert.equal(result.preview.componentsCount, 5);
    assert.equal(result.preview.dependenciesCount, 5);
  }
});

test('RF-02: rejects non-json extensions, malformed json, and non-CycloneDX objects', () => {
  const wrongExt = validateCycloneDxContent('pom.xml', '{}');
  assert.equal(wrongExt.valid, false);
  if (!wrongExt.valid) {
    assert.match(wrongExt.error, /Extensión inválida/);
  }

  const badJson = validateCycloneDxContent('broken.json', '{ invalid json ');
  assert.equal(badJson.valid, false);
  if (!badJson.valid) {
    assert.match(badJson.error, /Error de sintaxis/);
  }

  const nonCdx = validateCycloneDxContent('package.json', JSON.stringify({ name: 'demo', version: '1.0.0' }));
  assert.equal(nonCdx.valid, false);
  if (!nonCdx.valid) {
    assert.match(nonCdx.error, /bomFormat/);
  }

  const arrayRoot = validateCycloneDxContent('list.json', '[]');
  assert.equal(arrayRoot.valid, false);
});

test('RF-02: accepts a minimal supported SBOM and rejects what the backend would reject', () => {
  const component = { 'bom-ref': 'pkg:maven/demo/app@1.0.0' };
  const validate = (content: object) => validateCycloneDxContent('bom.json', JSON.stringify(content));

  const minimal = validate({ bomFormat: 'CycloneDX', specVersion: '1.6', metadata: { component } });
  assert.equal(minimal.valid, true);
  if (minimal.valid) {
    assert.equal(minimal.preview.rootComponent, 'pkg:maven/demo/app@1.0.0');
    assert.equal(minimal.preview.componentsCount, 0);
    assert.equal(minimal.preview.dependenciesCount, 0);
  }

  for (const specVersion of [undefined, '1.1', '1.7']) {
    const result = validate({ bomFormat: 'CycloneDX', specVersion, metadata: { component } });
    assert.equal(result.valid, false);
    if (!result.valid) assert.match(result.error, /Versión no admitida/);
  }

  const noRoot = validate({ bomFormat: 'CycloneDX', specVersion: '1.5' });
  assert.equal(noRoot.valid, false);
  if (!noRoot.valid) assert.match(noRoot.error, /componente raíz/);
});

test('RF-02: reports the server reason and distinguishes a lost connection', () => {
  assert.equal(describeHttpError({ status: 503, error: { message: 'OSV caído' } }, 'x'), 'OSV caído');
  assert.match(describeHttpError({ status: 0, error: {} }, 'x'), /No hay conexión/);
  assert.equal(describeHttpError({ status: 500, error: null }, 'x'), 'x');
});

test('RF-06: keeps global ranks when a severity filter is active', () => {
  const byScore = [...MOCK_FINDINGS_RESPONSE.findings].sort((a, b) => b.secureGraphScore - a.secureGraphScore);
  const critical = computeComparedFindings(byScore, 'score', 'CRITICAL');
  assert.deepEqual(critical.map((row) => [row.currentRank, row.otherRank]), [[1, 1], [3, 2]]);
});

test('RF-05: mock data follows the SecureGraph Score formula and matches its graph', () => {
  const { findings, summary } = MOCK_FINDINGS_RESPONSE;
  for (const f of findings) {
    const scope = f.reasons.some((r) => r.includes('Alcance required')) ? 5 : 0;
    const expected = (f.cvss! / 10) * (70 + 15 / f.depth! + (f.direct ? 10 : 0) + scope);
    assert.ok(Math.abs(f.secureGraphScore - expected) <= 0.05 + 1e-9, `${f.component}: ${expected}`);
  }
  const { nodes, edges } = MOCK_GRAPH_RESPONSE;
  const depths = computeNodeDepthMap(nodes, edges);
  assert.equal(summary.components, nodes.length - 1);
  assert.equal(summary.vulnerabilities, findings.length);
  for (const f of findings) {
    const node = nodes.find((n) => n.label === `${f.component.split(':')[1]}:${f.version}`);
    assert.equal(node?.severity, f.severity);
    assert.equal(depths.get(node!.id), f.depth);
  }
});

test('RF-06: computes rank shifts between SecureGraph Score and pure CVSS', () => {
  const itemsByScore: FindingItem[] = [
    {
      id: 1,
      vulnerabilityId: 'GHSA-1',
      cveId: 'CVE-2021-44228',
      component: 'org.apache.logging.log4j:log4j-core',
      version: '2.14.1',
      cvss: 10.0,
      severity: 'CRITICAL',
      direct: true,
      depth: 1,
      secureGraphScore: 98.5,
      reasons: ['Directa']
    },
    {
      id: 3,
      vulnerabilityId: 'GHSA-3',
      cveId: 'CVE-2022-42003',
      component: 'com.fasterxml.jackson.core:jackson-databind',
      version: '2.13.4.2',
      cvss: 5.9,
      severity: 'MEDIUM',
      direct: false,
      depth: 2,
      secureGraphScore: 68.0,
      reasons: ['Nivel 2']
    },
    {
      id: 2,
      vulnerabilityId: 'OSV-2',
      cveId: 'CVE-2022-25857',
      component: 'org.yaml:snakeyaml',
      version: '1.30',
      cvss: 7.5,
      severity: 'HIGH',
      direct: false,
      depth: 3,
      secureGraphScore: 52.0,
      reasons: ['Nivel 3']
    }
  ];

  const scoreView = computeComparedFindings(itemsByScore, 'score');
  assert.equal(scoreView[0].rankDelta, 0);
  assert.equal(scoreView[1].item.component, 'com.fasterxml.jackson.core:jackson-databind');
  assert.equal(scoreView[1].currentRank, 2);
  assert.equal(scoreView[1].otherRank, 3);
  assert.equal(scoreView[1].rankDelta, 1);

  assert.equal(scoreView[2].item.component, 'org.yaml:snakeyaml');
  assert.equal(scoreView[2].currentRank, 3);
  assert.equal(scoreView[2].otherRank, 2);
  assert.equal(scoreView[2].rankDelta, -1);
});

test('RF-06: places null CVSS findings last and breaks ties by ascending id', () => {
  const itemsByCvss: FindingItem[] = [
    {
      id: 10,
      vulnerabilityId: 'OSV-10',
      cveId: null,
      component: 'lib-a',
      version: '1.0',
      cvss: 7.5,
      severity: 'HIGH',
      direct: true,
      depth: 1,
      secureGraphScore: 70.0,
      reasons: []
    },
    {
      id: 5,
      vulnerabilityId: 'OSV-5',
      cveId: null,
      component: 'lib-unknown-cvss',
      version: '1.0',
      cvss: null,
      severity: 'UNKNOWN',
      direct: true,
      depth: 1,
      secureGraphScore: 85.0,
      reasons: []
    }
  ];

  const cvssView = computeComparedFindings(itemsByCvss, 'cvss');
  assert.equal(cvssView[0].item.id, 10);
  assert.equal(cvssView[0].otherRank, 2);
  assert.equal(cvssView[1].item.id, 5);
  assert.equal(cvssView[1].otherRank, 1);
});

test('RF-07: computes multi-level BFS depths, vulnerable path filtering, and root inclusion path', () => {
  const nodes: GraphNode[] = [
    { id: 'root', label: 'app-root', type: 'MODULE', vulnerable: false, severity: 'NONE' },
    { id: 'bridge-1', label: 'spring-boot-starter:3.1.0', type: 'DEPENDENCY', vulnerable: false, severity: 'NONE' },
    { id: 'bridge-2', label: 'spring-boot-autoconfigure:3.1.0', type: 'DEPENDENCY', vulnerable: false, severity: 'NONE' },
    { id: 'vuln-deep', label: 'snakeyaml:1.30', type: 'DEPENDENCY', vulnerable: true, severity: 'HIGH' },
    { id: 'safe-leaf', label: 'slf4j-api:2.0.7', type: 'DEPENDENCY', vulnerable: false, severity: 'NONE' }
  ];

  const edges: GraphEdge[] = [
    { source: 'root', target: 'bridge-1', relation: 'DIRECT' },
    { source: 'root', target: 'safe-leaf', relation: 'DIRECT' },
    { source: 'bridge-1', target: 'bridge-2', relation: 'TRANSITIVE' },
    { source: 'bridge-2', target: 'vuln-deep', relation: 'TRANSITIVE' }
  ];

  const depths = computeNodeDepthMap(nodes, edges);
  assert.equal(depths.get('root'), 0);
  assert.equal(depths.get('bridge-1'), 1);
  assert.equal(depths.get('bridge-2'), 2);
  assert.equal(depths.get('vuln-deep'), 3);

  const filtered = filterVulnerablePathsSubgraph(nodes, edges);
  const keptIds = filtered.nodes.map((n) => n.id);
  assert.deepEqual(keptIds, ['root', 'bridge-1', 'bridge-2', 'vuln-deep']);
  assert.equal(keptIds.includes('safe-leaf'), false);

  const connected = computeConnectedGraphSets('bridge-2', edges);
  assert.equal(connected.nodeIds.has('root'), true);
  assert.equal(connected.nodeIds.has('bridge-1'), true);
  assert.equal(connected.nodeIds.has('vuln-deep'), true);
  assert.equal(connected.nodeIds.has('safe-leaf'), false);

  const inclusionPath = computeRootInclusionPath('vuln-deep', nodes, edges, depths);
  assert.deepEqual(
    inclusionPath.map((n) => n.id),
    ['root', 'bridge-1', 'bridge-2', 'vuln-deep']
  );
});

test('RF-07: assigns minimum shortest-path depth on diamond DAGs and isolates disconnected nodes', () => {
  const nodes: GraphNode[] = [
    { id: 'r', label: 'root', type: 'MODULE', vulnerable: false },
    { id: 'a', label: 'direct-a', type: 'DEPENDENCY', vulnerable: false },
    { id: 'b', label: 'trans-b', type: 'DEPENDENCY', vulnerable: false },
    { id: 'shared', label: 'shared-lib', type: 'DEPENDENCY', vulnerable: true, severity: 'MEDIUM' },
    { id: 'orphan', label: 'disconnected-lib', type: 'DEPENDENCY', vulnerable: false }
  ];
  const edges: GraphEdge[] = [
    { source: 'r', target: 'a', relation: 'DIRECT' },
    { source: 'a', target: 'b', relation: 'TRANSITIVE' },
    { source: 'b', target: 'shared', relation: 'TRANSITIVE' },
    { source: 'a', target: 'shared', relation: 'TRANSITIVE' }
  ];

  const depths = computeNodeDepthMap(nodes, edges);
  assert.equal(depths.get('shared'), 2);
  assert.equal(depths.get('orphan'), 3);
});

test('RF-08: generates deterministic criterion-specific JSON report filenames', () => {
  assert.equal(buildReportExportFilename(42, 'score'), 'securegraph-reporte-analisis-42-score.json');
  assert.equal(buildReportExportFilename(3, 'CVSS'), 'securegraph-reporte-analisis-3-cvss.json');
});

test('Comparative Evaluation Suite: validates all CycloneDX sample fixtures and Scenario 2 rank inversion', () => {
  const sampleFiles = [
    'sample-maven-cyclonedx.json',
    'ordenes-api-inversion-cyclonedx.json',
    'inventario-limpio-cyclonedx.json'
  ];

  for (const filename of sampleFiles) {
    const raw = fs.readFileSync(path.join(repoRoot, 'samples', filename), 'utf-8');
    const result = validateCycloneDxContent(filename, raw);
    assert.equal(result.valid, true, `Expected ${filename} to be a valid CycloneDX SBOM`);
  }

  const scenario2ByScore: FindingItem[] = [
    {
      id: 1,
      vulnerabilityId: 'GHSA-mjmj-j48q-9wg2',
      cveId: 'CVE-2022-1471',
      component: 'org.yaml:snakeyaml',
      version: '1.30',
      cvss: 8.3,
      severity: 'HIGH',
      direct: true,
      depth: 1,
      secureGraphScore: 83.0,
      reasons: []
    },
    {
      id: 2,
      vulnerabilityId: 'GHSA-j3rv-43j4-c7qm',
      cveId: 'CVE-2026-54512',
      component: 'com.fasterxml.jackson.core:jackson-databind',
      version: '2.13.4.2',
      cvss: 8.1,
      severity: 'HIGH',
      direct: true,
      depth: 1,
      secureGraphScore: 81.0,
      reasons: []
    },
    {
      id: 3,
      vulnerabilityId: 'GHSA-599f-7c49-w659',
      cveId: 'CVE-2022-42889',
      component: 'org.apache.commons:commons-text',
      version: '1.9',
      cvss: 9.8,
      severity: 'CRITICAL',
      direct: false,
      depth: 4,
      secureGraphScore: 72.3,
      reasons: []
    }
  ];

  const compared = computeComparedFindings(scenario2ByScore, 'score');
  assert.equal(compared[0].rankDelta, 1);
  assert.equal(compared[1].rankDelta, 1);
  assert.equal(compared[2].rankDelta, -2);
});

test('UI/UX Responsive Standard: zero hardcoded px units across all frontend source files', () => {
  const walk = (dir: string): string[] => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const files: string[] = [];
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        files.push(...walk(full));
      } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.css') || entry.name.endsWith('.html')) {
        files.push(full);
      }
    }
    return files;
  };

  const sourceFiles = walk(frontendSrcDir);
  assert.ok(sourceFiles.length > 0, 'Expected frontend source files to exist');

  for (const file of sourceFiles) {
    const content = fs.readFileSync(file, 'utf-8');
    const pxMatch = content.match(/\d+(\.\d+)?px\b/i);
    assert.equal(
      pxMatch,
      null,
      `Found forbidden px unit "${pxMatch?.[0]}" in ${path.relative(repoRoot, file)}`
    );
  }
});
