# Go 2.0.0 — dependencies and lint
Branch: feat/go-2-lint, based on feat/go-issues-8-7-6.

## Specs
S1 «esas dependencias desactualizadas» — expo ~58.1.3, expo-camera ~58.0.15, expo-dev-client ~58.0.23, expo-file-system ~58.0.18, react-native 0.88.2.
S2 «los 34 errores en lineas los podemos arreglar»
S3 «tambien ya quiero ir versionando el app o sea colocandole numeros» — «lo vamos a dejar en 2 e iniciar desde alli»

S4 «despues de esto hacemos merge al main y hacemos realese de ambos proyectos» — «todo lo que esta en main tiene que hacerse realese»

## Tasks
T1 S1 Expo compatibility and reproducible lint setup — inline — verified — a98e1cb
T2 S2 UI and animation lint — worker — tested — 0b4ff7f
T3 S2 Feature lint — worker + inline — tested — 97ed65f
T4 S2 Screen lint — worker + inline — reduced-motion correction passed — 626cf68
T5 S3 Version 2.0.0 — inline — verified — 40dcb36

T6 S4 Integrate and verify both projects — inline — done — f1a8962 / 515a9545
T7 S4 Publish Desktop and Go releases — inline — done — Go v2.0.0-build.18 f1a8962, Desktop v2.17.0 d12adb8c

## Log
L1 ok esas dependencias desactualizadas y los 34 errores en lineas los podemos arreglar, tambien ya quiero ir versionando el app o sea colocandole numeros
L2 lo vamos a dejar en 2 e iniciar desde alli
L3 Baseline expo-doctor 19/20; Expo lint 34 errors and 27 warnings. Preserve local changes and existing build numbering; no publishing.
L4 Existing Expo lint report provides RED for T2–T4. Preserve behavior and test expectations; no rule suppression.
L5 despues de esto hacemos merge al main y hacemos realese de ambos proyectos
L6 T1 checks 953 tests, typecheck, Expo Doctor 20/20; isolated dependency slice a98e1cb. Prior feature commits are separate review units. Desktop 2.16.0 -> 2.17.0; Go 2.0.0.
L7 Version metadata, host handshake RED -> GREEN 21 tests. Interim full suite: 3 failures (spinner mock, motion bar gestures), workers correcting. Clean main worktrees isolate unrelated local changes. Go main 9d44f0f, Desktop df612199.
L8 UI 105 tests and zero lint errors; adjusted mocked lazy initialization. Desktop locked suite passed, PR OsdyOrtiz/osdy-code-desktop#31 open, CI running.
L9 todo lo que esta en main tiene que hacerse realese
L10 Baseline tags match both origin/main commits. Verify final tags against complete main heads. Screen lint green but two timing changes under correction.
L11 Full suite after gesture and spinner corrections: 953 passed, typecheck green, Expo Doctor 20/20. UI slice 0b4ff7f.
L12 2.0.0 metadata + handshake committed with green typecheck, suite and doctor.
L13 171 feature tests passed. Fixed a frozen reset countdown revealed by the minute-advance regression test and shared gesture handling.
L14 45 composer/usage tests, 955 total, typecheck and doctor passed. Remaining lint error in T4: setFrameAt used before declaration.
L15 Screen regression tests confirm working time survives list remount and recent-session ages continue updating. 328 tests passed, 0 screen lint errors.
L16 0 lint errors, 26 warnings before merge. Merged candidate in registered Go main worktree resolves conflicts in account/index, MotionBar, EffortSlider and Intro preserving Touch, haptic crossings and key sounds.
L17 Clean Go main candidate: npm ci, typecheck, 1001 tests, Expo Doctor 20/20 and lint 0 errors (26 warnings). Desktop PR macOS lifecycle test observed 0 rpc log entries instead of 1; local full suites passed. Waiting for failed job verification.
L18 Independent verification found stale recent-session ages with reduced motion. Reproduced 3 vs 5 min; switched merge candidate to useMinuteClock and tested both preferences.
L19 Integrated candidate passed homeSessions, full suite, typecheck, doctor, lint.
L20 Go main merge f1a8962 (parents 9d44f0f, 626cf68); independently reviewed, 1002 tests passed, doctor 20/20, lint 0 errors / 26 warnings. Push and release watch launched.
L21 Desktop #31 CI green on all platforms on failed-job rerun. Merged 515a9545; credits unchanged. Desktop notes and version prepared.
L22 Go release run 49124520231 passed, signed APK uploaded (108973082 bytes), stable tag v2.0.0-build.18 = origin/main f1a8962. Desktop local Cargo checks and independent release review passed.
L23 Desktop main d12adb8c release: 2.17.0 confirmed against origin/main. CI 49125626639 and Cache warm 49125626717 succeeded. Tag publication and release workflow watch started.
L24 Desktop release run 49127173204 successful. Both stable tags equal fetched origin/main. Five Desktop assets match SHA256SUMS via GitHub digests; release body matches committed notes. Clean temporary integration worktrees removed, existing local edits preserved.
