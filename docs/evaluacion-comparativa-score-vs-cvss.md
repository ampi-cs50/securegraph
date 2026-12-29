# Evaluación Comparativa Experimental: SecureGraph Score vs. Severidad CVSS Pura

Documento técnico de validación experimental reproducible para el **Trabajo Final Integrador (TFI) — Grupo N.° 9**. Evalúa de forma empírica y determinista cómo el índice contextual **SecureGraph Score** (`RF-05`) modifica el orden de atención frente al enfoque tradicional basado exclusivamente en **CVSS Base** (`RF-06`).

---

## 1. Metodología y Modelo Matemático Evaluado

El motor de cálculo implementado en `SecureGraphScoreEngine.java` evalúa cada vulnerabilidad detectada sobre el Grafo Acíclico Dirigido (DAG) aplicando la fórmula exacta con redondeo decimal `HALF_UP`:

$$\text{SecureGraph Score} = \text{redondear}\left(S \times \left(70 + \frac{15}{d} + 10 \cdot D + 5 \cdot A\right),\ 1\right)$$

Donde:
* **$S \in [0, 1]$ (Factor de Severidad):** $\text{CVSS} / 10$ cuando existe puntaje numérico válido, o ponderación cualitativa determinista (`CRITICAL = 0.95`, `HIGH = 0.80`, `MEDIUM = 0.55`, `LOW = 0.20`, `UNKNOWN = 0.35`, `NONE = 0.0`).
* **$d \ge 1$ (Profundidad Topológica Mínima):** calculada mediante consulta SQL recursiva (`WITH RECURSIVE`) desde el nodo raíz (`MODULE`, nivel 0). Si el nodo está desconectado, el término $15/d$ vale $0$.
* **$D \in \{0, 1\}$ (Carácter Directo):** $1$ si el módulo raíz declara directamente la dependencia (`nivel 1`); $0$ si es transitiva.
* **$A \in \{0,\ 0.5,\ 1\}$ (Alcance Declarado en SBOM):** `required = 1.0` ($+5$ pts), `optional` o ausente $= 0.5$ ($+2.5$ pts), `excluded = 0.0` ($0$ pts).

---

## 2. Lotes SBOM CycloneDX Reproducibles (`samples/`)

Se diseñaron y almacenaron en el directorio `samples/` tres inventarios **CycloneDX v1.5 JSON** válidos frente al esquema oficial de OWASP:

| Lote | Archivo en Repositorio | Módulo Raíz (`application`) | Librerías | Niveles DAG | Objetivo del Escenario |
| :---: | :--- | :--- | :---: | :---: | :--- |
| **Lote A** | `samples/sample-maven-cyclonedx.json` | `facturacion-core-service@1.0.0` | 5 | 2 | Separación de criticidad directa (`log4j-core` nivel 1) frente a dependencias transitivas (`snakeyaml`, `jackson-databind`). |
| **Lote B** | `samples/ordenes-api-inversion-cyclonedx.json` | `ordenes-transaccionales-api@1.2.0` | 7 | 4 | Demostración de **inversión de prioridad (`Δ Rank`)** entre vulnerabilidades `HIGH` directas activas y una vulnerabilidad `CRITICAL` transitiva profunda excluida. |
| **Lote C** | `samples/inventario-limpio-cyclonedx.json` | `catalogo-consulta-service@2.0.0` | 2 | 1 | Grupo de control sin vulnerabilidades conocidas (`0` falsos positivos y verificación de estado vacío limpio). |

---

## 3. Resultados Experimentales

> **Origen de los datos.** Los resultados corresponden a los avisos de OSV para Maven publicados al 28/12/2026. En la revisión final se consultó una réplica local del exportador oficial de OSV (`osv-vulnerabilities`, ecosistema Maven) que responde con el formato de `POST /v1/query`, porque el entorno de prueba no tenía salida a `api.osv.dev`. La réplica reprodujo los 27 hallazgos que el equipo había obtenido antes contra la API pública con el Lote A. OSV incorpora avisos nuevos de forma continua, por lo que los totales pueden variar en ejecuciones posteriores.

### 3.1 Escenario 1 — Lote A (`facturacion-core-service`)

Se obtienen **27 hallazgos** (`2 CRITICAL`, `8 HIGH`, `17 MEDIUM`). El hallazgo de mayor puntaje de cada componente es:

| Componente Maven | CVE | Nivel ($d$) | Alcance | CVSS | Puesto CVSS | Cálculo | Score | Puesto Score |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- | :---: | :---: |
| `log4j-core:2.14.1` | `CVE-2021-44228` | Directa (1) | `required` | 10.0 | #1 | $1.00 \times (70 + 15 + 10 + 5)$ | **100.0** | **#1** |
| `snakeyaml:1.30` | `CVE-2022-1471` | Transitiva (2) | `required` | 8.3 | #4 | $0.83 \times (70 + 7.5 + 0 + 5)$ | **68.5** | **#6** |
| `jackson-databind:2.13.4.2` | `CVE-2026-54512` | Transitiva (2) | `required` | 8.1 | #5 | $0.81 \times (70 + 7.5 + 0 + 5)$ | **66.8** | **#7** |
| `log4j-api:2.14.1` | `CVE-2026-49844` | Transitiva (2) | `required` | 6.3 | #21 | $0.63 \times (70 + 7.5 + 0 + 5)$ | **52.0** | **#21** |

Los puestos se cuentan sobre los 27 hallazgos. Log4Shell conserva el primer lugar en ambos criterios. Dos avisos `MEDIUM` (CVSS 6.9) de `log4j-core`, dependencia directa, obtienen 69.0 y pasan delante de `snakeyaml` (CVSS 8.3, transitiva).

---

### 3.2 Escenario 2 — Lote B (`ordenes-transaccionales-api` — Inversión de Prioridad)

Se obtienen **20 hallazgos** (`1 CRITICAL`, `7 HIGH`, `12 MEDIUM`), de los cuales **15 cambian de puesto** entre un criterio y otro. Hallazgos representativos:

| Componente Maven | CVE | Nivel ($d$) | Alcance | CVSS | Puesto CVSS | Cálculo | Score | Puesto Score | Variación |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :---: |
| `snakeyaml:1.30` | `CVE-2022-1471` | Directa (1) | `required` | 8.3 | #2 | $0.83 \times (70 + 15 + 10 + 5)$ | **83.0** | **#1** | `↑ +1` |
| `jackson-databind:2.13.4.2` | `CVE-2026-54512` | Directa (1) | `required` | 8.1 | #3 | $0.81 \times (70 + 15 + 10 + 5)$ | **81.0** | **#2** | `↑ +1` |
| `commons-text:1.9` | `CVE-2022-42889` | Transitiva (4) | `excluded` | **9.8** | **#1** | $0.98 \times (70 + 3.75 + 0 + 0)$ | **72.3** | **#8** | `↓ -7` |
| `commons-lang3:3.12.0` | `CVE-2025-48924` | Transitiva (3) | `optional` | 6.5 | #14 | $0.65 \times (70 + 5 + 0 + 2.5)$ | **50.4** | **#20** | `↓ -6` |

1. **Con CVSS puro**, la revisión empieza por `commons-text:1.9`, que está a cuatro niveles de la raíz (`spring-boot-starter` $\rightarrow$ `slf4j-api` $\rightarrow$ `commons-lang3` $\rightarrow$ `commons-text`) y con alcance `excluded`.
2. **Con SecureGraph Score**, los siete hallazgos `HIGH` de las dos dependencias directas y requeridas pasan al frente y `commons-text` queda en el puesto 8.

El Lote B es un inventario **sintético**: la cadena que lleva a `commons-text` se armó para ejercitar la fórmula y no reproduce el árbol real de `spring-boot-starter`. El experimento muestra que el puntaje se comporta como fue diseñado; no demuestra por sí solo que el nuevo orden reduzca el riesgo en proyectos reales.

---

### 3.3 Escenario 3 — Lote C (`catalogo-consulta-service` — Control sin Falsos Positivos)

Al analizar `samples/inventario-limpio-cyclonedx.json` (integrado por `slf4j-api:2.0.16` y `commons-lang3:3.20.0`):
* **Componentes procesados:** `2` librerías directas + `1` nodo raíz (`MODULE`).
* **Vulnerabilidades reportadas por OSV:** `0`.
* **Comportamiento en UI:** El Dashboard presenta las métricas en `0` y el estado informativo *"Este análisis no detectó vulnerabilidades conocidas en las dependencias"*, y el filtro *"Solo Rutas Vulnerables"* en `/grafo` informa ausencia de caminos comprometidos sin producir errores.

---

## 4. Reproducibilidad Paso a Paso

1. Levantar la infraestructura local (`docker compose up -d db`), el servidor Spring Boot (`cd backend && mvn spring-boot:run`) y el cliente Angular (`cd frontend && npm start`).
2. En `http://localhost:4200/proyectos`, registrar los proyectos `facturacion-core-service`, `ordenes-transaccionales-api` y `catalogo-consulta-service`.
3. En `/carga-sbom`, adjuntar cada uno de los tres archivos ubicados en `samples/`.
4. En `/dashboard`, alternar entre **"SecureGraph Score (Contextual)"** y **"Severidad CVSS Pura"** para observar en tiempo real los indicadores de variación (`↑ +1`, `↓ -7`, `=`) y exportar ambos informes JSON mediante **"Exportar Informe JSON"**.
5. Adicionalmente, la validación estructural y el cálculo comparativo se verifican de forma automatizada ejecutando `cd frontend && npm test`.
