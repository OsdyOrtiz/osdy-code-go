# Agent screen side panel + menu slide + home sky

Rework the agent (session) screen: no activity pill or account switcher above the composer, no fixed wide column; a hidden right-side panel (mirror of the workspace drawer) holds subagents/jobs, project folders, git changes and the session history entry. Also slide transitions for the bottom menu and the pairing sky on Inicio.
Branch: `feat/desktop-parity-ui`. Protocol v1 has no file tree, git status, or subagent/job lists: those sections stay simulated (chip "Simulado") until the protocol is extended.

## Specs

- **S1** (L1): "en la navegacion por menu quiero efectos de desplazaminetos cuando presione alguna opcion del menu" — tab content slides in from the side of the picked tab (menu order Inicio · Historial · Escritorios · Cuenta); opening an agent slides from the right; reduced motion shows it without animation. L3: "no lo veo tanto el cambio a como estaba" — the slide starts from the full screen edge (360 ms).
- **S2** (L1): "en la pagina de inicio tengo muy plano el fondo mantengamos el fondo que hicimos para las paginas de vinculacion" — Inicio uses `PairingSky` behind the content and tab bar.
- **S3** (L3): "en el chat no me gusta las dos capsulas que tenemos del simulado de los 2 subagentes 1 tarea yo quitaria eso" — the activity pill is no longer rendered above the composer.
- **S4** (L3, L4): "lo de la cuenta de codex tal vez se pueda resolver mejor, porque cuando el celular no esta plegado todo el contenido del editor de texto se ve amontanado" + "creo que ese lo dejaria en la pantalla de cuentas" — the account switcher leaves the agent screen and lives in the Cuenta screen.
- **S5** (L3, L4): "yo dejaria la parte de los subagentes como un boton o otro panel oculto como el workspace a la derecha, alli tambien pondria las carpetas del proyecto, los cambios de git y el boton para ver el historico de sesiones" + "Oculto siempre, con botón" — a header button opens a right-side drawer (dim scrim, slides from the right, closes on scrim / back) at every width; the fixed wide sidebar is removed. Sections: subagents & jobs (existing simulated activity), project folders and git changes ("Placeholder simulado por ahora": sample data with the "Simulado" chip), and a button that opens the session history for the agent's workspace.

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S1 S2 | inline — `DesktopScreen.tsx` SlideIn + PairingSky on home | 4f14e0a |
| T2 | S3 S4 S5 | inline — `AgentScreen.tsx` right panel, remove pill/account row/wide column, history from agent; Cuenta already lists accounts; tests (205/205) | 4f14e0a |
| T3 | S1–S5 | device — on-device check via Metro | |

## Log

- **L1** (user): "quiero hacer un cambio en la aplicacion en la navegacion por menu quiero efectos de desplazaminetos cuando presione alguna opcion del menu, en la pagina de inicio tengo muy plano el fondo mantengamos el fondo que hicimos para las paginas de vinculacion. luego de eso vamos a mejorar la disposicion de ciertas cosas en la ventana del agente"
- **L2** (agent): T1 implemented (typecheck ok, 202/202 tests). `expo lint` is not configured in this repo (auto-setup reverted; 22 pre-existing errors elsewhere).
- **L3** (user): "no lo veo tanto el cambio a como estaba, ahora en el chat no me gusta las dos capsulas que tenemos del simulado de los 2 subagentes 1 tarea yo quitaria eso , y lo de la cuenta de codex tal vez se pueda resolver mejor, porque cuando el celular no esta plegado todo el contenido del editor de texto se ve amontanado. fijate que yo dejaria la parte de los subagentes como un boton o otro panel oculto como el workspace a la derecha, alli tambien pondria las carpetas del proyecto, los cambios de git y el boton para ver el historico de sesiones."
- **L5** (agent): T2 implemented inline: `src/screens/AgentPanel.tsx` (right drawer, Android back closes it), `src/preview/project.ts` (simulated folders/git), AgentScreen without pill/account row/wide column (conversation centered, max 720), history from agent via App `onHistory`/`onResume` accepting an agent route; `ActivityPill`, `ActivitySheet` and their unused copy/strings removed. Cuenta already lists the accounts (`AccountList` + `RddToggle`), so S4 needs no new UI there. typecheck ok, 202/202. App-level history-from-agent tests delegated to a worker.
- **L4** (user answers): folders/git → "Placeholder simulado por ahora"; Codex account → "creo que ese lo dejaria en la pantalla de cuentas"; wide screen → "Oculto siempre, con botón".
- **L6** (agent): committed 4f14e0a (T1+T2, one slice). Worker added 3 App-level history-from-agent tests. `expo-doctor`: 1 pre-existing failure (react-native 0.88.1 vs expected 0.88.2, unrelated). Branch feat/desktop-parity-ui is ~13k lines past main: delivery shape (split PRs) is decided at publish time.
- **L7** (agent): device run on SM-F976B via Metro (Maestro): Inicio sky, Cuenta, agent without pill/account, right panel, history from panel and back to agent, Android back closes the panel all observed. Composer bar was still crowded on the cover screen ("Simulado" chip wrapped, model/effort truncated) → chip removed from the bar (c51820a); the sheets and attach label keep the simulated notice. Unfolded check pending (needs the user to unfold the phone).
