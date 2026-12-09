# Desktop parity UI (intro + combined layout)

Implement `design/go-desktop-parity/01-intro-guino.html` (intro) and `design/go-desktop-parity/05-combinado.html` (app layout) in the real Expo / React Native stack, as close to the canvas as possible. Tokens: `design/system.md`. Brand art: layered badge + wordmark glyphs from `osdy-code-desktop/crates/app/assets/brand/` (already extracted inline in `design/go-desktop-parity/src/badge.svg.html` and `wordmark.svg.html`).
Branch: `feat/desktop-parity-ui` (stacked on `feat/ux-ui-osdy-identity`). SVG rendering: `react-native-svg` 15.16.0 (added with `npx expo install`; needs a dev-client rebuild).

## Specs

- **S1** (L1): "quiero que el logo este como en el proyecto osdy code y que tenga su animacion con la cabeza y guinando el ojo" — badge rendered from the desktop's layers (disc, fur, inner ears, amber tuft, brows/cheeks, muzzle, nose, code eyes) with eye masks: idle bob, blink at 4.85–5 s and wink at 9.3–10 s of a 10 s period, hop + wink + comet flash after the wordmark's last key, as in `01-intro-guino.html`.
- **S2** (L1): "el Osdy Code_ aparece demasiado pequeno" — intro wordmark uses the desktop glyphs ("Osdy" `#7aa2f7`, "Code" `#bb9af7`, amber cursor `#e0af68`), ~316 px wide on a 390 px phone, typed glyph by glyph with the desktop key times.
- **S3** (L1, L8): "el Conocimiento de Senior, corazon de Junior no tiene el mismo estilo y calidez que tiene el proyecto desktop" + "a la intro yo le quitaria el segundo Osdy Code: podriamos dejar en ambar lo de conocimiento de Senior, corazon de Junior" — no "Osdy Code:" line; the tagline (~22 px, two lines "Conocimiento de Senior," / "Corazón de Junior") extra-bold in amber `#e0af68`, each character rising with a spring at 25 ms per char, then the pink pixel heart drops and beats; paw and note particles from keys and mouth.
- **S4** (L2): "yo lo dejaria en 4.6 s y que se toque para iniciar" — intro timing: write 0.15 s, tagline 2.35 s, heart 3.20 s; it does not auto-dismiss: it holds the final frame (bob, wink, breathing cursor) with a pulsing "Tocá para empezar"; a tap while animating jumps to the final frame, a tap on the final frame dissolves (~0.6 s) into the app. Reduced motion: final frame static with the hint.
- **S5** (L3): "si vamnos con el 05 de momento quiero que quede lo mas igual posible al canva" — the app follows `05-combinado.html`:
  - **Inicio**: top row with workspace chip (mini badge + workspace name + chevron, opens the drawer) and desktop connection chip; greeting hero with badge and playful hint; summary counts; "Necesita tu atención" card for pending dialogs (Permitir / Ver / Denegar); "En curso" agent cards; bottom tab bar Inicio · Historial · (+ Nueva sesión) · Escritorios · Cuenta.
  - **Workspaces (cajón)**: drawer over the dimmed screen with badge + "Osdy Code_" header, desktop card, search, accordion of workspaces (avatar, name, tab count, +) with tab rows (live / waiting / done / idle markers, selected row with accent stripe).
  - **Sesión**: pushed screen without the bottom tab bar: back, workspace chip (opens drawer), horizontal tab strip, + tab, status subbar, desktop-style transcript (user bubble right, flat assistant with live rose line, thinking row, collapsed tool lines, shell card with well), right rail, composer card (clip, model, effort, context ring, send/stop).
  - **Historial**: title, scope segment "Este proyecto / Todos los proyectos", day groups, rows with icon tile, title, meta, current row stripe + "actual" chip; bottom tab bar with Historial active.
- **S6** (truthfulness, from L3 data map): elements with no data source in the protocol (user name, per-agent model, completed-today count, history excerpt/model) are not faked: they are omitted or replaced by derivable data (counts from agent `light`, session `messageCount`/`modified`). Existing simulated previews (composer model/effort/context, account) stay as they are today.

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S1–S4 | worker — brand + intro: `src/ui/brand/**`, `src/ui/Brand.tsx`, `src/ui/Intro.tsx`, intro tests (focused suite 8/8; device check pending) | 4347fb3 |
| T2 | S5 S6 | worker — shell: icons, bottom tab bar, Inicio (Home) screen, workspace drawer, navigation in `App.tsx`, `strings.ts` (175/175 tests, typecheck ok; attention card reuses DialogCard so confirms read Sí/No) | 9aa9660 |
| T3 | S5 | worker — session restyle: `AgentScreen.tsx` header/tab strip/subbar/transcript/rail/composer card (178/178; diff counts and shell duration omitted: not in protocol v1) | b00ade7 |
| T4 | S5 S6 | worker — Historial restyle (`SessionsScreen.tsx`) + Escritorios/Cuenta tab screens (181/181) | 69ff54f |
| T5 | S1–S6 | verify — independent verifier (Risk: item 5): S1–S4, S6 pass; S5 failed (2nd idle agent unreachable < 600 dp) → fixed in T7; native build pending | — |
| T7 | S5 | inline — drawer lists each agent of a multi-agent started tab (RED→GREEN, 182/182) | d3b0c53 |
| T6 | S1–S6 | device — `npm run android` dev-client rebuild + on-device check | |

## Log

- **L1** (user): "quiero mejorar el ux/ui de la aplicacion, quiero un app que parezca mucho a lo que tenemos en osdy code pero version mobile /Users/osdy/Documents/GitHub/osdy-code-desktop , quiero mejorar la ui y la ux, por ejemplo la animacion del inicio del app se ve fea quiero que el logo este como en el proyecto osdy code y que tenga su animacion con la cabeza y guinando el ojo, el Osdy Code_ aparece demasiado pequeno y el Conocimiento de Senior, Corazon de Junior  no tiene el mismo estilo y calidez que tiene el proyecto desktop comenzaria con esas cosas puntuales y quiero que me propongas dise;o para la aplicacion como tal y al seleccionar ese hacer tal cual me lo ense;es en el canva"
- **L2** (user): "ok el intro me encanta asi como me lo propones, yo lo dejaria en 4.6 s y que se toque para iniciar, ahora para lo otro no se si podriamos hacer una combinacion entre 1 y 2 porque me gustan los menus del 2 y me gusta el acceso a los workspace del 1 y me gusta tambien la seccion de inicio del 2 dame una sola propuesta antes de comenzar"
- **L3** (user): "si vamnos con el 05 de momento quiero que quede lo mas igual posible al canva luego vamos a ir haciendo ajustes en el camino"
- **L4** (decision): design `design/go-desktop-parity/` — chosen artboard `05-combinado.html` (+ intro `01-intro-guino.html`); `02-gemelo-desktop`, `03-inicio-calido`, `04-consola-una-mano` are alternatives. Desktop's banner has a vertical bob, not a head tilt.
- **L5** (decision): add `react-native-svg` (Expo SDK 58 compatible 15.16.0) to render the layered badge, glyph wordmark and icons crisply; requires rebuilding the Android dev client (`npm run android`).
- **L6** (user decision): the "+ Nueva sesión" controls (tab bar and drawer "+") have no protocol support (`start_tab` only builds existing restored tabs; no create-tab command). User chose: "Dejar el «+» deshabilitado por ahora" — render them as in the canvas but disabled, with an accessible hint that new sessions are created on the desktop; wire them later. Starting an unstarted restored tab from its own row stays available.
- **L7** (verify): T5 verdict fail on S5 only — second idle agent of a started tab unreachable on phones; fixed in T7. Accepted deviations from canvas (S6 / data): greeting without name, "Inactivas" count, DialogCard Sí/No, no diff counts/durations/history excerpts, paw instead of completed check. Pre-existing: react-native 0.88.1 vs expected 0.88.2.
- **L8** (user): "hasta ahora solo tenemos la intro? a la intro yo le quitaria el segundo Osdy Code: podriamos dejar en ambar lo de conocimiento de Senior, corazon de Junior."
