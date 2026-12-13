# Go Pulso + sound and haptic feedback

Implement the chosen Pulso artboard (`design/go-rojo/03-pulso.html`) wherever the logo+banner lockup appears, keep the paw-print and note particles off Go, and add sound and haptic feedback with independent toggles in Settings.

## Specs

- S1. "uuf si esa esta perfecta super si! implmentala" — implement `design/go-rojo/03-pulso.html` in the app: `Osdy Code_` types as today; from the amber `_` a cyan trace draws "Go" at full size (same size as the other letters, same baseline) while "Osdy Code" stays visible; then a ~420 ms glitch of horizontal slices with abrupt offsets on "Go" only; Go settles amber. No ring, no blast, no shards. Earlier wording from the user: "Go dejalo del mismo tama;o de las demas letras, pero que cuando se dibuje Go que no desaparezca Code  y dejale un efecto Glitch solo para ver como queda".
- S2. "y se va para todos los lados donde tengamos la combinacion logo banner" — every place that shows the logo + wordmark banner lockup uses the same Pulso lockup.
- S3. "quiero dejarle siempre el efecto de huellitas y notas pero no en el Go" — the paw-print and note particles stay on the typed "Osdy Code" letters, never emitted from "Go".
- S4. "tambien quiero agregarle sonidos al app y la posibilidad de poder apagarlos en configuracion, o sea tener feedback por sonido y taptic feedbak tambien." — sound feedback and haptic feedback, each with its own on/off switch in Settings.
- S5. Moments (user choice "Momentos clave (recomendado)"): "Pulso, toque al mapache, envío de mensaje y resultado del agente (éxito o error). Sin ruido por cada letra."
- S6. Defaults (user choice "Sonido apagado, háptica encendida (recomendado)"): "La app arranca en silencio y podés activar el audio cuando quieras."

## Tasks

- T1 [x] [S1, S3] Pulso in `GlyphWordmark` + intro; route: worker A; commit: 7a8c2ea
- T2 [x] [S2] Pulso lockup in every logo+banner place; route: worker A; commit: 7a8c2ea
- T3 [x] [S4, S6] Feedback module (`expo-audio`, `expo-haptics`), persisted preferences, Settings switches, sounds; route: worker B; commit: 375dd0a
- T4 [x] [S5] Wire feedback calls at the S5 moments; route: live events worker + brand wiring; commits: 0377845, 7a8c2ea

- T5 [x] [S1–S6] Integration checks and review; route: parent + independent verification; commit: this report

## Log

- L1 (user): "uuf si esa esta perfecta super si! implmentala y se va para todos los lados donde tengamos la combinacion logo banner .. quiero dejarle siempre el efecto de huellitas y notas pero no en el Go .. y tambien quiero agregarle sonidos al app y la posibilidad de poder apagarlos en configuracion, o sea tener feedback por sonido y taptic feedbak tambien."
- L2 (user choices): moments "Momentos clave (recomendado)"; defaults "Sonido apagado, háptica encendida (recomendado)".
- L3: Pulso replaces the uncommitted red Go glitch from earlier in this session (`#ff3030` slices); that work is superseded. Design `design/go-rojo/` artboard 03-pulso.html is the chosen one; 01 and 02 are alternatives.

- L4: T3 focused settings and feedback tests passed. Added expo-asset to satisfy expo-audio; Expo Doctor now reports existing SDK patch drift (19/20). T4 uses live assistant results, not snapshots or idle transitions alone; protocol has no explicit cancellation status.
- L5: T1 and T2 verified by 67 focused tests; all 942 integrated tests passed. Brand feedback and chat wiring tested. T3 correction: independent reads, silent-mode rejection and muted queued playback covered (4 RED, 66 focused GREEN).
- L6: Source recheck resolved all T3 blockers. Independent Jest copy lacked jest-expo; parent and workers ran project tests with installed dependencies. T4 includes accepted chat/Explain sends and final live assistant results, not stopped, replayed or tool-only responses. 301 screen/event tests passed.
- L7: Slice boundaries: 375dd0a settings + native dependencies (403 authored lines); 0377845 accepted messages and live results; 7a8c2ea cohesive Pulso component rewrite, particle and timing coverage, screen mocks (753 changed lines including 351 in the intro tests). Final validation: npm run typecheck passed, npm test 942/942. Expo Doctor 19/20 (five existing patch mismatches). Expo lint 34 errors and 27 warnings including nine new lazy require warnings; automatic ESLint bootstrap changes excluded. No emulator available. Device playback and motion remain unverified.
