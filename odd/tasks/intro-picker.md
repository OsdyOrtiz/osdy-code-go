# Intro picker
Branch: feat/intro-picker. Original baseline: 86f8a45e881d7ac139d2f2a24ba2dd64883ee07f.
Voltaje is the current working intro; keep unrelated theme work separate.

## Specs
S1. “dejame en ajustes tres condiguraciones de intro, que exista un apartado de Intros y que al entrar alli me permita elegir entre tres intros”
S2. “el que teniamos al inicio”
S3. “el nuevo que armamos” — “sabes voltaje no me gusta podes hacer el sonido mas clean, o sea las baterias creo que son las que suenan mal”
S4. “te doy libertad creativa a que armes el tuyo propio con lo que vos querras meterle.”

## Tasks
T1 · S3 · parent · clean mix done cd3bfff · 1095 tests, doctor 20/20; original choreography independent proof blocked · 0f915d5 · 1071 tests, typecheck, doctor 20/20; independent verification stopped before probes: unrelated themeCatalog.ts differs from candidate
T2 · S1 · worker · done · d19659b · 174 targeted tests, 1095 suite, typecheck and doctor 20/20. Slice boundary after settings.
T3 · S2–S4 · worker · independent verification blocked · abc527c · second slice: 1095 tests, typecheck, Expo Doctor 20/20, lint 28 warnings and no errors.

## Log
L1. sabes que dejame en ajustes tres condiguraciones de intro, que exista un apartado de Intros y que al entrar alli me permita elegir entre tres intros el que teniamos al inicio, el nuevo que armamos y te doy libertad creativa a que armes el tuyo propio con lo que vos querras meterle.
L2. Original = baseline 4.6 s; Voltaje = current 3 s default; third = Prisma, an original electronic score and a refracted light effect.
L3. Seam: T2 owns src/ui/introPreference.ts, exports type IntroId = 'original' | 'voltaje' | 'prisma' and introPreference(): IntroId (synchronous). T3 owns Intro, reading this preference on mount. T3 uses assets/sounds/intro.wav (Voltaje), intro-original.wav (original) and intro-prisma.wav (Prisma, 3 s), supplied by parent.
L4. sabes voltaje no me gusta podes hacer el sonido mas clean, o sea las baterias creo que son las que suenan mal
L5. T3 independent preflight ran zero tests: dependency symlink rejected; corrected setup lacked app.json. No automatic retry. Parent ran 160 targeted tests, then strengthened the save/remount test and ran it with the banner probe (2 passed). No device available.
