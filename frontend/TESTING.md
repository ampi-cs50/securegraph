# SecureGraph — Pruebas Funcionales, Automatizadas y de Usabilidad (Frontend)

Documento técnico de verificación de la capa de presentación SPA (**Angular 17+ / TypeScript 5.4**), complementario a la auditoría de backend (`backend/TESTING.md`). Cubre los requerimientos funcionales **RF-01, RF-02, RF-06, RF-07 y RF-08**, así como las pautas de diseño adaptable y compatibilidad entre navegadores.

---

## 1. Ejecución de Pruebas Automatizadas y Compilación

La suite automatizada del frontend utiliza el ejecutor nativo `node:test` sobre los módulos TypeScript de producción (`src/app/utils/securegraph-ui.utils.ts`) sin requerir dependencias externas adicionales en `package.json`.

```bash
cd frontend
npm test
npm run build
```

### Cobertura de la suite automatizada (`tests/securegraph-frontend.test.mts`)

| Requerimiento / Estándar | Caso verificado | Resultado |
| :--- | :--- | :---: |
| **RF-02 (Validación SBOM CycloneDX)** | Parseo real de `samples/sample-maven-cyclonedx.json` (`specVersion: 1.5`, raíz `facturacion-core-service`, 5 componentes, 5 relaciones). | PASS |
| **RF-02 (Casos negativos SBOM)** | Rechazo determinista de extensiones no `.json`, sintaxis JSON malformada y documentos JSON sin `"bomFormat": "CycloneDX"`. | PASS |
| **RF-06 (Comparador Score vs. CVSS)** | Cálculo de variación de puestos (`↑ +N`, `↓ -N`, `=`) al conmutar entre *SecureGraph Score* y *CVSS Puro*. | PASS |
| **RF-06 (Manejo de valores nulos OSV)** | Ordenamiento de hallazgos con `cvss: null` (`UNKNOWN`) al final en vista CVSS y desempate por `id` ascendente alineado al backend. | PASS |
| **RF-07 (Topología DAG y Filtros)** | Cálculo BFS de niveles (`0..N`), poda de ramas seguras preservando nodos puente en *"Solo Rutas Vulnerables"* y reconstrucción de ruta desde la raíz. | PASS |
| **RF-08 (Exportación JSON)** | Nomenclatura determinista del archivo descargado (`securegraph-reporte-analisis-<id>-<score\|cvss>.json`). | PASS |
| **Accesibilidad y Diseño Responsive** | Auditoría estática de hojas de estilo y componentes verificando **0 unidades rígidas `px`** (uso exclusivo de `rem`). | PASS |

---

## 2. Matriz de Pruebas Funcionales End-to-End y Usabilidad en Navegadores

Se verificó el circuito operativo completo tanto en **Modo Mock (Contrato REST v1.0)** como integrado al **Modo API Real (`http://localhost:8080/api`)**, validando renderizado HTML5/SVG, persistencia de modo en `localStorage` y descarga de reportes `Blob` en motores **Chromium (Google Chrome)**, **Gecko (Mozilla Firefox)** y **WebKit (Safari)**.

| ID | Flujo / Pantalla Evaluada | Pasos ejecutados | Resultado esperado y verificado | Estado |
| :---: | :--- | :--- | :--- | :---: |
| **PF-01** | **Persistencia de Modo Mock / API Real** (`AppComponent`) | Alternar modo en barra superior y recargar página (`Cmd+R` / `F5`). | El modo elegido persiste en `localStorage` y el `router-outlet` recarga la vista activa sin requerir navegación manual. | **OK** |
| **PF-02** | **Alta y Listado de Proyectos (`RF-01`)** (`/proyectos`) | Crear proyecto con nombre válido, probar contador `100/100` y navegar con *"Subir SBOM"* y *"Ver Análisis"*. | Validación reactiva del botón, actualización del inventario y preselección por `?proyectoId=` / `?analysisId=`. | **OK** |
| **PF-03** | **Importación y Previsualización SBOM (`RF-02`)** (`/carga-sbom`) | Arrastrar (`Drag & Drop`) `sample-maven-cyclonedx.json` y probar rechazo con `package.json`. | Tarjeta verde de previsualización en archivos CycloneDX válidos; bloqueo del botón y alerta descriptiva en archivos inválidos. | **OK** |
| **PF-04** | **Comparador Score vs. CVSS y Filtros (`RF-06`)** (`/dashboard`) | Alternar entre *SecureGraph Score* y *Severidad CVSS Pura*; filtrar por tarjetas métricas y selector (`LOW`). | Intercambio inmediato de prioridades con badges `↑`/`↓`, banner resumen y estado vacío con acción de limpieza cuando no hay coincidencias. | **OK** |
| **PF-05** | **Exploración del Grafo DAG (`RF-07`)** (`/grafo`) | Seleccionar nodos vulnerables, activar *"Solo Rutas Vulnerables"* y buscar por texto. | Curvas Bézier resaltando ancestros e hijos del nodo activo, encabezados por nivel (`0..N`) y ruta clickeable en el inspector lateral. | **OK** |
| **PF-06** | **Descarga y Vista Previa JSON (`RF-08`)** (`/dashboard`) | Ejecutar *"Exportar Informe JSON"* en criterio `score` y `cvss`; abrir *"Previsualizar JSON"*. | Descarga efectiva del archivo `.json` en Chrome/Firefox/Safari (montaje seguro en `document.body`), banner de confirmación y copia al portapapeles. | **OK** |
| **PF-07** | **Adaptabilidad Responsive (`rem`)** | Redimensionar ventana en escritorio (`90rem`), tablet (`60rem`) y móvil (`24.375rem`). | Grillas adaptativas sin desbordes horizontales ni pérdida de legibilidad gracias al uso integral de unidades relativas `rem`. | **OK** |

---

## 3. Revisión final (29/12/2026)

La suite tiene **13 casos, todos aprobados**. La sección 2 registra las pruebas manuales del equipo. En esta revisión se repitió el recorrido completo con Playwright **solo en Chromium**, a 1440, 1024 y 390 px de ancho, sin desbordes horizontales. Se corrigió lo siguiente:

* Los errores del servidor se mostraban siempre como falla de comunicación. Ahora se muestra el motivo real, y la caída del backend se distingue de una lista vacía.
* Con un filtro de severidad activo, la variación de puesto se calculaba solo entre las filas visibles. Ahora usa el puesto global.
* *"Ver Grafo Completo"* no quitaba el filtro de rutas vulnerables.
* La vista previa contaba nodos con dependencias en lugar de relaciones.
* El *Modo Mock* mostraba puntajes que no salían de la fórmula.
* La explicación de cada hallazgo pasó a una segunda fila, debajo del hallazgo.
* Un SBOM sin `specVersion`, sin componente raíz o de más de 15 MB se rechaza antes de enviarlo.
