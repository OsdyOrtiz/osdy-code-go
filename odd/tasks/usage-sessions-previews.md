# Composer usage button, new sessions and attachment previews

Phone composer rework plus two remote-protocol additions in `osdy-code-desktop` (usage stats and new session).
Branches: phone `feat/usage-sessions-previews`, desktop `feat/remote-usage-new-session` (both from `origin/main`).

## Specs

- **S1** (user, L1): "el contexto lo podriamos llevar  arriba del input del chat en pequeno" — the context meter (percent, `~` when estimated, `–` when unknown) moves out of the composer bar to a small row above the chat input; tapping it still opens the existing context sheet (compaction, tokens).
- **S2** (user, L1): "en el lugar donde esta el contexto ahorita podemos poner un boton para consultar el consumo que funcione como el el boton que ya tengo en osdy code desktop con el mismo icono que tenemos ahora para el contexto y que al presionarlo levante un modal con el consumo asi como en osdy desktop" — where the context ring was, a usage button using the same ring icon; pressing it opens a modal with usage like the desktop's "Usage & stats" overlay: a **Subscription** tab (provider cards, plan, named limits with window label, percent bar and reset) and a **Local stats** tab (All time / 30 days / 7 days; totals Tokens, Cost, Sessions, Messages, Active days; input, output, cache read/write; daily tokens/cost chart; models, providers, projects), plus Refresh.
- **S3** (user, L2 choice): "Paridad: extender protocolo + desktop" — the usage data travels over a new remote method documented first in `osdy-code-desktop/docs/remote-protocol.md`, implemented in the desktop from the same sources its overlay uses, mirrored in phone `src/protocol.ts`.
- **S4** (user, L1): "si el modelo tiene nombre muy largo y hay poco espacio hay que abreviarlo.. para que no se monte o se suba a otra fila" — the model/effort pill stays on one line: a long model name is abbreviated (ellipsis) when space is short; the composer controls never wrap to a second row because of the model name.
- **S5** (user, L1 + L2 choice "Sí, agregar new_session al desktop"): "quiero tambien poner la funcionalidad de abrir nuevas sesiones" — new remote method that opens a new agent session in a workspace (doc first, desktop implementation, phone types); the phone's drawer "+" (now disabled with a "new session on desktop" hint) creates it and opens the new agent.
- **S6** (user, L1 + L2 choice "Miniatura en el chip + tocar = ver grande"): "que las imagenes que suba o de los archivos salga algun preview" — each attachment chip shows a preview: images a thumbnail, other files an icon with their extension; tapping an image opens it full screen.
- **S7** (AGENTS.md, both repos): phone checks before commit `npm run typecheck`, `npm test`, `npx expo-doctor`, plus `npx expo lint`; desktop `cargo fmt`, `cargo clippy --workspace --all-targets --locked -- -D warnings`, `cargo test`. Unknown events/fields ignored. Touch targets ≥ 44 dp; Spanish default copy with English (`strings.ts` / feature `copy.ts`).

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S3 S5 S7 | worker (desktop repo) — `remote-protocol.md` + `crates/core/src/remote/**` + app wiring: `usage_stats` and `new_session` methods; Risk item 2 → independent verify | pending |
| T2 | S1 S4 S6 S7 | worker (phone) — composer: context row above input, usage-button slot, model abbreviation, attachment previews | pending |
| T3 | S2 S3 S5 S7 | phone — `src/protocol.ts` mirror, usage modal, drawer new-session, after T1's doc | pending |

## Log

- **L1** (user): "fijate que en el app quiero hacer un cambio, el contexto lo podriamos llevar  arriba del input del chat en pequeno, y en el lugar donde esta el contexto ahorita podemos poner un boton para consultar el consumo que funcione como el el boton que ya tengo en osdy code desktop con el mismo icono que tenemos ahora para el contexto y que al presionarlo levante un modal con el consumo asi como en osdy desktop, tambien si el modelo tiene nombre muy largo y hay poco espacio hay que abreviarlo.. para que no se monte o se suba a otra fila. quiero tambien poner la funcionalidad de abrir nuevas sesiones y que las imagenes que suba o de los archivos salga algun preview"
- **L2** (user answers): consumo → "Paridad: extender protocolo + desktop"; nueva sesión → "Sí, agregar new_session al desktop"; preview → "Miniatura en el chip + tocar = ver grande".
- **L3** (explore evidence): desktop usage button is `IconName::ChartPie` "Usage & stats" in the title bar (`crates/app/src/features/workspace/workspace_agents.rs:67-84`), overlay `crates/app/src/features/usage/view.rs` (Subscription / Local stats), data `crates/core/src/usage/{stats,subscription}.rs`, `crates/app/src/features/usage/mod.rs:163-191`. Remote protocol today only has `Composer.context`, `Composer.plan` and `Accounts`; no new-session method (`start_tab`, `resume_session` only). Phone `AttachmentChip` keeps no uri/mime (`src/features/composer/useAttachments.ts:8-19`, `pickers.ts:5-22`). Expo SDK 58.
