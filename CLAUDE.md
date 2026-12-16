@AGENTS.md

# CV – Executive Presence

Single-page personal CV for Timothy Chin (timothychin.com). One scroll-driven page: a fixed Three.js "world" canvas (a stylised Manhattan flyover) sits behind six frosted-glass content sections (hero, about, experience, skills, projects, contact). Light-only palette with switchable colour themes (default "Classic": golden-hour peach with burgundy accent). The hero and contact sections are "bold" panels (deep accent gradient, light text) that bookend the page; the sections between are frosted glass. Playfair Display headings, Inter body.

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
  - `scene/city.ts` – the 3D world: a stylised Manhattan (seeded, so the skyline is stable). Scrolling flies the camera north up the island via the waypoints in `chapters.ts`; the last chapter swings round to look back at Midtown. Buildings are capped below the camera's flight path, so moving a waypoint never puts the camera inside a tower. Each building has a real-world material (glass, limestone, brick, brownstone) that stays the same in every theme, and windows that light up towards dusk (`world.windows` per chapter in `chapters.ts`). Materials come from a separate seeded stream (`materialRandom`): never add `random()` calls to the layout code, or the whole skyline reshuffles.
  - `scene/build-executive-presence-world.ts` – water, lights, particles and the sky dome (horizon = fog colour, plus a low sun glow).
- `lib/seo/` – metadata and JSON-LD helpers

## Conventions and gotchas

- **Two scroll systems, on purpose.** `scroll-conductor` drives the 3D camera from section *centres* (`[data-cam]`). The UI's active chapter is computed separately in `ScrollWorldExperience` from a reading line near the top of the viewport. Don't merge them: using the camera anchors for the nav makes it highlight the wrong section.
- Chapter ids in `lib/world/chapters.ts` must match section `id`s in `WorldChapterSections.tsx`. Adding or removing a section means editing both.
- Navigation links are real `<a href="#id">` elements with an `onClick` that smooth-scrolls. Keep them as anchors so they work without JS and with modifier-clicks.
- Sections use `scroll-margin-top` (in `globals.css`) to clear the fixed header, and are `tabIndex={-1}` so focus can move to them after navigation.
- Theming: six light colour themes (Classic default, plus Cherry Cola, Rosé Gold, Desert Sand, Steel Sky, Matcha Latte), chosen via `ThemeSwitcher` in the header and stored in `localStorage` (`cv-theme`). `lib/theme/themes.ts` is the single source of truth: it generates each theme's CSS variables (injected in `app/layout.tsx`), the pre-paint script that sets `<html data-theme>`, and the 3D scene colours (`runtime.setColors`). Never hardcode colours in components or `globals.css`; use the `--world-*` variables or Tailwind tokens (`text-accent-cta`, `text-muted-foreground`). Keep text tokens at WCAG AA (4.5:1) against `ink`. There is no dark mode.
- Bold panels: `<WorldContentSurface tone="bold">`. Their colours (`--world-block-*`) come from `getBlockColors()` in `themes.ts`, which darkens the panel and lightens the text until everything passes AA, so a new theme needs no hand-tuning. The panel re-points the theme tokens locally, so inside it use the usual tokens, and `bg-[var(--world-raised)]` / `--world-card-bg` instead of `bg-white/…`.
- Honour `prefers-reduced-motion`: the canvas is not rendered and animations are disabled.
- Keep `aria-hidden` on purely decorative elements, add `sr-only` text for links that open a new tab, and keep the `world-focus` focus style on interactive elements.
- Visual changes: take screenshots at 1440×900 and 390×844 before and after. A Chromium build is in `~/Library/Caches/ms-playwright/`.

## Next.js

This is Next 16 with breaking changes from older versions (see `AGENTS.md`). Read `node_modules/next/dist/docs/` before using an API you're unsure of. Example: `themeColor` belongs in the `viewport` export, not `metadata`.

## Spec-driven workflow (optional)

`.claude/commands/speckit.*` and `.specify/` hold a GitHub spec-kit setup (`/speckit.specify`, `/speckit.plan`, …) with the `spec-driven-dev` agent in `.claude/agents/`. `.specify/memory/constitution.md` is **out of date**: it describes an earlier "CV-TUI" terminal/Catppuccin design that this site no longer follows. Update it with `/speckit.constitution` before relying on it.

## Environment

Copy `.env.example` to `.env.local`. `NEXT_PUBLIC_POSTHOG_KEY` is optional; analytics is skipped when it is unset.
