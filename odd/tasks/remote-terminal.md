# Remote terminal

Use the desktop's terminals (Osdy Code Desktop, `alacritty_terminal` panes) from the phone over the remote protocol.
Spans two repos: `osdy-code-desktop` (ADR, protocol doc, Rust server) and `OsdyCodeGo` (types, connection, screen).
Branch: `feat/dialogs-and-terminal` in OsdyCodeGo; a matching branch in osdy-code-desktop.

## Specs

- S1 — "poder usar la terminal de mi computadora por medio del app" / "poder abrir una terminal desde el app": the phone opens a new terminal on a desktop workspace and types into it, seeing its live output.
- S2 — Scope "Nuevas + adjuntarse a paneles existentes": the phone can also list and attach to terminal panes already open on the desktop. A terminal opened from the phone is a normal desktop pane, visible there.
- S3 — Security "Solo biometría en el teléfono": the phone asks for biometrics before opening or attaching to a terminal. No extra per-device permission on the desktop; the paired device token is the server-side gate (as today).
- S4 — Disconnect "Sigue viva y me reengancho": dropping the connection never kills the terminal. On reconnect the phone re-attaches and gets the current screen. A terminal ends only when its shell exits or someone closes it.
- S5 — Size "El último que la usó": the pane's cols/rows follow whoever typed or resized last (phone while you use it there, desktop when you return to it).

## Design (proposed, pending F1 spike)

Protocol additions (doc first, then `src/protocol.ts`):
- Inventory: `Tab.terminals?: [Terminal]`, reported through the existing `agents_changed` (no new event). Final contract: desktop `docs/remote-protocol.md` § Terminals and ADR-0006.
- `term_open { workspaceId, cwd?, cols, rows }` → `{ termId }` (creates a desktop pane).
- `term_attach { termId, cols, rows }` → `{ snapshot, seq }`; snapshot = visible screen + bounded scrollback serialized as ANSI from the alacritty grid.
- `term_input { termId, data }`, `term_resize { termId, cols, rows }`, `term_detach { termId }`, `term_close { termId }`.
- Events `term_output { termId, seq, data }` (raw PTY bytes, base64, coalesced ≤ 64 KiB per frame, rate-limited) and `term_exit { termId, code }`.
- Gap in `seq` or lagging client → the phone re-attaches and receives a fresh snapshot (no unbounded replay), like `subscribe`.

Phone: xterm.js bundled offline in a WebView (pattern of `src/features/genui/html/HtmlView.tsx`), extra key row (Esc, Tab, Ctrl, arrows, `|`, `~`, `/`), keyboard-aware layout.

## Tasks

| ID | Specs | Repo | Route | Status | Commit |
|---|---|---|---|---|---|
| T1 | S1–S5 | desktop | inline | done | desktop 02efb9c5 | ADR 0006 (revisits 0005 "Not in v1") + `docs/remote-protocol.md` terminal section |
| T2 | S1, S2, S4 | desktop | inline | done | no code: API check (L5) | Spike: tee raw PTY bytes from `features/terminal/mod.rs` + ANSI snapshot from `Term` grid |
| T3 | S1, S2, S4, S5 | desktop | worker | done (limit accepted) | 49fc5912, 236fcced, 62610535, 761175b7, d208c177 | `remote/server.rs`: inventory, term_* methods, output/exit events, backpressure, resize "last writer wins" |
| T4 | S1, S2, S4 | app | worker | done | 09860ce | `src/protocol.ts` types + connection handling (seq, resync, re-attach on reconnect) with Jest tests |
| T5 | S1, S5 | app | worker | done | beec950 | `TerminalScreen`: xterm.js WebView, extra keys, resize from layout |
| T6 | S2, S3 | app | worker | done (fixes after verify) | 2eba4ec, 7af3792 | Entry points (desktop/workspace list of terminals, "new terminal"), biometric gate |
| T7 | S1–S5 | both | inline | pending | — | End-to-end on the phone over Tailscale; docs/help updated |

Risk: item 2 (security — a phone-reachable shell with the user's full privileges); T3 also item 4 (concurrency — PTY output fan-out and shared resize). T3 and T6 get their own commits and an independent verify.

## Log

- L1 — "tquier mejorar el ui de esos modales de confirmacion dentro del app.. hacete una rama para esa mejora y para luego meter la funcionalidad de poder abrir una terminal desde el app"
- L2 — "ok ahora hagamos la planeacion para que metamos la funcionalidad de poder usar la terminal de mi computadora por medio del app"
- L3 — Exploration: desktop is Rust + GPUI with `alacritty_terminal` panes (`crates/app/src/features/terminal/mod.rs:189–240`); remote protocol has no PTY methods; ADR 0005 lists terminals under "Not in v1"; phone has `react-native-webview` 14.0.1, Expo ~58.1.2, no xterm.
- L4 — Decisions: scope "Nuevas + adjuntarse a paneles existentes"; security "Solo biometría en el teléfono"; disconnect "Sigue viva y me reengancho (Recomendado)"; size "El último que la usó (Recomendado)".
- L5 — T2 spike (API check, alacritty_terminal 0.26): `EventLoop::new` takes any `T: EventedPty + OnResize + Send`; the traits are public, so a tee wrapper around `tty::Pty` copies raw output; `Term::grid()`/`mode()` are public for the ANSI snapshot. T1: desktop ADR-0006 + protocol § Terminals (term_open/attach/input/resize/detach/close; events term_output/size/resync/exit). Server wiring: requests reach GPUI through `ask_inventory` → `inventory::answer` (`server.rs:1239`, `inventory.rs:748`); desktop layout resizes the Term on every render (`terminal/mod.rs:1090-1117`), so T3 needs a remote size override cleared by desktop use.
- L6 — T4 done in 09860ce (797 tests). Slice boundary: OsdyCodeGo branch passed ~400 authored lines at 09860ce; T5+ form the next slice. T5 waits for `@xterm/xterm` + `@xterm/addon-fit` install. Desktop worker needed `polling` as a direct dep (approved) and a snapshot frame-cap rule: halve scrollback until it fits, else plain visible screen.
- L7 — T3 verify (desktop): no auth bypass; defects: (1) attach loses bytes the VTE parser holds (partial UTF-8/escape/sync update) without an offset gap; (2) resize overtakes queued output; (3) phone xterm auto-replies reclaim size; (4) snapshot alt-screen over blank primary + lost pending autowrap; (5) desktop sizes > 500x300 ignored by phone. Decision: 500x300 bounds apply only to phone requests.
- L8 — T6 verify (app): Back race + unknown_method cached across reconnect → fixed 7af3792. PIN fallback flagged; user: "Igual que YOLO: huella o PIN" (kept).
- L9 — Phone side of (3) and (5) fixed in bc3cbc4 (xterm query handlers silenced; any positive desktop size accepted, 819 tests). Desktop fixes for (1), (2), (4) and the (5) doc sentence: RED tests written uncommitted in osdy-code-desktop (tee.rs, snapshot.rs, terminals.rs); implementation pending — workers hit Codex quota.
- L10 — Desktop fixes inline (parent, worker quota out) in 62610535: tee tracks the last parser rest point (no partial UTF-8/escape, no open sync update) and attaches there with the tail queued; Feed orders sizes with output; snapshot repaints the last cell to keep pending wrap; alt-screen limitation → phones attached inside the alternate screen get term_resync when it closes (alacritty exposes no primary grid while alt is active). Protocol doc updated. cargo fmt, clippy -D warnings ok; cargo test all green (1372 app, 1035 core).
- L11 — Re-verify of 62610535 rejected the byte scanner (can't match what the parser applied: C0 inside CSI, sync timeout, combined mode sets) and flagged auto re-attach taking size + combined focus-mode replies. Rework 761175b7: scanner removed; term_attach waits for 200 ms of PTY silence (max 1 s) then snapshots at the current offset; alt-screen exit detected from the grid's mode on Wakeup; attach after exit still delivers term_exit. Phone 9951c8b: passive re-attach (reconnect/gap/resync) uses the terminal's current size; focus reports dropped from onData. Desktop: clippy ok, cargo test 1370 app + 1035 core green. Phone: 820 tests. Advisory left: size-only coalescing loses shrink/regrow transitions (pre-existing).
- L12 — Re-verify of 761175b7/9951c8b: phone size ownership on passive re-attach broken; quiet ≠ parser boundary (printf '\033['; sleep 0.35; …); alt transitions within one burst missed; stale attach mutated. Fixed: phone 72922d7 (resize during passive attach kept, size reclaimed before first keystroke, ?47/?1047 ignored); desktop d208c177 (silence check + attach in one update, stale ask skipped, weak view → not_found on close, doc states the limit). User decision on the remaining parser-boundary limit: "Aceptar el límite documentado y pasar a probar". Not fixed (advisory): passive attach when the desktop is >500 cols claims the phone size; local layout resize before ordered term_size; size-only shrink/regrow coalescing.
