/**
 * Colour themes for the scroll-world experience.
 *
 * This file is the single source of truth: the CSS variables for every theme
 * are generated from it (see `buildThemeCss`), and the 3D scene reads its
 * colours from the same definitions.
 *
 * The five non-default palettes come from @yahyavision's "Gradient Color
 * Palettes". `stops` are the palette's original 0/25/50/75/100% colours. Where
 * a palette's accent is too light for text on cream (WCAG AA, 4.5:1), `accent`
 * is a slightly darkened step of the same hue; the swatches and gradients
 * still use the original stops.
 */

export type ThemeId =
  | "classic"
  | "cherry-cola"
  | "rose-gold"
  | "desert-sand"
  | "steel-sky"
  | "matcha-latte";

export interface SceneColors {
  background: string;
  floor: string;
  paper: string;
  border: string;
  accent: string;
  keyLight: string;
  skyLight: string;
  groundLight: string;
  particles: string;
  wisps: string;
}

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  category: string;
  /** Original palette stops, light → dark (or as published). */
  stops: [string, string, string, string, string];
  /** Page background. */
  ink: string;
  /** Lightest surface tint used by the glass panels. */
  surface: string;
  /** Primary text. */
  bone: string;
  /** Secondary text. */
  boneDim: string;
  /** Tertiary text (labels, captions). */
  muted: string;
  /** Accent for links, highlights, and the primary button. */
  accent: string;
  /** Hover state of the primary button. */
  accentStrong: string;
  /** Text on top of `accent` / `accentStrong`. */
  accentForeground: string;
  scene?: Partial<SceneColors>;
}

export const DEFAULT_THEME: ThemeId = "classic";
export const THEME_STORAGE_KEY = "cv-theme";

export const themes: ThemeDefinition[] = [
  {
    id: "classic",
    name: "Classic",
    category: "Original",
    stops: ["#F9F7F4", "#E8DFD4", "#B08A7A", "#861B13", "#2A2724"],
    ink: "#F9F7F4",
    surface: "#FDFBF8",
    bone: "#2A2724",
    boneDim: "#5C5650",
    muted: "#756D65",
    accent: "#861B13",
    accentStrong: "#2A2724",
    accentForeground: "#FAFAFA",
    // The original hand-tuned scene, kept exactly.
    scene: {
      background: "#F5F0E8",
      floor: "#F3ECE4",
      paper: "#FFFFFF",
      border: "#E8DFD4",
      accent: "#861B13",
      keyLight: "#FFF8F0",
      skyLight: "#FFF5EB",
      groundLight: "#E8DFD4",
      particles: "#D4C4B0",
      wisps: "#F0E6D8",
    },
  },
  {
    id: "cherry-cola",
    name: "Cherry Cola",
    category: "Deep",
    stops: ["#FFE4E1", "#F28B82", "#C0262E", "#6E0F1A", "#2A0A0D"],
    ink: "#FFF7F5",
    surface: "#FFFBFA",
    bone: "#2A0A0D",
    boneDim: "#5E3A3D",
    muted: "#80585B",
    accent: "#C0262E",
    accentStrong: "#6E0F1A",
    accentForeground: "#FFFFFF",
  },
  {
    id: "rose-gold",
    name: "Rosé Gold",
    category: "Elegant",
    stops: ["#FFF4EC", "#F8D7C9", "#E8A598", "#C27C7E", "#7A4A57"],
    ink: "#FFF7F1",
    surface: "#FFFCF9",
    bone: "#3A2128",
    boneDim: "#6A4A52",
    muted: "#86666C",
    accent: "#7A4A57",
    accentStrong: "#4E2A35",
    accentForeground: "#FFFFFF",
  },
  {
    id: "desert-sand",
    name: "Desert Sand",
    category: "Earthy",
    stops: ["#FFF5E1", "#F4D6A0", "#E0A96D", "#B5674D", "#5E3023"],
    ink: "#FFF8EB",
    surface: "#FFFCF5",
    bone: "#2E1A10",
    boneDim: "#5E4334",
    muted: "#7E6352",
    accent: "#A0563D",
    accentStrong: "#5E3023",
    accentForeground: "#FFFFFF",
  },
  {
    id: "steel-sky",
    name: "Steel Sky",
    category: "Neutral",
    stops: ["#F1F5F9", "#CBD5E1", "#94A3B8", "#475569", "#0F172A"],
    ink: "#F4F7FA",
    surface: "#FAFCFD",
    bone: "#0F172A",
    boneDim: "#475569",
    muted: "#5B687D",
    accent: "#475569",
    accentStrong: "#0F172A",
    accentForeground: "#FFFFFF",
  },
  {
    id: "matcha-latte",
    name: "Matcha Latte",
    category: "Earthy",
    stops: ["#F7F3E3", "#DCE6B8", "#A9C97A", "#5E8F4A", "#24452C"],
    ink: "#FAF8EE",
    surface: "#FDFCF6",
    bone: "#1E2B20",
    boneDim: "#4B5A47",
    muted: "#657260",
    accent: "#4A763A",
    accentStrong: "#24452C",
    accentForeground: "#FFFFFF",
  },
];

export const themeIds = themes.map((theme) => theme.id);

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && (themeIds as string[]).includes(value);
}

export function getTheme(id: string | null | undefined): ThemeDefinition {
  return themes.find((theme) => theme.id === id) ?? themes[0];
}

/* -------------------------------------------------------------------------- */
/* Colour helpers                                                             */
/* -------------------------------------------------------------------------- */

function toRgb(hex: string): [number, number, number] {
  const value = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
}

function toHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b]
    .map((c) => Math.round(c).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()}`;
}

/** Linear sRGB mix: `amount` 0 → a, 1 → b. */
export function mix(a: string, b: string, amount: number): string {
  const ca = toRgb(a);
  const cb = toRgb(b);
  return toHex([0, 1, 2].map((i) => ca[i] + (cb[i] - ca[i]) * amount) as [
    number,
    number,
    number,
  ]);
}

/** Scene colours, derived from the palette unless the theme overrides them. */
export function getSceneColors(theme: ThemeDefinition): SceneColors {
  const [s0, s1, s2] = theme.stops;
  const derived: SceneColors = {
    background: mix(theme.ink, s1, 0.22),
    floor: mix(theme.ink, s1, 0.32),
    paper: mix("#FFFFFF", s0, 0.45),
    border: mix(theme.ink, s2, 0.3),
    accent: theme.accent,
    keyLight: mix("#FFFFFF", s0, 0.5),
    skyLight: mix("#FFFFFF", s0, 0.7),
    groundLight: mix(theme.ink, s1, 0.5),
    particles: mix(theme.ink, s2, 0.55),
    wisps: mix(theme.ink, s1, 0.45),
  };
  return { ...derived, ...theme.scene };
}

/* -------------------------------------------------------------------------- */
/* CSS + pre-paint script                                                     */
/* -------------------------------------------------------------------------- */

function themeVariables(theme: ThemeDefinition): string {
  const [, s1, s2, s3, s4] = theme.stops;
  return [
    `--world-ink:${theme.ink}`,
    `--world-surface:${theme.surface}`,
    `--world-bone:${theme.bone}`,
    `--world-bone-dim:${theme.boneDim}`,
    `--world-muted:${theme.muted}`,
    `--world-accent:${theme.accent}`,
    `--world-accent-strong:${theme.accentStrong}`,
    `--world-accent-fg:${theme.accentForeground}`,
    `--world-gradient:linear-gradient(90deg,${s1},${s2},${s3},${s4})`,
  ].join(";");
}

/**
 * Per-theme CSS variables, scoped so they override the defaults declared on
 * `.scroll-world-root` in globals.css.
 */
export function buildThemeCss(): string {
  return themes
    .map(
      (theme) =>
        `:root[data-theme="${theme.id}"] .scroll-world-root{${themeVariables(theme)}}`,
    )
    .join("\n");
}

/**
 * Inline script that applies the saved theme before first paint, so there is
 * no flash of the default palette.
 */
export function buildThemeInitScript(): string {
  const inks = Object.fromEntries(themes.map((theme) => [theme.id, theme.ink]));
  return `(function(){try{var t=${JSON.stringify(inks)};var s=localStorage.getItem(${JSON.stringify(
    THEME_STORAGE_KEY,
  )});var id=s&&t[s]?s:${JSON.stringify(DEFAULT_THEME)};document.documentElement.dataset.theme=id;var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",t[id]);}catch(e){document.documentElement.dataset.theme=${JSON.stringify(
    DEFAULT_THEME,
  )};}})();`;
}
