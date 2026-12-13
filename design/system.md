# Osdy Code Go — design system

Synced from the project's design source. Every value below is read from that source; nothing is invented.

Source: `src/ui/theme.ts` (colors, radii, spacing, type sizes, mono family) and `src/ui/Intro.tsx` (intro motion).
Brand artwork (badge layers, wordmark glyphs) comes from the desktop app: `osdy-code-desktop/crates/app/assets/brand/`.

## Colors

| Token | Value | Usage | Source |
| --- | --- | --- | --- |
| `bg` | `#15112b` | App background (Mapache Neon Tokyo) | `src/ui/theme.ts` |
| `fg` | `#c0caf5` | Primary text | `src/ui/theme.ts` |
| `accent` | `#bb9af7` | Accent, "Code" in the wordmark, tagline | `src/ui/theme.ts` |
| `brand` | `#739bfd` | Badge fur, brand blue | `src/ui/theme.ts` |
| `amber` | `#e0af68` | Wordmark cursor, warm accent | `src/ui/theme.ts` |
| `wordmarkOsdy` | `#7aa2f7` | "Osdy" in the wordmark, primary button | `src/ui/theme.ts` |
| `ok` | `#8ccf7e` | Success, finished | `src/ui/theme.ts` |
| `warn` | `#e5c07b` | Warning, waiting for input | `src/ui/theme.ts` |
| `danger` | `#e06c75` | Error, deny | `src/ui/theme.ts` |
| `window` | `#1a1731` | Window layer | `src/ui/theme.ts` |
| `panel` | `#1d1834` | Panels, sidebar | `src/ui/theme.ts` |
| `screen` | `#1e1a36` | Screen layer | `src/ui/theme.ts` |
| `popover` | `#201b38` | Popovers, sheets | `src/ui/theme.ts` |
| `surface` | `#241f3d` | Cards | `src/ui/theme.ts` |
| `raised` | `#2e2849` | Raised controls | `src/ui/theme.ts` |
| `hover` | `#3a3358` | Pressed / hover | `src/ui/theme.ts` |
| `well` | `#18142f` | Inputs, code wells | `src/ui/theme.ts` |
| `border` | `#373054` | Borders | `src/ui/theme.ts` |
| `muted` | `#9096bc` | Secondary text | `src/ui/theme.ts` |
| `faint` | `#6e7194` | Tertiary text, meta | `src/ui/theme.ts` |
| `onAccent` | `#221c3b` | Text on accent fills | `src/ui/theme.ts` |
| `glass` | `rgba(21, 17, 43, 0.90)` | Glass surfaces | `src/ui/theme.ts` |
| `glassBorder` | `rgba(192, 202, 245, 0.09)` | Glass borders | `src/ui/theme.ts` |
| `sky` | `#0c0a22 → #1a1240 → #2a1a52 → #45206a → #6a2a78` | Sky gradient backdrop | `src/ui/theme.ts` |

Badge layer colors (desktop artwork's own colors, `osdy-code-desktop/crates/app/src/shared/banner.rs`): disc `#15162a`, fur `#739bfd`, inner ears `#71779f`, tuft `#e3aa69`, brows `#b4c3f8`, muzzle `#c3cef9`, nose `#16182b`, code eyes `#74cbfd`.

## Typography

| Token | Value | Source |
| --- | --- | --- |
| `typeSize.caption` | `12` | `src/ui/theme.ts` |
| `typeSize.small` | `13` | `src/ui/theme.ts` |
| `typeSize.label` | `14` | `src/ui/theme.ts` |
| `typeSize.body` | `16` | `src/ui/theme.ts` |
| `typeSize.title` | `18` | `src/ui/theme.ts` |
| `typeSize.heading` | `26` | `src/ui/theme.ts` |
| `mono` | `Menlo` (iOS) / `monospace` (Android) | `src/ui/theme.ts` |

UI text uses the platform system font.

## Spacing

| Token | Value | Source |
| --- | --- | --- |
| `spacing.xs` | `4` | `src/ui/theme.ts` |
| `spacing.sm` | `6` | `src/ui/theme.ts` |
| `spacing.md` | `8` | `src/ui/theme.ts` |
| `spacing.lg` | `12` | `src/ui/theme.ts` |
| `spacing.xl` | `16` | `src/ui/theme.ts` |
| `spacing.xxl` | `20` | `src/ui/theme.ts` |

## Radius

| Token | Value | Source |
| --- | --- | --- |
| `radii.xs` | `6` | `src/ui/theme.ts` |
| `radii.well` | `8` | `src/ui/theme.ts` |
| `radii.card` | `12` | `src/ui/theme.ts` |
| `radii.pane` | `16` | `src/ui/theme.ts` |
| `radii.island` | `18` | `src/ui/theme.ts` |
| `radii.pill` | `999` | `src/ui/theme.ts` |

## Shadows

The source defines no shadow tokens; depth comes from layered surface colors and glass borders.

## Motion

| Token | Value | Source |
| --- | --- | --- |
| `intro.choice` | `original`, `voltaje` (default), `prisma`; read once when the intro mounts | `src/ui/introPreference.ts`, `src/ui/brand/introTimings.ts` |
| `intro.keys` | Voltaje/Prisma `150, 200, 250, 300, 350, 500, 550, 600, 650 ms` from playback start; Original `410, 505, 570, 640, 730, 1180, 1285, 1365, 1450 ms` | `src/ui/brand/introTimings.ts` |
| `intro.goAt` | charge `150 ms` after the last key (`800` / Original `1600 ms`), settle `1600 ms` later (`2400` / `3200 ms`) | `src/ui/Intro.tsx` |
| `intro.glitch` | slice changes at `1980, 2022, 2100, 2238, 2313 ms` for Voltaje; Original, Prisma and banners keep even `84 ms` holds | `src/ui/brand/introTimings.ts` |
| `intro.sky` | Voltaje: guitar glow at `596, 1745, 2400 ms`; spark accents at `300, 900, 1500, 2100, 2400 ms`. Original: the sky without accents. Timed to playback, independent of volume. | `src/ui/brand/IntroSky.tsx` |
| `intro.prisma` | on black, a white beam fades in over `600 ms` and splits behind the logo into cyan, violet and amber rays, each revealed on its chord at `800, 1600, 2400 ms` (peak 1, rest 0.7 after `500 ms`); the halo blooms 0.3–0.7 on each chord. Still at rest with motion off. | `src/ui/brand/PrismaSky.tsx` |
| `intro.taglineAt` | `2430/2490 ms`, `10 ms` per character, `300 ms` rise; Original `3260/3380 ms`, `25 ms`, `500 ms` | `src/ui/brand/introTimings.ts` |
| `intro.heartAt` | `2560 ms`, drop `290 ms`; Original `3500 ms`, drop `450 ms` | `src/ui/brand/introTimings.ts` |
| `intro.exit` | music stops at `3000 ms` (Original `4600 ms`); waits for a tap; fade `600 ms` | `src/ui/Intro.tsx` |
| `intro.music` | `intro.wav` (Voltaje), `intro-original.wav`, `intro-prisma.wav` | `src/feedback/index.ts` |
| `intro.hop` | up `180 ms` ease-out cubic, down `270 ms` ease-in cubic | `src/ui/Intro.tsx` |
| `intro.particles` | `850 ms` ease-out cubic, `80 ms` stagger | `src/ui/Intro.tsx` |

Desktop reference (`banner.rs`, `finale.rs`): eye period 10 s (blink 4.85–5 s, wink 9.3–10 s), cursor holds 1.5 s then breathes over 1.4 s (opacity 0.15–1), tagline types at 25 ms per character.

Reduced motion: the intro shows the composed final frame with the "Tocá para empezar" hint; a tap enters the app (`src/ui/useReducedMotion.ts`, `src/ui/Intro.tsx`).

## Components

- `Badge` / `Wordmark` — `src/ui/Brand.tsx`: raccoon badge and "Osdy Code_" wordmark.
- `Button` — `src/ui/Button.tsx`; `Chip` — `src/ui/Chip.tsx`; `Glass` — `src/ui/Glass.tsx`; `Spinner` — `src/ui/Spinner.tsx`.
- `Backdrop` — `src/ui/Backdrop.tsx`: sky gradient scene behind screens.
