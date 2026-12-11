# gentle_ui surfaces in Osdy Code Go

The desktop's generative UI surfaces (`gentle_ui`: diagram, table, form, checklist, kanban, chart, sequence, erd, state, timeline, html, review) shown and used from the phone's chat, edits going back to the agent as on the desktop.
Branches: phone and desktop `feat/remote-preview-chat-engram` (continuing). Protocol: `osdy-code-desktop/docs/remote-protocol.md` first, then desktop, then phone `src/protocol.ts`.

## Specs

- **S1** (user, L1): "todas estas no funcionan desde el go" — the screenshot lists the 12 surfaces with what can be tried on the desktop: "Diagrama: Mover, renombrar, conectar y agrupar nodos; cambiar la dirección"; "Formulario: Los 9 tipos de campo (texto, área de texto, número, select, multiselect, radio, checkbox, slider, fecha). Las respuestas me llegan recién cuando tocás Enviar."; "Tabla: Ordenar, filtrar, seleccionar filas y editar celdas"; "Checklist ejecutable: Run, Run next, saltear pasos y reordenarlos. Si apretás Run, voy marcando cada paso a medida que lo hago."; "Kanban: Arrastrar tarjetas entre columnas; la columna \"En curso\" tiene límite 2"; "Gráfico: Líneas con 2 series. Es solo lectura: podés pasar el mouse por los valores."; "Secuencia: Mensajes entre participantes y un bloque loop"; "Modelo de datos: Tablas, columnas y las relaciones entre ellas"; "Máquina de estados: Estados y transiciones; el estado actual es Streaming"; "Timeline: Tareas con dependencias, un hito y el camino crítico"; "HTML interactivo: Un contador con +/–. \"Mandar al chat\" me envía el valor como mensaje."; "Review de cambios: Aceptar, rechazar o comentar cada bloque de cambios." — "Todo lo que cambies en cualquiera de ellas me llega como evento". Each of these works from the phone as on the desktop.
- **S2** (user, L2 choice): "Todo, HTML interactivo incluido" — scope: view all 12 kinds, use the interactive ones (form submit, table sort/filter/select/edit, checklist run/run next/skip/reorder, kanban move with column limits, review accept/reject/comment, diagram move/rename/connect/group/direction), and the html kind running with its bridge to the agent.
- **S3** (protocol, from the L3 exploration): the phone gets each surface's *current* snapshot `{id, version, kind, title, spec, closed}` from the desktop (it already holds them: `crates/app/src/features/genui/mod.rs` `GenUi.surfaces`, rebuilt from transcript `details` via `gentle_core::genui::snapshot`), never by replaying patches from 16 KiB-cut tool args. Transcript items that belong to a surface say which (`gentle_ui` tool items and `gentle-ui.event` messages carry the surface id and action) so the phone draws the surface inline where the desktop does and quiet lines elsewhere. For kinds the desktop exports (`gentle_core::genui::export`: SVG for diagram/chart, Mermaid for diagram/sequence/erd/state/timeline) the desktop may include that export so the phone does not re-implement layout.
- **S4** (protocol): user edits go back through a request that runs the same path as the desktop (`genui::event_command_json` + `SessionView::run_extension_command`, `/gentle-ui:event {id, version, changes, summary, spec, note?}`), never as a chat prompt; the response carries the extension's outcome `{ok, current | error}` (stale version / unknown id → `ok:false` with its error) so the phone shows the adopted spec or the error.
- **S5** (security): the html kind runs on the phone in a WebView isolated like the desktop's (`crates/core/src/genui/html.rs` CSP: `default-src 'none'`, scripts/styles `'self' 'unsafe-inline'` plus declared origins, `connect-src 'none'` unless `csp.connectDomains`; no access to the app, cookies, files or the network beyond the spec's `csp`), speaking the MCP Apps JSON-RPC bridge (`ui/initialize`, `ui/notifications/initialized`, `ui/notifications/tool-result` with `spec.data`, `ui/message`, `ui/update-model-context`, `ui/open-link`, `ui/notifications/size-changed`) whose outgoing messages go through S4.
- **S6** (AGENTS.md, both repos): phone checks `npm run typecheck`, `npm test`, `npx expo-doctor` (only the known react-native patch mismatch), lint adds no findings; desktop `cargo fmt`, `cargo clippy --workspace --all-targets --locked -- -D warnings`, `cargo test`. Native modules via `npx expo install` (dev build rebuilt). Theme roles only, touch targets ≥ 44 dp, Spanish default copy with English. Unknown kinds keep a placeholder; old desktops answer unknown methods → "update the desktop".

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| G1 | S3 S4 S6 | worker (desktop) — doc + surface ids on items + `genui_surfaces` snapshot (+ exports) + `genui_event` with outcome | |
| G2 | S1 S2 S3 S6 | worker (phone) — inline surface host, live refresh, native read-only renderers (table, form, checklist, kanban, chart, review) + WebView/Mermaid renderers (diagram, sequence, erd, state, timeline) | |
| G3 | S1 S2 S4 S6 | worker (phone) — interactions for form, table, checklist (run), kanban, review via `genui_event` | |
| G4 | S2 S4 S5 S6 | worker (phone) — html kind in an isolated WebView with the MCP Apps bridge. Risk: item 2 | |
| G5 | S1 S2 S4 S6 | worker (phone) — diagram edits (move, rename, connect, group, direction) | |
| G6 | S5 | verify — html sandbox and bridge | |

Order: G1 ∥ G2 (G2 builds against the shapes G1 documents), then G3, G4, G5; G6 after G4.

## Log

- **L1** (user): "todas estas no funcionan desde el go : [Image 1]" — Image 1: the desktop's table of the 12 `gentle_ui` surfaces quoted in S1.
- **L2** (user, choice): "Todo, HTML interactivo incluido".
- **L3** (evidence, exploration): the phone gets `gentle_ui` tool items as generic tool steps (args = call input pretty-printed, cut at 16 KiB; `update` args hold only patches; output = model summary); `gentle-ui.event` messages lose `details` (not in `card_details`); no genui data in the protocol; `prompt` is the wrong path for `/gentle-ui:event` (adds a user turn). Desktop: snapshots in `GenUi.surfaces` (`genui/mod.rs:258,314`), edits sent by `PanelView::send` (`genui/panel.rs:662`) → `run_extension_command` (`session/rpc.rs:1622`), outcome widget `gentle-ui.outcome {id, version, ok, current|error}`; exports `export::render` (`crates/core/src/genui/export.rs:182-220`); html hosting `crates/core/src/genui/html.rs`, `docs/integrations.md:484-561`.
