@AGENTS.md

# CV – Executive Presence

Single-page personal CV for Timothy Chin (timothychinkl.dev). One scroll-driven page: a fixed Three.js "world" canvas (a flyover of the real Manhattan) sits behind six frosted-glass content sections (hero, about, experience, skills, projects, contact). Light-only palette with switchable colour themes (default "Classic": golden-hour peach with burgundy accent). The hero and contact sections are "bold" panels (deep accent gradient, light text) that bookend the page; the sections between are frosted glass. Playfair Display headings, Inter body.

## Commands

- `pnpm dev` – dev server on **http://localhost:3999** (Turbopack)
- `pnpm build` – production build; also type-checks. Run before committing.
- `pnpm exec tsc --noEmit` – fast type-check
- `pnpm build:city` – rebuilds the 3D city's data file from public sources (only needed after changing `scripts/build-city-data.mjs`; downloads are cached, `--refresh` fetches them again)
- `pnpm lint` is defined but ESLint is **not installed**, so it does not work.

Package manager is pnpm. There is no test suite.

## Layout

- `app/` – `layout.tsx` (fonts, metadata, `viewport`), `page.tsx` (renders `ScrollWorldExperience`), `globals.css` (all styling), `providers.tsx` (PostHog)
- `components/world/` – the whole UI
  - `ScrollWorldExperience.tsx` – page shell; owns scroll → active chapter, progress bar, navigation
  - `WorldChapterSections.tsx` – all six sections' markup
  - `WorldNav.tsx`, `WorldChapterRail.tsx`, `WorldFooter.tsx`, `ScrollWorldCanvas.tsx`
  - `ui/` – `WorldContentSurface` (glass panel), `EditorialChip`, `icons.tsx` (inline SVG icons; no icon library)
- `lib/data/` – **all CV content** (`person.ts`, `experience.ts`, `skills.ts`, `projects.ts`). Edit copy here, not in components.
- `lib/world/` – Three.js runtime: `chapters.ts` (chapter ids, labels, camera waypoints), `scroll-conductor.ts`, `create-world-runtime.ts`, `scene/`
  - The city is **real**: about 50,000 buildings from NYC Open Data and OpenStreetMap, packed by `scripts/build-city-data.mjs` into `public/world/manhattan.bin` (~640 KB, gzipped) and decoded by `scene/city-data.ts`. Those two files must stay in step. World units are 45 m, +x east, -z north along the avenues; heights are stretched by `HEIGHT_STRETCH`. The licences require the footer credit and `public/world/NOTICE.txt`: keep both.
  - `scene/city.ts` – turns the data into instanced meshes, in blocks from south to north so off-screen ones are culled. Every building is one or more boxes (surveyed setbacks where OpenStreetMap has them) with a real colour and material that stay the same in every theme. Rooftop tanks, machinery and tree shades are added here from a seeded random stream. Phones skip small buildings away from the flight path.
  - `scene/landmarks.ts` – shapes boxes can't give: One World Trade Center, the Flatiron, the Statue of Liberty and the bridges, on their real sites.
  - `scene/facade.ts` – windows, curtain-wall mullions, shopfronts, cornices and roofs, drawn in the shader, not modelled. Windows light up towards dusk (`world.windows` per chapter).
  - `scene/effects.ts` – haze and the load animation (the city rises outwards from the camera), added to every material with `applyWorldEffects`. New materials need it too. Haze replaces `scene.fog`: three mixes fog in after tone mapping, which left a seam at the horizon. Its sun glow is shared with the sky through `scene/horizon.ts`.
  - **Moving a camera waypoint** (`chapters.ts`): buildings within two units of the path are cut down to stay below it, so the camera never flies through one, but that can visibly shorten a famous tower. The path past Billionaires' Row threads the gap between Central Park Tower and 111 West 57th Street with little to spare.
  - `scene/build-executive-presence-world.ts` – lights, shadows, particles; wires up the sky, water and city. The key light casts shadows (desktop only, `quality.shadows` in `world-config.ts`); its shadow camera follows the view each frame via `beforeRender`. If the city data fails to load, the harbour and sky still show.
  - `scene/sky.ts` – sky shader (horizon = haze colour, sun glow, clouds) and `SUN_DIRECTION`. It is also baked into `scene.environment` for reflections, re-baked on theme change.
  - `scene/water.ts` – river colour and noise-based ripples.
- `lib/seo/` – `metadata.ts` (`siteUrl` and all page metadata; the only place the domain is set, apart from `public/llms.txt`) and `structured-data.ts` (JSON-LD, built from `lib/data/`)

## Conventions and gotchas

- **Two scroll systems, on purpose.** `scroll-conductor` drives the 3D camera from section *centres* (`[data-cam]`). The UI's active chapter is computed separately in `ScrollWorldExperience` from a reading line near the top of the viewport. Don't merge them: using the camera anchors for the nav makes it highlight the wrong section.
- Chapter ids in `lib/world/chapters.ts` must match section `id`s in `WorldChapterSections.tsx`. Adding or removing a section means editing both.
- Navigation links are real `<a href="#id">` elements with an `onClick` that smooth-scrolls. Keep them as anchors so they work without JS and with modifier-clicks (`isPlainClick` in `lib/utils.ts` tells a modified click apart).
- Sections use `scroll-margin-top` (in `globals.css`) to clear the fixed header, and are `tabIndex={-1}` so focus can move to them after navigation.
- Theming: six light colour themes (Classic default, plus Cherry Cola, Rosé Gold, Desert Sand, Steel Sky, Matcha Latte), chosen via `ThemeSwitcher` in the header and stored in `localStorage` (`cv-theme`). `lib/theme/themes.ts` is the single source of truth: it generates each theme's CSS variables (injected in `app/layout.tsx`), the pre-paint script that sets `<html data-theme>`, and the 3D scene colours (`runtime.setColors`). Never hardcode colours in components or `globals.css`; use the `--world-*` variables or Tailwind tokens (`text-accent-cta`, `text-muted-foreground`). Keep text tokens at WCAG AA (4.5:1) against `ink`, and check them against the worst-case panel background `mix(ink, "#56463A", 0.12)` because the 3D scene shows through the glass. There is no dark mode.
- Bold panels: `<WorldContentSurface tone="bold">`. Their colours (`--world-block-*`) come from `getBlockColors()` in `themes.ts`, which darkens the panel and lightens the text until everything passes AA, so a new theme needs no hand-tuning. The panel re-points the theme tokens locally, so inside it use the usual tokens, and `bg-[var(--world-raised)]` / `--world-card-bg` instead of `bg-white/…`.
- The city is seen *around* the panels, not through them (the glass stays opaque for contrast): `globals.css` leaves about half a screen of open city between sections, and "View city" hides the panels.
- "View city" (header button) hides everything but the header via `data-city-view` on the page root, in `ScrollWorldExperience`. The page keeps its height so scrolling still flies the camera. The map credits (`MapCredits`) must stay visible in that state: the data licences require them.
- The canvas is shown at near full strength (opacity 0.9), so any text placed directly on the scene (outside a panel) needs a `.world-scrim` backing to stay readable.
- Startup: the runtime renders nothing until `world.prepare()` has loaded the city, baked the sky and compiled the shaders with `renderer.compileAsync` (shadow depth shaders still compile on the first frame); the canvas then fades in (`data-ready`). Don't render or bake synchronously during the build: cold shader compiles froze the page for ~2.5 s on a first visit.
- Never call `new Date()` while rendering a client component: the page is prerendered, so it causes hydration mismatches. `app/page.tsx` passes `currentMonth` down and revalidates daily.
- Honour `prefers-reduced-motion`: the canvas is not rendered and animations are disabled.
- Keep `aria-hidden` on purely decorative elements, add `sr-only` text for links that open a new tab, and keep the `world-focus` focus style on interactive elements.
- Visual changes: take screenshots at 1440×900 and 390×844 before and after. A Chromium build is in `~/Library/Caches/ms-playwright/`.

## Next.js

This is Next 16 with breaking changes from older versions (see `AGENTS.md`). Read `node_modules/next/dist/docs/` before using an API you're unsure of. Example: `themeColor` belongs in the `viewport` export, not `metadata`.

## Spec-driven workflow (optional)

`.claude/commands/speckit.*` and `.specify/` hold a GitHub spec-kit setup (`/speckit.specify`, `/speckit.plan`, …) with the `spec-driven-dev` agent in `.claude/agents/`. `.specify/memory/constitution.md` is **out of date**: it describes an earlier "CV-TUI" terminal/Catppuccin design that this site no longer follows. Update it with `/speckit.constitution` before relying on it.

## Environment

Copy `.env.example` to `.env.local`. `NEXT_PUBLIC_POSTHOG_KEY` is optional; analytics is skipped when it is unset.
