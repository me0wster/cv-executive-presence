@AGENTS.md

# CV – Executive Presence

Single-page personal CV for Timothy Chin (timothychinkl.dev). One scroll-driven page: a fixed Three.js "world" canvas (a stylised Manhattan flyover) sits behind six frosted-glass content sections (hero, about, experience, skills, projects, contact). Light-only palette with switchable colour themes (default "Classic": golden-hour peach with burgundy accent). The hero and contact sections are "bold" panels (deep accent gradient, light text) that bookend the page; the sections between are frosted glass. Playfair Display headings, Inter body.

## Commands

- `pnpm dev` – dev server on **http://localhost:3999** (Turbopack)
- `pnpm build` – production build; also type-checks. Run before committing.
- `pnpm exec tsc --noEmit` – fast type-check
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
  - `scene/city.ts` – the 3D world: a stylised Manhattan (seeded, so the skyline is stable). Scrolling flies the camera north up the island via the waypoints in `chapters.ts`; the last chapter swings round to look back at Midtown. Buildings are capped below the camera's flight path, so moving a waypoint never puts the camera inside a tower. Each building has a real-world material (glass, limestone, brick, brownstone) that stays the same in every theme, and windows that light up towards dusk (`world.windows` per chapter in `chapters.ts`). Facade detail (windows, curtain-wall mullions, shopfronts, cornices) is drawn in the shader (`addFacadeDetail`), not modelled. Materials and street details (sidewalks, water tanks, rooftop units, tree shades) come from separate seeded streams (`materialRandom`, `detailRandom`): never add `random()` calls to the layout code, or the whole skyline reshuffles. Spires and bridge cables are steel, not the theme accent.
  - `scene/build-executive-presence-world.ts` – lights, shadows, particles; wires up the sky and water. The key light casts shadows (desktop only, `quality.shadows` in `world-config.ts`); its shadow camera follows the view each frame via `beforeRender`.
  - `scene/sky.ts` – sky shader (horizon = fog colour, sun glow, clouds) and `SUN_DIRECTION`. It is also baked into `scene.environment` for reflections, re-baked on theme change.
  - `scene/water.ts` – small ripple normals for the river.
- `lib/seo/` – `metadata.ts` (`siteUrl` and all page metadata; the only place the domain is set, apart from `public/llms.txt`) and `structured-data.ts` (JSON-LD, built from `lib/data/`)

## Conventions and gotchas

- **Two scroll systems, on purpose.** `scroll-conductor` drives the 3D camera from section *centres* (`[data-cam]`). The UI's active chapter is computed separately in `ScrollWorldExperience` from a reading line near the top of the viewport. Don't merge them: using the camera anchors for the nav makes it highlight the wrong section.
- Chapter ids in `lib/world/chapters.ts` must match section `id`s in `WorldChapterSections.tsx`. Adding or removing a section means editing both.
- Navigation links are real `<a href="#id">` elements with an `onClick` that smooth-scrolls. Keep them as anchors so they work without JS and with modifier-clicks.
- Sections use `scroll-margin-top` (in `globals.css`) to clear the fixed header, and are `tabIndex={-1}` so focus can move to them after navigation.
- Theming: six light colour themes (Classic default, plus Cherry Cola, Rosé Gold, Desert Sand, Steel Sky, Matcha Latte), chosen via `ThemeSwitcher` in the header and stored in `localStorage` (`cv-theme`). `lib/theme/themes.ts` is the single source of truth: it generates each theme's CSS variables (injected in `app/layout.tsx`), the pre-paint script that sets `<html data-theme>`, and the 3D scene colours (`runtime.setColors`). Never hardcode colours in components or `globals.css`; use the `--world-*` variables or Tailwind tokens (`text-accent-cta`, `text-muted-foreground`). Keep text tokens at WCAG AA (4.5:1) against `ink`, and check them against the worst-case panel background `mix(ink, "#4F5868", 0.12)` because the 3D scene shows through the glass. There is no dark mode.
- Bold panels: `<WorldContentSurface tone="bold">`. Their colours (`--world-block-*`) come from `getBlockColors()` in `themes.ts`, which darkens the panel and lightens the text until everything passes AA, so a new theme needs no hand-tuning. The panel re-points the theme tokens locally, so inside it use the usual tokens, and `bg-[var(--world-raised)]` / `--world-card-bg` instead of `bg-white/…`.
- The canvas is shown at near full strength (opacity 0.9), so any text placed directly on the scene (outside a panel) needs a `.world-scrim` backing to stay readable.
- Startup: the runtime renders nothing until `world.prepare()` has baked the sky and compiled every shader with `renderer.compileAsync`; the canvas then fades in (`data-ready`). Don't render or bake synchronously during the build: cold shader compiles froze the page for ~2.5 s on a first visit.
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
