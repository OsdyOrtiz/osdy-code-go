# Go UI parity

Phone UI refresh plus desktop parity for git, file reading and Pal selection.
Spans two repos: `osdy-code-desktop` (protocol doc, Rust handlers) and `OsdyCodeGo` (types, screens).
Branches: `feat/go-ui-parity` in OsdyCodeGo; `feat/remote-git-files-pal` in osdy-code-desktop.

## Specs

- S1 — "quiero mejorar como se muestra el acerca de, quiero algo mucho mas bonito y visualmente llamativo..": redesign `src/features/account/About.tsx` keeping all current information (description, version/build, license, author, connected desktop, links, motto, third-party notice), reusing the brand art (`src/ui/Brand.tsx`, `src/ui/brand/*`, `PalLogo`). L4: "tenes libre uso a usar las animaciones que quieras para que todo se vea bien" — rich animations are welcome; they still follow the app's existing motion preference setting (`src/ui/motionPreference.ts`).
- S2 — "en el workspace para abrir la terminal quiero cambiar el flujo quiero dejar un solo boton que sea el boton de + y que levante un modal con dos opciones Agente y Terminal con sus botones e iconos.": in `WorkspaceDrawer`, one `+` button per workspace opens a modal with two options, "Agente" (sends `new_session`) and "Terminal" (the existing biometric `term_open` flow), each with its button and icon. The separate terminal button goes away.
- S3 — "tambien me gustaria tener en el apartado de git todas las funcionalidades que tenemos en el desktop": git section of the agent panel reaches desktop parity — decided "Paridad total" (L2): changes panel (diff, stage/unstage, discard, stash, commit, commit+push) plus fetch/pull, branches (create, switch, detached checkout), tags, history (paginated log), cherry-pick, revert, reset, reword, remotes, worktrees, LFS, continue/abort. Needs new protocol methods and desktop handlers (L2: "Sí, teléfono + desktop").
- S4 — Security (L2: "Sí, biometría"): destructive remote git actions (discard, reset, push, and other history-rewriting or remote-writing ops) require biometrics on the phone, like the terminal.
- S5 — "en archivos quisiera tener la funcionalidad de leer los archivos.": tapping a file in the agent panel's Files tree opens a read-only viewer of its contents. Needs a new read-only protocol request with the same path rules as `list_dir` (inside `cwd`, no ignored files, no `.git`) and a size limit.
- S6 — "en el sidemenu derecho, la seccion de tareas y subagentes podriamos dejarlo en uno solo.": the `subagents` and `jobs` tabs of `AgentPanel` become one tab (L2: "Sí, subagentes + jobs"), with both groups inside.
- S7 — "me gustaria tambien si pudieramos llevarnos la seleccion de osdy pal y colocarlo en ajustes": phone Settings gets a Pal selection (list the desktop's Pals, choose one), applied on the desktop as its own selection does. Needs new protocol methods and desktop handlers.
- S8 — "no tengo boton para cerrar terminal desde el workspace": each terminal row in `WorkspaceDrawer` (~line 346) gets a close button, like agent sessions have, that sends the existing `term_close` and asks for confirmation first.
- S9 — "el servidor que me ayuda a levantar las apps en mi celular no me reconoce las que abro en la terminal unicamente me reconoce las que ejecuta el agente": previews (`list_previews`/`open_preview`, desktop `crates/app/src/features/remote/preview.rs`) also list loopback `http` URLs printed by terminal panes of the same workspace, not only the agent's tool output. Doc first (`docs/remote-protocol.md` ### Previews "Which servers"), then desktop; same origin dedupe/16 newest/proxy rules.
- S10 — "podemos mejorar el ux/ui de la terminal para que se vea mas mas bonita solo a nivel visual": visual-only polish of the terminal screen (`src/screens/TerminalScreen.tsx`, xterm page `src/features/terminal/page.ts`): header, xterm theme/colors/font/padding, extra-key row styling, states. No behavior change (input, resize, attach/reconnect, biometrics stay as they are).
- S11 — "vamos a colocar la marca Go en la pantalla inicial.. para que aparezca como Osdy Code Go me gustaria un efecto que se escriba Osdy Code y luego Go como mas waoo": the intro (`src/ui/Intro.tsx`, which already types "Osdy Code" with `GlyphWordmark`) types "Osdy Code" and then reveals "Go" with a more spectacular effect; the result reads "Osdy Code Go".
- S12 — Go landing extras, user chose "me gusta la 5+6+7" from the proposal: (5) glitch — on landing "Go" splits for an instant into color channels (red/cyan) and recomposes; (6) raccoon cameo — the backdrop raccoon (`src/ui/backdrop/raccoon.ts`) peeks out behind the lockup for about a second as "Go" lands; (7) constellation — the burst particles stay floating and join with thin lines into a small network before fading. Existing paws/notes burst stays. Static lockup with motion off.
- S13 — "con lo de los previews podria por ejemplo ver los canvas que me levanta gentle desing?" → user chose "Sí, sumalo a T9": the Gentle Design canvas URL (`DesignCanvas.url`, loopback http, from the `gentle_design` tool result and canvas notifications in `crates/app/src/features/session/events.rs` ~161 and ~276) also enters the agent's previews, opened through the same proxy (token + cookie, WebSocket live reload).
- S14 — "quiero mejorar las notificaciones push que cuando me caigan al abrirlas me lleven a la pantalla de la cual me esta notificando": tapping a push (`needs_you` / `finished`) opens the screen of the agent that triggered it, on the right desktop, both on warm taps and cold launches (after connecting). Today `data` only carries `kind` and `App.tsx` ~223 resets to the root. Contract: push `data` adds opaque ids only (no content, privacy rule unchanged): `device` (the phone's paired device id for that desktop, from `pair`/`hello`), `workspaceId`, and `agentId` when the agent is listed in `list_agents` (absent for floating browser/canvas agents → open that workspace/desktop instead). If the agent no longer exists, fall back to its workspace, then the desktop.
- S15 — "en los themes tambien en ajustes dividir los clasicos de los originales de osdy code": Settings' theme picker shows two groups with headers: "Originales de Osdy Code" (catalog order up to and including OLED Black: Studio Light, Clay Light, Mapache Neon Tokyo, Aurora, Petals, Moonlit, Koi Pond, Sakura Dusk, Neon Rain, Jellyfish, Lantern Night, Fireflies, Snow Cabin, Star Voyage, Honu Lagoon, Cloud Drift, Leasing Atlántida, OLED Black) and "Clásicos" (Dracula … Catppuccin Latte: the well-known community themes). The desktop has no grouping; the split follows its catalog order (Osdy themes first).

## Tasks

| ID | Specs | Repo | Route | Status | Commit |
|---|---|---|---|---|---|
| T1 | S1 | app | worker | done | d82cf63 | About redesign |
| T2 | S2, S6, S8 | app | worker | done | 73b87d9 | `+` modal Agent/Terminal; merged subagents+jobs tab |
| T3 | S3, S5, S7 | desktop | worker | done | desktop 04570d9d | Protocol doc: `read_file`, Pal list/select, git read + action methods |
| T4 | S5, S7 | desktop | worker | done | desktop 9246389a | Rust handlers for `read_file` and Pal list/select |
| T5 | S3, S4 | desktop | worker | done | desktop a6375f3d | Rust handlers for git read (diff, log, refs) and actions |
| T6 | S5, S7 | app | worker | done | a3899f3 | Types + file viewer + Pal picker in Settings |
| T7 | S3, S4 | app | worker | done (desktop handlers pending T5) | 47f9104 | Git UI: changes/diff/commit, branches/history/ops, biometric gate |
| T9 | S9, S13 | desktop | worker | done | desktop 3ecc264e | Terminal-printed URLs feed previews |
| T10 | S10 | app | worker | done | 8f9e9d4 | Terminal visual polish |
| T11 | S11 | app | worker | done | 847e9de | Intro types Osdy Code, then a wow "Go" |
| T12 | S12 | app | worker | done | 78793af | Go landing: glitch, raccoon cameo, constellation |
| T13 | S14 | desktop | worker | done | desktop c8ee11bf | Push `data` carries device, workspaceId, agentId |
| T14 | S14 | app | worker | done | 4d34c59 | Notification tap deep-links to the agent screen |
| T15 | S15 | app | worker | done | b597134 | Theme picker grouped: Osdy originals / classics |
| T16 | S3, S5, S7, S9, S13 | desktop | worker | done | desktop 0b1aeed5 | Fix T8 findings with the verifier's regression tests |
| T8 | S1–S15 | both | verify | done: S1–S9, S11–S15 met; S10 needs device | — | Independent verify (item 2: remote file read + destructive git) |

Risk: item 2 (security — remote file reads and destructive git from the phone); T5 also item 1 (irreversible repo effects: discard, reset). T3–T5 and T7 get their own commits and an independent verify.
- Slice boundary: app d82cf63..73b87d9 (T1, T2, ~828 lines) is the first reviewable slice.

## Log

- L1 — "quiero hacer ynos cambios en la Ui de go, quiero mejorar como se muestra el acerca de, quiero algo mucho mas bonito y visualmente llamativo.. en el workspace para abrir la terminal quiero cambiar el flujo quiero dejar un solo boton que sea el boton de + y que levante un modal con dos opciones Agente y Terminal con sus botones e iconos. tambien me gustaria tener en el apartado de git todas las funcionalidades que tenemos en el desktop en archivos quisiera tener la funcionalidad de leer los archivos. en el sidemenu derecho, la seccion de tareas y subagentes podriamos dejarlo en uno solo. me gustaria tambien si pudieramos llevarnos la seleccion de osdy pal y colocarlo en ajustes"
- L2 — Decisions: repos "Sí, teléfono + desktop"; git "Paridad total"; destructive actions "Sí, biometría"; right panel "Sí, subagentes + jobs".
- L4 — "no recuerdo haberte dicho lo de las animaciones pero tenes libre uso a usar las animaciones que quieras para que todo se vea bien"
- L5 — "no tengo boton para cerrar terminal desde el workspace"
- L6 — "hay otro detalle, el servidor que me ayuda a levantar las apps en mi celular no me reconoce las que abro en la terminal unicamente me reconoce las que ejecuta el agente". Cause: doc ### Previews says a preview is a loopback URL "the agent's tool output printed"; terminal output is not scanned.
- L7 — "podemos mejorar el ux/ui de la terminal para que se vea mas mas bonita solo a nivel visual"
- L8 — "quiero aprovechas a hacer algo diferente tambien, vamos a colocar la marca Go en la pantalla inicial.. para que aparezca como Osdy Code Go me gustaria un efecto que se escriba Osdy Code y luego Go como mas waoo"
- L9 — Proposal of 7 extra effects; user: "me gusta la 5+6+7" (5 glitch, 6 mapachito cameo, 7 constelación).
- L10 — "me podes levantar un disño con el previo con las opciones que me mencionaste?" → design `design/go-intro-effects/` with artboards 01-base-actual, 02-lluvia-de-codigo, 03-sakura, 04-chispas-electricas, 05-estela-de-velocidad, 06-glitch, 07-mapachito, 08-constelacion, 09-combo-5-6-7 (animated previews, 390×844). User has doubts about the raccoon cameo.
- L11 — "con lo de los previews podria por ejemplo ver los canvas que me levanta gentle desing?"; today only bash/bash_background/monitor output feeds previews; user: "Sí, sumalo a T9".
- L12 — T5 paused: needs `remote/inventory.rs` (owned by T9 now), `workspace/worktrees.rs`, `files/viewer.rs`, `files/mod.rs`, `core/src/git/refs.rs`; resume after T9 with those surfaces.
- L13 — "quiero mejorar las notificaciones push que cuando me caigan al abrirlas me lleven a la pantalla de la cual me esta notificando"
- L14 — T8 early findings (to fix after final report): git root `.trim()` in `git::toplevel` can pick the wrong repo; `validate_remote` ignores empty `pushInsteadOf`; Pal catalog reopens cached sprites without package containment; structured design notifications (`session/rpc.rs::apply_design`) never reach previews.
- L15 — T8 more findings: `.git` exclusion is exact-lowercase (`files/listing.rs:72`, used by `remote/folders.rs:148–150`) → `.GIT` readable on case-insensitive filesystems (S5 fix needed). Passcode fallback after failed biometrics (`disableDeviceFallback: false`) matches the terminal's existing gate, which S4/L2 asked to mirror ("como la terminal") → kept, not a defect.
- L16 — "en los themes tambien en ajustes dividir los clasicos de los originales de osdy code"
- L17 — T8 verdict: pass S1, S2, S6, S8, S11, S12; not verifiable without device S10; fail S3 (git toplevel trim; empty pushInsteadOf), S4 (passcode fallback — kept per L15 unless user asks biometrics-only), S5 (.git case-insensitive), S7 (catalog sprite containment), S9 (URL without trailing delimiter not published), S13 (structured design_canvas notices via session/rpc.rs:230–244 not recorded). Fixes queued as T16 after T13 frees inventory.rs/server.rs.
- L18 — T8 re-verify: all L17 findings fixed (desktop 0b1aeed5); desktop cargo test 2,619 passed; phone 904 passed; S10 unverified without device; S14 pairing-save guard kept as requested.
- L3 — Exploration: protocol has git state only (`docs/remote-protocol.md:96–116,484–516`), no file read, Pal read-only (`src/protocol.ts:521`). Desktop git: `crates/app/src/features/git/{changes,ops,refs,log}.rs`, UI `crates/app/src/features/files/changes.rs`; viewer reader `crates/app/src/features/files/viewer.rs:1538`; remote parse `crates/core/src/remote/protocol.rs:562,622`, dispatch `crates/app/src/features/remote/server.rs:1267,1371`, `inventory.rs:940`, folders `remote/folders.rs`; Pal studio `crates/app/src/features/pets/screen.rs`.
