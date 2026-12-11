# Home sections, remembered workspace, particles and Settings with themes

Phone-only change: Inicio gains Recent and Open sessions, the selected workspace persists, colored particles move behind every screen, and the Account tab becomes Settings (Accounts, Language, Themes ported from osdy-code-desktop).
Branch: `feat/settings-themes-home` (from `main` 6daec60).

## Specs

- **S1** (user, L1): "en la pantalla de inciio tengo las sesiones en cursos, quisiera otro apartado con las sesiones recientes y otra con las sesiones abiertas." + (L2 choices) "Todas las pestañas abiertas en el desktop", "De todos los espacios" — Inicio keeps "En curso" and adds two sections: **Sesiones abiertas** (every agent in every started tab of every workspace, idle included, with its workspace name; tap opens the agent) and **Sesiones recientes** (history from `list_sessions` across all workspaces, newest first, a few rows; tap resumes it like the history screen).
- **S2** (user, L1): "tambien me gustaria que la aplicacion recuerde en que espacio de trabajo estoy posicionado o me quedo posicionado" — the selected workspace is saved per desktop and restored when the app reopens that desktop (falls back to the first workspace when the saved one no longer exists).
- **S3** (user, L1): "agregaria mas particulas de diferentes colores al fondo para todas las pantallas" + (L2 choice) "Sí, salen de la paleta del tema" — more background particles, several colors taken from the active theme's palette, behind every screen; reduced motion keeps them still/omitted as today.
- **S4** (user, L1): "quiero que Cuentas se convierta en Ajustes y dentro de Ajustes este el apartado de Cuentas, tener el apartado de idioma, y uno nuevo de themes." — the bottom tab "Cuenta" becomes "Ajustes" (en: Settings) with sections Cuentas (today's accounts/profiles content), Idioma (es/en selector) and Temas.
- **S5** (user, L1): "en themes quiero llevarme los themes que tenemos actualmente en osdy code desktop." + (L2 choice) "Todos, sólo su paleta de colores" — Temas lists every desktop catalog theme (Studio Light, Clay Light, the 15 app themes, OLED Black and the 19 popular schemes) as color palettes; scene themes use their colors (and sky) with the app's particles instead of the scene. Default stays Mapache Neon Tokyo (today's exact palette). The choice is saved and applied across the app.
- **S6** (AGENTS.md): checks before commit `npm run typecheck`, `npm test`, `npx expo-doctor`, `npx expo lint`; Spanish default copy with English; touch targets ≥ 44 dp.
- **S7** (user, L7): "corregir el input de texto del chat que no cambia de color y se ve mal sobre todo en los themes claros" — the chat composer input (text, placeholder, field background, border, caret/selection) follows the active theme, readable on light and dark themes.
- **S8** (user, L7): "mejoraria el UX UI del menu de ajustes ya que se ve feo actualmente" — redesign Ajustes for a cleaner, more polished mobile layout (same three sections and behavior).
- **S9** (user, L7): "yo haria mas movido el y con mas particulas los fonods" — backgrounds get more particles and livelier motion (still native-driver, paused in background, off with reduced motion).
- **S10** (user, L7): "en casos como petals que salieran petalos en neon hacia abajo, snow cabin que caiga nieve y asi sucesivamente como elementos especificos segun el nombre del theme .. nada complejo pero detallitos. en mapache quisiera mas elemntos en rosa neon" — each scene theme adds simple themed elements to the background (Petals: neon petals falling; Snow Cabin: snow falling; and so on per theme name); Mapache Neon Tokyo gets more neon pink elements. Other themes keep the generic particles.

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S5 | inline — theme catalog (`src/ui/themeCatalog.ts`, generated), `src/ui/palette.ts`, runtime `colors` getters + `themed`/`themedStyles` in `src/ui/theme.ts`, 30 style sheets wrapped; remaining: App remount on change (in T2) || acfc27b |
| T2 | S4 S5 | worker A (context backstop) — Settings screen + App remount/StatusBar || 7254b52 |
| T3 | S3 | worker B — particles in global Backdrop || 428cb6f |
| T4 | S2 | worker C — persist selected workspace per desktop || 3127d7e |
| T5 | S1 | worker C — Home: open and recent sessions || 3127d7e |
| T6 | S7 | worker — composer input follows the theme | 773e807 |
| T7 | S8 | worker — Ajustes redesign (+ parent: Chip tints themed) | 6c1f89a |
| T8 | S9 S10 | worker — livelier backdrop with per-theme motifs | cba9f7d |

## Log

- **L1** (user): "en la pantalla de inciio tengo las sesiones en cursos, quisiera otro apartado con las sesiones recientes y otra con las sesiones abiertas. tambien me gustaria que la aplicacion recuerde en que espacio de trabajo estoy posicionado o me quedo posicionado , agregaria mas particulas de diferentes colores al fondo para todas las pantallas, y quiero hacer otro cambio grande... quiero que Cuentas se convierta en Ajustes y dentro de Ajustes este el apartado de Cuentas, tener el apartado de idioma, y uno nuevo de themes. en themes quiero llevarme los themes que tenemos actualmente en osdy code desktop."
- **L2** (user choices): Abiertas = "Todas las pestañas abiertas en el desktop"; Alcance = "De todos los espacios"; Temas = "Todos, sólo su paleta de colores"; Partículas = "Sí, salen de la paleta del tema".
- **L3** (user): "te conecte el celular tambien para que podas hacer tus pruebas que necesites" — device RFGL72F8N6B on adb.
- **L4** (parent): T1 core done inline (typecheck OK, 432/432 tests). `npx expo lint` is not configured in this repo (running it scaffolds eslint.config.js and edits package.json), so lint is reported as unavailable instead of set up. Context backstop → T2–T5 delegated to three writers with disjoint surfaces.
- **L5** (parent): workers A/B/C done; parent integrated (`desktopId` in App, console/profiles/sessionHistory tests). typecheck OK, 454/454 tests; expo-doctor 2 checks fail identically on main. 4 commits (~1.5k changed lines, past the ~400-line slice; delivery shape decided when publishing). Phone had a release APK (other signing key) that ignores Metro; user approved uninstall + dev build (L6 choice "Desinstalar e instalar el build de desarrollo"). Build needs JDK 17 (`/opt/homebrew/opt/openjdk@17`): the shell's JAVA_HOME pointed to a JRE without javac.
- **L6** (user): "o sea las naimaciones" — asked what porting the desktop scene animations takes; explorer: scenes are JS (`themes/scenes/*.js` + `kit.js`, run in QuickJS), no image assets; proposed follow-up: Skia painter + reuse kit.js, POC Aurora + Mapache Neon Tokyo. Not started.
- **L7** (user): "ya lo verifique y se ven bien, yo lo que haria seria corregir el input de texto del chat que no cambia de color y se ve mal sobre todo en los themes claros, y tambien mejoraria el UX UI del menu de ajustes ya que se ve feo actualmente, yo haria mas movido el y con mas particulas los fonods, y en casos como petals que salieran petalos en neon hacia abajo, snow cabin que caiga nieve y asi sucesivamente como elementos especificos segun el nombre del theme .. nada complejo pero detallitos. en mapache quisiera mas elemntos en rosa neon"
- **L8** (parent): T6–T8 integrated; typecheck OK, 466/466 tests; app reloads on the phone without errors (visual review of the motifs and Ajustes pending by the user).
