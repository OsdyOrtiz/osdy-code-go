# Go — issues 8, 7, 6
Scope: OsdyOrtiz/osdy-code-go. Branch: feat/go-issues-8-7-6.

## Specs
S1 #8 Mostrar en Go el color y el ícono de cada workspace configurados en Desktop
### Cambio propuesto

Al cargar los workspaces de Osdy Code Desktop, mostrar en Osdy Code Go el mismo color y el mismo ícono que tiene cada uno en Desktop. Así se pueden reconocer de un vistazo sin volver a configurarlos en el celular.

### Criterios de aceptación

- [ ] Al abrir en Go un escritorio con dos workspaces de colores e íconos distintos, cada uno muestra el color y el ícono que le corresponden en Desktop.
- [ ] Si se cambia solo el color o solo el ícono en Desktop, al actualizar la lista en Go se refleja el cambio sin alterar el otro atributo ni los demás workspaces.
- [ ] Si Desktop no envía alguno de los dos atributos, el workspace sigue visible y se conserva el aspecto predeterminado para el atributo faltante.

S2 #7 Mejorar la UX/UI de Perfiles en el panel derecho del chat y sus mensajes de éxito y error
### Cambio propuesto

Revisar toda la sección Perfiles del panel derecho del chat, desde la lista hasta la edición y gestión de cada perfil. En pantallas chicas debe quedar claro qué perfil se está modificando, dónde se aplica cada acción y cuál fue el resultado.

### Criterios de aceptación

- [ ] La lista permite distinguir los roles, el perfil predeterminado y la asociación al repositorio. Crear, importar, abrir y desvincular son acciones fáciles de encontrar.
- [ ] La edición agrupa modo, ingeniería controlada, modo rápido y ajustes por agente (modelo, esfuerzo y nivel de servicio). Se identifican los cambios pendientes y cómo guardarlos o descartarlos.
- [ ] Se distingue entre usar un perfil en la sesión, definirlo como predeterminado y fijarlo o retirarlo del repositorio.
- [ ] Publicar o retirar, duplicar, renombrar, exportar y eliminar tienen etiquetas claras. Las confirmaciones indican qué perfil se afecta y si la acción es irreversible.
- [ ] Cada operación muestra cuándo está en curso y, al completarse, confirma qué cambió y en qué perfil. Cancelar no se informa como éxito ni como error.
- [ ] Si una acción falla, el mensaje indica qué no se pudo hacer y cómo seguir. Revisar también nombres inválidos y errores de lectura, importación y exportación.
- [ ] La carga, la lista vacía, la desconexión y el escritorio desactualizado se distinguen entre sí. Si falla la carga, se puede reintentar.
- [ ] En el panel móvil, los controles y mensajes se leen completos y se pueden usar sin que se superpongan.

S3 #6 Reorganizar Ajustes: agrupar sonido y vibración y dejar «Acerca de» al final
### Cambio propuesto

En Ajustes, reunir los dos interruptores en un apartado propio llamado «Sonido y vibración» y dejar «Acerca de» como última opción.

### Criterios de aceptación

- [ ] «Acerca de» aparece siempre al final de Ajustes, incluso cuando se agregan otras opciones.
- [ ] «Sonidos» y «Vibración» aparecen juntos en el nuevo apartado, sin duplicarse en la lista principal.
- [ ] Cada interruptor se puede activar y desactivar sin cambiar el otro. Al volver a abrir la app se conservan ambas preferencias.

## Tasks
T1 S1 Workspace appearance — Desktop worker + Go inline — verified — Desktop 8db5656d, Go 02d6aa4
T2 S2 Profiles — worker + inline — tested — b7da12c
T3 S3 Settings — inline — verified — cf6efed
T4 S1–S3 Checks and commits — inline — checks run with exceptions — cf6efed, 02d6aa4, b7da12c

## Log
L1 hagamos de momento 8,7 y 6
L2 Preserve local uncommitted changes; no publishing.
L3 Sí, implementar en ambos (recomendado)
L4 Desktop branch feat/go-workspace-badges. Add optional badge {color?: "#RRGGBB", icon?: snake_case} for explicitly configured attributes, with color resolved by Desktop.
L5 Parallel implementation: Desktop producer and profiles; inline Settings before Go consumer.
L6 S3 RED 2, GREEN 66; typecheck and 945 tests passed. expo-doctor 19/20 (existing patch mismatches).
L7 Expo lint bootstraps its config; 34 errors, 27 warnings. No package updates in scope.
L8 S1 Go RED missing color; GREEN 112 console tests including independent updates, defaults. Only the two badge hunks staged in console.test.tsx. Desktop verification pending.
L9 S1 all 64 SVGs matched Desktop; cargo fmt, clippy and cargo test passed (2622 passed, 6 ignored).
L10 S2 27 profile and panel tests passed after correcting stale empty-state assertion and checking unlink name and not_ready. Go typecheck + 953 tests passed; no emulator available. Lint 34 errors and 27 warnings, expo-doctor 19/20; no dependency updates or lint config retained.
L11 Final Go checks: typecheck and 953 tests passed. Expo Doctor still reports five existing patch mismatches. Lint findings on unchanged lines. Mobile visual verification pending. No push or issue closure.
