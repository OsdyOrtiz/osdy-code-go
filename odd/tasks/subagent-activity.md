# On-demand subagent activity in Go and Desktop
Branch: feat/subagent-activity in each repository. Local work units; Cargo and Jest.
## Specs
S1 “en la pesta;a de sub agentes y jobs .. quisiera que dentro de esa pesta;a tener la pesta;a de sub agents y jobs”
S2 “tambien implementemos pues lo de los subagentes que te pregunte, pero no me haria gastar mas tokens o afectar el rendimiento?”
S3 “Sí, implementar en Desktop y Go” — “Separar las pestañas y mostrar actividad en vivo bajo demanda, sin reenviar argumentos, salidas privadas ni conversaciones internas.”
S4 “mira en el desktop tenemos esta info que es como [Image 1] un titulo de que esta haciendo el sub agente. eso me gustaria tenerlo” — “Integrar detalle de acciones bajo demanda”
## Tasks
T1 S2-S3 Desktop protocol and safe read | worker | done | Desktop 263acf5e
T2 S1,S3 Go nested tabs | worker | done | 411c764
T3 S2-S3 Go detail, event refresh and compatibility | worker | done | 4f12723
T4 S4 Desktop task title in mobile list and detail | worker | done | Go 08015e2; Desktop 2c67383a
## Log
L1 en la pesta;a de sub agentes y jobs .. quisiera que dentro de esa pesta;a tener la pesta;a de sub agents y jobs, tambien implementemos pues lo de los subagentes que te pregunte, pero no me haria gastar mas tokens o afectar el rendimiento?
L2 “Sí, implementar en Desktop y Go”. Desktop: /Users/osdy/Documents/GitHub/osdy-code-desktop. Assumption: use fixed tool categories and state only, on open and activity updates, no model calls. Existing Go Git, modal and intro edits predate this work; preserve separately.
L3 Desktop protocol documented before mobile types. T2: 6 RED; 138 focused passed, full 1026 passed; typecheck, lint (27 warnings), doctor 20/20.
L4 mira en el desktop tenemos esta info que es como [Image 1] un titulo de que esta haciendo el sub agente. eso me gustaria tenerlo
L5 T3: 22 RED then 160 focused, 1048 full passed; typecheck, lint with 27 warnings, doctor 20/20. T4: Desktop documented optional label before Go changes.
L6 T3 boundary 4f12723. Verifier found stale steps after epoch replacement. Both visible and late replies reproduced RED and fixed by resetting activity on epoch change. 171 focused, 1059 full, typecheck, lint (27 warnings), doctor 20/20 passed.
L7 T4 Go boundary 08015e2: 5 RED, 50 focused, 1059 full, doctor 20/20. Desktop title tests and scope tests pass. Awaiting independent Desktop verification.
L8 Independent probe: the installed Shell can derive summary.label from a prompt; never trust it alone. Hold Desktop commit for correction. Missing desktop extension also needs unsupported rather than not_ready.
L9 Desktop contract corrected: match explicit subagent_run input label to details.gentleAgents.taskId in current transcript only; omit ambiguous, blank, unbound or generated labels. Missing extension reports unsupported.
L10 T4 boundary 2c67383a. Desktop RED reproduced widget prompt exposure and missing-extension mismatch; fixed both. Installed 5.3.0 binds explicit input labels via the successful result taskId of run or continue, not the predecessor. 193 core and 7 app focused tests passed. fmt, clippy and cargo test passed (2635 passed, 6 ignored). Independent verifier stopped isolated GPUI build before tests; project tests covered the corrected code.
L11 Desktop 263acf5e is the separate authenticated read boundary (629 additions including protocol, transport and privacy tests). Cargo fmt, Clippy and full tests passed again. No device available for end-to-end pairing. No publishing.
