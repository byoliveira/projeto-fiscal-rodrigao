# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository shape

This repo is **a single self-contained HTML file** (`auditoria-sped-sefaz (31).html`, ~9.8k lines). All HTML, CSS, and JavaScript for the app live inside that one file. There is no package manager, no build step, no test suite, no server, and no git history. The filename will likely be renamed/versioned over time (the `(31)` is a download suffix).

External runtime dependencies are pulled from CDN inside `<head>`:

- SheetJS (`xlsx` 0.18.5) — reads SEFAZ planilhas and writes the Excel exports.
- Chart.js 4.4.1 — dashboard charts on the "Painel de Resultados" page.

### Running / developing

Open the HTML file directly in a browser (e.g. `open "auditoria-sped-sefaz (31).html"`). The app runs entirely client-side: files are read with `FileReader` and never leave the page. There are no commands to build, lint, or test.

When you edit, reload the browser tab. Because everything is one file, there is no module reloading — just hard-reload.

## What the app does

Brazilian fiscal audit tool (UI is pt-BR). It cross-checks **SPED Fiscal** `.txt` against the **SEFAZ** XLSX export of authorized/cancelled notes for a given competence (month + UF; default UF is `32` = ES). It then reports divergences (missing on either side, value mismatches, cancellation mismatches, wrong competence, etc.) and offers assisted-correction workflows that regenerate a fixed SPED `.txt`.

## Architecture inside the file

### 9 pages, one navigation function

The UI is a SPA-style set of nine `<div class="page" id="page-N">` blocks (N=0..8), all rendered in the DOM at once and toggled via `.active`. The single dispatcher is `irParaAba(idx, el)` (~line 3403), which also drives sidebar highlight (`#si-N`), topbar title (array at line 3411), and lazy-renders per-tab content (`renderizarPainel`, `filtrarTabela`, `icmsRenderizarFiltros`, `competeRenderizarFiltros`, `xsVerificarPronto`, `tgIniciar`).

| idx | Page                 | Module prefix                                                | Purpose                                                |
| --: | -------------------- | ------------------------------------------------------------ | ------------------------------------------------------ |
|   0 | Configuração         | (config on `APP.config`)                                     | Competence/UF + ramo + benefício fiscal                |
|   1 | Importar Arquivos    | `handleSped`, `handleSefaz`                                  | Drag-drop SPED `.txt` + SEFAZ `.xls(x)`                |
|   2 | Processamento        | `iniciarProcessamento`                                       | Runs the main SEFAZ×SPED cross-check                   |
|   3 | Painel de Resultados | `renderizarPainel`                                           | KPI cards + Chart.js charts                            |
|   4 | Relatório Detalhado  | `filtrarTabela`, `sortTable`, `exportarExcel`, `exportarPDF` | Table + filters + exports                              |
|   5 | CFOP/CST ICMS        | `icms*`                                                      | C100+C170-level fiscal rules audit                     |
|   6 | COMPETE Atacadista   | `cmp*` + `COMPETE` state                                     | ES-specific benefit-fiscal classification              |
|   7 | XML × SPED           | `xs*` + `XMLSPED` state                                      | NF-e/CT-e XML vs SPED reconciliation                   |
|   8 | Correção Assistida   | `tg*` + `ca*` + `zi*`                                        | Build queue of fixes, regenerate corrected SPED `.txt` |

### Global state singletons

All state lives on top-level `const` objects (search by name to find them):

- `APP` (~line 3379) — root state: `config`, `arquivos.{sped,sefaz,sefaz2}`, `dados.*`, `resultado[]`, `abaAtual`, `charts`.
- `UF_SIGLAS` — IBGE code → UF sigla map used for chave-validation.
- `COD_SIT_SPED` + `isSituacaoRegularSped` / `isSituacaoCanceladaSped` — SPED situation codes.
- `ICMS` (~line 4077) — CFOP/CST audit state + helpers (`icmsLerSped`, `icmsAplicarRegras`).
- `COMPETE` + `CMP_CARGA_REF = 7.0` (~line 4451) — ES atacadista benefit logic; classifies entradas/saídas into **Bloco 1 / Bloco 2 / Fora do Regime** based on CFOP nature, CST, and carga efetiva.
- `XMLSPED` — XML × SPED state; `xsParseXml` handles both NF-e (`infNFe`) and CT-e (`infCte`).
- `TG` (~line 8172) — "Troca / de-para" queue (CFOP/CST/Status/Just substitutions).
- `CA` — apontamentos individuais on page 8.
- `ZI` (~line 8829) + `ZI_CAMPOS` / `ZI_CAMPO_MAPA` — "Zerar imposto" bulk-zero workflow over SPED tax fields.

State is mutated directly; there is no reactive layer. After mutating, the relevant `…Renderizar…` / `…Filtrar…` function must be called manually.

### Naming conventions to expect

Prefixes act as the module boundary. When extending, **match the prefix of the page you're touching** — `icms*`, `cmp*`, `xs*`, `tg*`, `ca*`, `zi*`. The main SEFAZ×SPED flow uses bare names (`lerSped`, `iniciarProcessamento`, `renderizarPainel`, `filtrarTabela`, `exportarExcel`, `exportarPDF`).

### Core data shapes

- **SPED `|C100|` parsing** (`lerSped`, ~line 3622): field layout documented inline at lines 3629–3630. The main audit filters `ind_emit !== '0'` (own issuance only); the ICMS module (`icmsLerSped`) keeps both entradas and saídas and pairs each `|C170|` line with its preceding `|C100|`.
- **SEFAZ Excel parsing** (`lerExcel` + `identificarColunas`, ~line 3653): header matching is fuzzy — it normalizes column names (lowercase, strip diacritics, strip non-alphanum) and looks for substring matches against synonym lists (`chave`/`chaveacesso`/`chnfe`/..., `situacao`/`status`/..., etc.). To support a new column variant, add a term to the relevant list in `mapeamentos`.
- **44-digit access key** is the join key everywhere — built by `normalizarChave` (strips non-digits) and split by `extrairInfoChave` (UF, year, month, competência).

### The main cross-check (`iniciarProcessamento`, ~line 3731)

Builds three `Map`s keyed by chave (SPED, SEFAZ-current-month, SEFAZ-next-month), then for every SEFAZ key emits one result row classified into:

`CONCILIADA` · `AUSENTE NO SPED` · `AUSENTE NA SEFAZ` · `DIVERGÊNCIA DE VALOR` · `CANCELADA COM DIVERGÊNCIA` · `DIVERGÊNCIA DE SITUAÇÃO` · `COMPETÊNCIA INCORRETA` · `MÊS SEGUINTE` · `CANCELADA - SEM SPED`

with `gravidade` ∈ `ALTA / MÉDIA / BAIXA / OK`. SEFAZ situation is matched by lowercase substring (`autoriza`/`ativo` → autorizada; `cancel` → cancelada), not by exact code — keep this in mind when adding statuses. Value-divergence uses `APP.config.tolerancia` (default 0.01).

### Exports

- Excel: `XLSX.utils.aoa_to_sheet` with hand-built cell styles (see `ws(rows, cols)` helpers inside each `…ExportarExcel` function).
- PDF: opens a new window with print-CSS-styled HTML and calls `window.print()` — there is no PDF library. Don't add one without reason.

### Corrected-SPED generation (page 8)

`caGerarTxt` / `tgGerarTxt` / `tgAplicarESalvar` rebuild the SPED `.txt` line-by-line, applying queued substitutions and zeroing operations. C170 line mutation logic lives in `caAplicarCorrecoesTxt` and `tgAplicarESalvar`; ZI uses `ZI_CAMPOS` (which fields are editable + `exigeRecalculo` flag) and `ZI_CAMPO_MAPA` (how to read current values from apontamentos).

## Editing guidance specific to this codebase

- **Stay inside the one HTML file.** Don't introduce build tooling, modules, or extracted CSS/JS unless explicitly asked — the design intent is a single distributable artifact a tax auditor opens locally.
- **Keep UI text in pt-BR.** Status labels, gravidade levels, and column headers are matched by string in multiple places — renaming a status requires sweeping the file. Search for the literal Portuguese string before changing it.
- **Page-8 has three overlapping modules** (`tg*`, `ca*`, `zi*`) that share state via `caCarregarApontamentos` / `tgSincronizarCA`. When touching one, check the sync hooks in `tgTabSwitch` (~line 8213).
- The 1900/2000-row warning around SEFAZ planilhas is intentional — SEFAZ exports cap at ~2000 rows, so files near the limit may be truncated. Preserve `alerta2000` behavior.
