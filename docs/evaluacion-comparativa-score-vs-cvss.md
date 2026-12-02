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
| **Lote B** | `samples/ordenes-api-inversion-cyclonedx.json` | `ordenes-transaccionales-api@1.2.0` | 6 | 4 | Demostración de **inversión de prioridad (`Δ Rank`)** entre vulnerabilidades `HIGH` directas activas y una vulnerabilidad `CRITICAL` transitiva profunda excluida. |
| **Lote C** | `samples/inventario-limpio-cyclonedx.json` | `catalogo-consulta-service@2.0.0` | 2 | 1 | Grupo de control sin vulnerabilidades conocidas (`0` falsos positivos y verificación de estado vacío limpio). |

---

## 3. Resultados Experimentales

### 3.1 Escenario 1 — Lote A (`facturacion-core-service`)

Al importar `samples/sample-maven-cyclonedx.json` contra PostgreSQL 16 y la API pública de OSV (`POST /api/proyectos/{id}/analisis`), se obtienen **27 hallazgos reales** distribuidos en `2 CRITICAL`, `8 HIGH` y `17 MEDIUM`. Tomando el hallazgo principal de cada componente vulnerable representativo:

| Componente Maven | CVE Representativo | Relación y Nivel ($d$) | Alcance | CVSS Base | Orden CVSS | Cálculo `SecureGraphScoreEngine` | SecureGraph Score | Orden Score |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- | :---: | :---: |
| `org.apache.logging.log4j:log4j-core:2.14.1` | `CVE-2021-44228` | Directa ($d = 1$) | `required` | **10.0** (`CRITICAL`) | **#1** | $1.00 \times (70 + 15 + 10 + 5)$ | **100.0** | **#1 (`=`)** |
| `org.yaml:snakeyaml:1.30` | `CVE-2022-1471` | Transitiva ($d = 2$) | `required` | **8.3** (`HIGH`) | **#2** | $0.83 \times (70 + 7.5 + 0 + 5)$ | **68.5** | **#2 (`=`)** |
| `com.fasterxml.jackson.core:jackson-databind:2.13.4.2` | `CVE-2022-42003` | Transitiva ($d = 2$) | `required` | **7.5** (`HIGH`) | **#3** | $0.75 \times (70 + 7.5 + 0 + 5)$ | **61.9** | **#3 (`=`)** |
| `org.apache.logging.log4j:log4j-api:2.14.1` | `GHSA-qv9r-c865-cp47` | Transitiva ($d = 2$) | `required` | **6.3** (`MEDIUM`) | **#4** | $0.63 \times (70 + 7.5 + 0 + 5)$ | **52.0** | **#4 (`=`)** |

**Observación del Escenario 1:** Cuando una vulnerabilidad de severidad máxima (`10.0`) reside además en una dependencia directa requerida (`d = 1`), *SecureGraph Score* preserva el primer lugar (`100.0 / 100`), mientras cuantifica con precisión la brecha de exposición real (`100.0` vs. `68.5`, una distancia de **31.5 puntos**) frente a dependencias transitivas arrastradas por `spring-boot-starter`.

---

### 3.2 Escenario 2 — Lote B (`ordenes-transaccionales-api` — Inversión de Prioridad)

En proyectos empresariales reales es frecuente que una vulnerabilidad de puntaje CVSS crítico (`9.8 CRITICAL`) aparezca en una biblioteca arrastrada a múltiples saltos transitivos y marcada como `excluded` u `optional`, mientras que librerías directas de serialización en uso activo (`required`, `d = 1`) presentan fallos de severidad alta (`8.3` y `7.5`).

Al evaluar los hallazgos principales del **Lote B (`ordenes-api-inversion-cyclonedx.json`)**:

| Componente Maven | CVE Principal | Relación y Nivel ($d$) | Alcance | CVSS Base | Puesto en CVSS Puro | Cálculo `SecureGraphScoreEngine` | SecureGraph Score | Puesto en SecureGraph Score | Variación (`Δ Rank`) |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :---: |
| `org.yaml:snakeyaml:1.30` | `CVE-2022-1471` | **Directa ($d = 1$)** | `required` | 8.3 (`HIGH`) | #2 | $0.83 \times (70 + 15 + 10 + 5)$ | **83.0** | **#1** | **`↑ +1 puesto`** |
| `com.fasterxml.jackson.core:jackson-databind:2.13.4.2` | `CVE-2022-42003` | **Directa ($d = 1$)** | `required` | 7.5 (`HIGH`) | #3 | $0.75 \times (70 + 15 + 10 + 5)$ | **75.0** | **#2** | **`↑ +1 puesto`** |
| `org.apache.commons:commons-text:1.9` | `CVE-2022-42889` | **Transitiva ($d = 4$)** | `excluded` | **9.8 (`CRITICAL`)** | **#1** | $0.98 \times (70 + 3.75 + 0 + 0)$ | **72.3** | **#3** | **`↓ -2 puestos`** |

**Demostración de valor técnico:**
1. **Con una herramienta tradicional ordenada por CVSS Puro**, el equipo de desarrollo dedica su primer esfuerzo a investigar `commons-text:1.9` (`#1`, `CVSS 9.8`), pese a encontrarse a **4 niveles de distancia topológica** (`ordenes-api` $\rightarrow$ `spring-boot-starter` $\rightarrow$ `slf4j-api` $\rightarrow$ `commons-lang3` $\rightarrow$ `commons-text`) y con alcance `excluded`.
2. **Con SecureGraph Score**, las dos dependencias **directas y requeridas** en el `pom.xml` principal (`snakeyaml` con `83.0` y `jackson-databind` con `75.0`) ascienden automáticamente a las posiciones **`#1`** y **`#2`**, relegando la dependencia transitiva profunda excluida al puesto **`#3`** (`72.3`), y explicando en lenguaje natural las cuatro razones exactas de dicha decisión.

---

### 3.3 Escenario 3 — Lote C (`catalogo-consulta-service` — Control sin Falsos Positivos)

Al analizar `samples/inventario-limpio-cyclonedx.json` (integrado por `slf4j-api:2.0.16` y `commons-lang3:3.17.0`):
* **Componentes procesados:** `2` librerías directas + `1` nodo raíz (`MODULE`).
* **Vulnerabilidades reportadas por OSV:** `0`.
* **Comportamiento en UI:** El Dashboard presenta las métricas en `0` y el estado informativo *"Este análisis no detectó vulnerabilidades conocidas en las dependencias"*, y el filtro *"Solo Rutas Vulnerables"* en `/grafo` informa ausencia de caminos comprometidos sin producir errores.

---

## 4. Reproducibilidad Paso a Paso

1. Levantar la infraestructura local (`docker compose up -d db`), el servidor Spring Boot (`cd backend && mvn spring-boot:run`) y el cliente Angular (`cd frontend && npm start`).
2. En `http://localhost:4200/proyectos`, registrar los proyectos `facturacion-core-service`, `ordenes-transaccionales-api` y `catalogo-consulta-service`.
3. En `/carga-sbom`, adjuntar cada uno de los tres archivos ubicados en `samples/`.
4. En `/dashboard`, alternar entre **"SecureGraph Score (Contextual)"** y **"Severidad CVSS Pura"** para observar en tiempo real los indicadores de variación (`↑ +1`, `↓ -2`, `=`) y exportar ambos informes JSON mediante **"Exportar Informe JSON"**.
5. Adicionalmente, la validación estructural y el cálculo comparativo de los tres lotes se verifican de forma automatizada ejecutando `cd frontend && npm test`.
