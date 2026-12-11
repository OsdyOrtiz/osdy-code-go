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
- **S11** (user, L9): "en el chat si me gustaria que se viera esa animaciones, no solo en la parte de arriba si no que tambien en la de abajo" — in the chat screen the background particles and theme motifs stay visible over the whole height, including the lower part (transcript bottom and around the composer), not only at the top.
- **S12** (user, L9): "en ajustes tener una opcion para poder controlar la velociddad de esas animaciones o apagarlas" — Ajustes gets a background-animation control: off, slow, normal, fast (normal = today's speed); saved on the phone and applied to the particles and motifs everywhere; off draws no animated elements.
- **S13** (user, L10): "qeu salga en el chat pero no en las tarjetas de respuesta" — the background animation shows in the chat around the messages, but the response cards (agent replies, tool/reasoning rows, user bubbles) are solid enough that particles/motifs do not show through them.
- **S14** (user, L10): "en el theme mapache metele mas amor, hagamos algo especial para ese mas que lineas y puntos, te doy libertad creativa" — Mapache Neon Tokyo gets a special background beyond lines and dots (creative freedom), still light on performance and respecting the speed/off setting and reduced motion.
- **S15** (user, L11): "todavia no me gusta como esta esa parte de los ajustes, quiero algo mas por pasos que aparezcan las opciones de configuracion y cuando presione me lleve a la pantalla de esa configuracion" — Ajustes opens on a list of settings options (rows with icon, title, current value and chevron: Cuentas, Perfiles de modelo, Idioma, Temas); pressing a row opens that setting's own screen with a back control (and Android back returns to the list).
- **S16** (user, L11): "en temas igual mejorame esa UX/Ui al selecionar las animaciones, que sea una barra mejor" — the background-animation choice becomes a better bar: a 4-step slider-style bar (Apagadas · Lentas · Normales · Rápidas) with a draggable/tappable thumb and the current label, instead of the segmented buttons.
- **S17** (user, L12): "me gusta la idea de la ciudad auqn no soy tan fan de los corazones, el cielo te quedo super, auque la ciudad no se, mira el theme de mapache en osdy code desktop toma referencia de alli sin llevar tal cual" — Mapache Neon Tokyo: remove the rising hearts; keep the sky (motes, comets, glow) as is; redesign the city taking the desktop's Mapache Neon Tokyo scene (`osdy-code-desktop/crates/app/themes/examples/mapache-neon-tokyo.json` `sceneCode`) as reference, not a literal copy.
- **S18** (user, L13): "te esta quedando hermoso el theme de mapache solo que yo quitaria las particulas hacia arriba en este caso y meteria el sakura que tenemos en osdy desktop y los petalos neones brillantes cayendo" — Mapache Neon Tokyo: no particles moving upward (rising motes / upward-drifting generic particles); add the sakura from the desktop's Mapache scene and bright neon petals falling.
- **S19** (user, L13): "quiero que se traduzca mejor cuando el fold este con la pantalla extendida" — the Mapache scene (city, sakura, petals, sky) adapts well to the unfolded wide screen (composition re-laid for wide/near-square layouts, not just stretched or sparse).
- **S20** (user, L15): "cuando abro el celular pierdo detalle de la ciudad y la animacion del tren, en lugar de hacerle ese zoom podriamos extender la ciudad" — on the unfolded screen the Mapache city keeps the phone's pixel detail and the train animation; the city extends across the extra width (more buildings, same scale) instead of zooming.
- **S21** (user, L15): "me gusta el cerezo pero hay pantallas donde dificulta la lectura de los titulos, y hay pantallas como en las de sesiones donde el fondo dificulta tambien la lectura del contenido de la pantalla , quisiera econtrar un punto donde sin sacrificar lo bonito que esta tambien sea funcional" — keep the sakura and the scene, but titles and content stay readable on every screen (e.g. Sesiones/Historial content, screen titles): balance decoration vs legibility.
- **S22** (user, L17): "en la pantalla de inicio mejoremosla en cueanto al nuevo diseno que llevamos actualmente en las demas pantallas que te quedo chulo haciendo que el fondo se vea mejor" — Inicio adopts the new design of the other screens and lets the global background (scene) show: no opaque own sky over it, solid cards, readable text on the scene.
- **S23** (user, L17): "cambia la direccion en la que cae los petalos en mapache ya que el cerezo paso a la derecha" — Mapache petals drift away from the right-side sakura (wind from the right, falling toward the left).
- **S24** (user, L17): "subi un poco la ciudad para que se logre ver la animacion del tren pasando" — raise the Mapache city a bit so the passing train is visible above the bottom bars (tab bar / composer).
- **S25** (user, L17): "sera que ponemos un guino del mapache que tenemos en el theme original del desktop?" — add a small nod to the raccoon from the desktop Mapache scene (parent decision: yes, a small subtle raccoon detail in the city).
- **S26** (user, L18): "reduci un poco la cantidad de petalos que caen y la frecuencia del cometa" — Mapache: somewhat fewer falling petals and comets appear less often.
- **S27** (user, L19/L20): "en el incio tambien hay titulos que se pueden confundir debido al fodno" + "quita la referencia del mapache, y baja un piquito la ciudad" — Inicio section titles stay readable over the scene (glass pill); the raccoon nod (S25) is removed; the city goes back to its original height before S24 (L23: "como estaba al principio"); S24 reverted.
- **S28** (user, L24): "reduci mas la contidad de petalos y que llegeun hasta el final de la pantalla" — Mapache: fewer petals (7 phone, 9 wide) and each petal reaches the bottom edge on screen (the diagonal no longer carries it off the left side first).
- **S29** (user, L25): "no me termina de gustar el giro que hacen, podrias imitar el mismo petalo de la version desktop" — Mapache petals move (turn/flutter/sway) like the desktop Mapache scene's petals, keeping S28 (7/9 petals, reach the bottom).
- **S30** (user, L27): "los petalos en la pantalla extendida solo caen en una mitad de la pantalla y reducime a la mitad los petalos actuales" — Mapache: half the petals (4 phone, 5 wide), spread over the whole width on the unfolded screen.
- **S31** (user, L28): "tira los petalos mas espaciados de modo qeu no se vean como que caen todos de un solo" — Mapache petals are spaced out in time (staggered starts) so they never fall all at once.
- **S32** (user, L29): "no me termina de gustar el cerezo a la derecha pasalo a la izquierda y y hacele una sombra a los titulos que se puedan dificultar leer" — the top sakura goes back to the top-left (wide: the second canopy mirrors to the bottom-right, behind the street); petals drift away from it (toward the right); titles that sit over the scene get a shadow strong enough to stay readable over the sakura.
- **S33** (user, L31): "en modo extendido quitame el cerezo de la esquina y pone la silueta del mapache viendo hacia la ciudad en oscuro" — on the unfolded (wide) layout only: remove the bottom-right sakura canopy and put a dark silhouette of the raccoon (from the desktop Mapache scene) in that corner, seen from behind/side, looking toward the city.
- **S34** (user, L32): "hace los petalos con la ilusion de que caen mas al fondo" — Mapache petals give a depth illusion: some fall far in the background (smaller, dimmer, slower, tinted toward the sky, drawn behind the city) while others stay in front.
- **S35** (user, L35): "y pone una rosa chiquitita caida al lado de el a su izquierda tambien" — wide only: a tiny fallen pixel rose lying on the ledge just to the left of the raccoon silhouette.
- **S36** (user, L36): "hace que solo aparezca un petalo de cerezo o dos como en frente y los demas mandalos al segundo plano mas pequenos" — Mapache: superseded by L37 — all petals go to the background layer (behind the city, small); 1 (phone) / 2 (wide) of them a bit lighter than the rest.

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
| T9 | S11 | worker — chat shows the backdrop top to bottom || 753aa1d |
| T10 | S12 | worker — animation speed/off setting || a4e83c2 |
| T11 | S13 | worker — solid response cards in chat || 753aa1d |
| T12 | S14 | worker (after T10) — special Mapache Neon Tokyo scene || 7c2a3ff |
| T13 | S15 S16 | worker — Ajustes as a list with sub-screens + animation bar || 611011b |
| T14 | S17 S18 S19 | worker — Mapache city redesign from the desktop reference, no hearts; sakura + neon petals, no upward particles, unfolded layout || 7cababf |
| T15 | S20 S21 | worker — wide city keeps detail + train; readability balance | 1e94aaa |
| T16 | S22 | worker — Inicio in the new design over the scene | 06d37c7 |
| T17 | S23 S24 S26 S27 (S25 cancelled) | worker — petals direction, higher city, raccoon nod | 1a278bd |
| T18 | S27 | inline — Inicio section titles on a glass pill | 5d6ce1e |
| T19 | S29 | worker — petal motion like the desktop | 5db354d |
| T20 | S32 | worker — sakura back to the left, petals drift right, stronger title shadow | 7e9596e |
| T21 | S33 S34 | worker — wide: raccoon silhouette instead of the bottom canopy; distant petals | 449edd5 |
| T22 | S35 S36 | worker — tiny fallen rose left of the raccoon; all petals in the distance | 00fa7dc |

## Log

- **L1** (user): "en la pantalla de inciio tengo las sesiones en cursos, quisiera otro apartado con las sesiones recientes y otra con las sesiones abiertas. tambien me gustaria que la aplicacion recuerde en que espacio de trabajo estoy posicionado o me quedo posicionado , agregaria mas particulas de diferentes colores al fondo para todas las pantallas, y quiero hacer otro cambio grande... quiero que Cuentas se convierta en Ajustes y dentro de Ajustes este el apartado de Cuentas, tener el apartado de idioma, y uno nuevo de themes. en themes quiero llevarme los themes que tenemos actualmente en osdy code desktop."
- **L2** (user choices): Abiertas = "Todas las pestañas abiertas en el desktop"; Alcance = "De todos los espacios"; Temas = "Todos, sólo su paleta de colores"; Partículas = "Sí, salen de la paleta del tema".
- **L3** (user): "te conecte el celular tambien para que podas hacer tus pruebas que necesites" — device RFGL72F8N6B on adb.
- **L4** (parent): T1 core done inline (typecheck OK, 432/432 tests). `npx expo lint` is not configured in this repo (running it scaffolds eslint.config.js and edits package.json), so lint is reported as unavailable instead of set up. Context backstop → T2–T5 delegated to three writers with disjoint surfaces.
- **L5** (parent): workers A/B/C done; parent integrated (`desktopId` in App, console/profiles/sessionHistory tests). typecheck OK, 454/454 tests; expo-doctor 2 checks fail identically on main. 4 commits (~1.5k changed lines, past the ~400-line slice; delivery shape decided when publishing). Phone had a release APK (other signing key) that ignores Metro; user approved uninstall + dev build (L6 choice "Desinstalar e instalar el build de desarrollo"). Build needs JDK 17 (`/opt/homebrew/opt/openjdk@17`): the shell's JAVA_HOME pointed to a JRE without javac.
- **L6** (user): "o sea las naimaciones" — asked what porting the desktop scene animations takes; explorer: scenes are JS (`themes/scenes/*.js` + `kit.js`, run in QuickJS), no image assets; proposed follow-up: Skia painter + reuse kit.js, POC Aurora + Mapache Neon Tokyo. Not started.
- **L7** (user): "ya lo verifique y se ven bien, yo lo que haria seria corregir el input de texto del chat que no cambia de color y se ve mal sobre todo en los themes claros, y tambien mejoraria el UX UI del menu de ajustes ya que se ve feo actualmente, yo haria mas movido el y con mas particulas los fonods, y en casos como petals que salieran petalos en neon hacia abajo, snow cabin que caiga nieve y asi sucesivamente como elementos especificos segun el nombre del theme .. nada complejo pero detallitos. en mapache quisiera mas elemntos en rosa neon"
- **L8** (parent): T6–T8 integrated; typecheck OK, 466/466 tests; app reloads on the phone without errors (visual review of the motifs and Ajustes pending by the user).
- **L9** (user): "cambiare solo unas cosas en el chat si me gustaria que se viera esa animaciones,  no solo en la parte de arriba si no que tambien en la de abajo y en ajustes tener una opcion para poder controlar la velociddad de esas animaciones o apagarlas"
- **L10** (user): "qeu salga en el chat pero no en las tarjetas de respuesta, en el theme mapache metele mas amor, hagamos algo especial para ese mas que lineas y puntos, te doy libertad creativa"
- **L11** (user): "en temas en el menu todavia no me gusta como esta esa parte de los ajustes, quiero algo mas por pasos que aparezcan las opciones de configuracion y cuando presione me lleve a la pantalla de esa configuracion y en temas igual mejorame esa UX/Ui al selecionar las animaciones, que sea una barra mejor"
- **L12** (user): "me gusta la idea de la ciudad auqn no soy tan fan de los corazones, el cielo te quedo super, auque la ciudad no se, mira el theme de mapache en osdy code desktop toma referencia de alli sin llevar tal cual"
- **L13** (user): "te esta quedando hermoso el theme de mapache solo que yo quitaria las particulas hacia arriba en este caso y meteria el sakura que tenemos en osdy desktop y los petalos neones brillantes cayendo.. y quiero que se traduzca mejor cuando el fold este con la pantalla extendida"
- **L14** (parent): T9–T14 integrated and committed; typecheck OK, 497/497 tests. Not yet seen on the Fold inner screen.
- **L15** (user): "solo tengo una qyeja cuando abro el celular pierdo detalle de la  ciudad y la animacion del tren, en lugar de hacerle ese zoom podriamos extender la ciudad , me gusta el cerezo pero hay pantallas donde dificulta la lectura de los titulos, y hay pantallas como en las de sesiones donde el fondo dificulta tambien la lectura del contenido de la pantalla , quisiera econtrar un punto donde sin sacrificar lo bonito que esta tambien sea funcional"
- **L16** (parent): T15 committed; 500/500 tests. Approach: top sakura to the top-right (titles are left), wide bottom canopy behind the street so the train crosses the full width, city pixel capped at 4, solid Sesiones rows, shared text halo for text on the scene. Inicio still draws its own opaque PairingSky over the global scene.
- **L17** (user): "en la pantalla de inicio mejoremosla en cueanto al nuevo diseno que llevamos actualmente en las demas pantallas que te quedo chulo haciendo que el fondo se vea mejor, cambia la direccion en la que cae los petalos en mapache ya que el cerezo paso a la derecha, y subi un poco la ciudad para que se logre ver la animacion del tren pasando ..sera que ponemos un guino del mapache que tenemos en el theme original del desktop?"
- **L18** (user): "reduci un poco la cantidad de petalos que caen y la frecuencia del cometa"
- **L19** (user): "en el incio tambien hay titulos que se pueden confundir debido al fodno"
- **L20** (user): "quita la referencia del mapache, y baja un piquito la ciudad"
- **L21** (user): "no, sabes que disculpame pero si deja como tenias la ciudad"
- **L22** (parent): T17 committed (1a278bd); raccoon removed, city at the S24 height; typecheck OK, 506/506 tests.
- **L23** (user): "no antes de subirla o sea como estaba al principio" — city back to its pre-S24 height (street at the bottom edge).
- **L24** (user): "reduci mas la contidad de petalos y que llegeun hasta el final de la pantalla"
- **L25** (user): "no me termina de gustar el giro que hacen, podrias imitar el mismo petalo de la version desktop"
- **L26** (parent): T19 committed (5db354d): no rotation; stepped 3-frame tumble with mirror like desktop drawPetals; depth speeds 1:1.8:3.1; opacity 0.45/0.7/0.95, only near petals glow. 504/504 tests.
- **L27** (user): "los petalos en la pantalla extendida solo caen en una mitad de la pantalla y reducime a la mitad los petalos actuales"
- **L28** (user): "tira los petalos mas espaciados de modo qeu no se vean como que caen todos de un solo"
- **L29** (user): "no me termina de gustar el cerezo a la derecha pasalo a la izquierda y y hacele una sombra a los titulos que se puedan dificultar leer"
- **L30** (parent): T20 committed (7e9596e); onBackdrop shadow radius 10, offset 1; 506/506 tests.
- **L31** (user): "en modo extendido quitame el cerezo de la esquina y pone la silueta del mapache viendo hacia la ciudad en oscuro"
- **L32** (user): "hace los petalos con la ilusion de que caen mas al fondo"
- **L33** (user): "move un poco el mapache mas a la izquierda" — raccoon silhouette a bit further left (S33).
- **L34** (parent): T21 committed (449edd5): wide raccoon silhouette (desktop MAPACHE.back, ~78% width, 12% height, on the ledge); +2 far petals behind the city; 509/509 tests.
- **L35** (user): "y pone una rosa chiquitita caida al lado de el a su izquierda tambien"
- **L36** (user): "hace que solo aparezca un petalo de cerezo o dos como en frente y los demas mandalos al segundo plano mas pequenos"
- **L37** (user): "no sabes que mandalos todos al fondo solo que quizas esos dos mas claritos que los otros"
- **L38** (parent): T22 committed (00fa7dc): rose on the wide ledge; all petals behind the city (5 phone / 7 wide), 1/2 brighter (0.55 vs 0.3); 510/510 tests.
