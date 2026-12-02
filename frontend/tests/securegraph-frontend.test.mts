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
  filterVulnerablePathsSubgraph,
  validateCycloneDxContent
} from '../src/app/utils/securegraph-ui.utils.ts';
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
    assert.equal(result.preview.dependenciesCount, 6);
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

test('RF-02: falls back to bom-ref and default specVersion when optional fields are omitted', () => {
  const minimal = JSON.stringify({
    bomFormat: 'CycloneDX',
    metadata: { component: { 'bom-ref': 'pkg:maven/demo/app@1.0.0' } }
  });
  const res = validateCycloneDxContent('minimal-bom.json', minimal);
  assert.equal(res.valid, true);
  if (res.valid) {
    assert.equal(res.preview.specVersion, '1.4');
    assert.equal(res.preview.rootComponent, 'pkg:maven/demo/app@1.0.0');
    assert.equal(res.preview.componentsCount, 0);
    assert.equal(res.preview.dependenciesCount, 0);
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
      vulnerabilityId: 'GHSA-rgv9-q543-rqg4',
      cveId: 'CVE-2022-42003',
      component: 'com.fasterxml.jackson.core:jackson-databind',
      version: '2.13.4.2',
      cvss: 7.5,
      severity: 'HIGH',
      direct: true,
      depth: 1,
      secureGraphScore: 75.0,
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
