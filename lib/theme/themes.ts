/**
 * Colour themes for the scroll-world experience.
 *
 * This file is the single source of truth: the CSS variables for every theme
 * are generated from it (see `buildThemeCss`), and the 3D scene reads its
 * colours from the same definitions.
 *
 * The five non-default palettes come from @yahyavision's "Gradient Color
 * Palettes". `stops` are the palette's original 0/25/50/75/100% colours. Where
 * a palette's accent is too light for text (WCAG AA, 4.5:1), `accent` is a
 * slightly darkened step of the same hue; the swatches and gradients
 * still use the original stops.
 *
 * Every theme also gets "bold" colours for the hero and contact panels (a deep
 * gradient with light text, see `getBlockColors`), derived from its accent and
 * nudged until every text colour passes WCAG AA on the panel.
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
  paper: string;
  keyLight: string;
  skyLight: string;
  groundLight: string;
  particles: string;
  wisps: string;
  /** Top of the sky; the horizon is `background`, so it meets the fog. */
  zenith: string;
  /** Glow around the low sun. */
  sun: string;
  water: string;
  park: string;
  foliage: string;
  /** Lit windows on the towers. */
  windows: string;
}

/** Colours of the bold (deep, light-on-dark) hero and contact panels. */
export interface BlockColors {
  /** Gradient start (top left, the lightest point of the panel). */
  from: string;
  /** Gradient end (bottom right). */
  to: string;
  text: string;
  textDim: string;
  /** Highlight on the panel: links, the eyebrow dot and the button. */
  accent: string;
  /** Text on top of `accent`. */
  accentForeground: string;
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
  block?: Partial<BlockColors>;
}

export const DEFAULT_THEME: ThemeId = "classic";
export const THEME_STORAGE_KEY = "cv-theme";

export const themes: ThemeDefinition[] = [
  {
    id: "classic",
    name: "Classic",
    category: "Original",
    stops: ["#F9F7F4", "#E8DFD4", "#B08A7A", "#861B13", "#2A2724"],
    ink: "#FBEFE6",
    surface: "#FFF8F2",
    bone: "#2A2724",
    boneDim: "#5C5650",
    muted: "#686059",
    accent: "#861B13",
    accentStrong: "#2A2724",
    accentForeground: "#FAFAFA",
    // Hand-tuned golden hour: warm haze at the horizon under a clear blue
    // sky, a low orange sun, and cool blue light in the shadows.
    scene: {
      background: "#EFCDB2",
      paper: "#FFF0E2",
      keyLight: "#FFC089",
      skyLight: "#B7C9E2",
      groundLight: "#A88F7C",
      particles: "#D9A06A",
      wisps: "#FAE0CF",
      zenith: "#86A6D0",
      sun: "#FFCF8F",
      water: "#4F6378",
      park: "#7A975A",
      foliage: "#4B6838",
      windows: "#FFB25E",
    },
    block: { accent: "#F2B880" },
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
    muted: "#7D5D64",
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
    muted: "#7A5F4F",
    accent: "#99523A",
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
    muted: "#576479",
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
    muted: "#5A6756",
    accent: "#446F38",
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

function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colours. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Moves `color` towards `towards` until it reaches `ratio` against `bg`. */
function ensureContrast(color: string, bg: string, towards: string, ratio = 4.5): string {
  let result = color;
  for (let step = 1; step <= 20 && contrast(result, bg) < ratio; step += 1) {
    result = mix(color, towards, step / 20);
  }
  return result;
}

/**
 * Bold panel colours. The panel is darkest at `to`; its lightest point is
 * `from` under the accent-tinted highlight (16%, see globals.css), so text is
 * checked against that.
 */
export function getBlockColors(theme: ThemeDefinition): BlockColors {
  const [s0, s1] = theme.stops;
  const accentBase = theme.block?.accent ?? s1;
  // Darken the accent until white reads comfortably (8:1) on the panel's
  // lightest point; light accents (sand, matcha) need more than deep ones.
  let from = theme.block?.from ?? mix(theme.accent, "#000000", 0.1);
  for (let darken = 0.14; !theme.block?.from && darken < 0.8; darken += 0.04) {
    if (contrast("#FFFFFF", mix(from, accentBase, 0.16)) >= 8) break;
    from = mix(theme.accent, "#000000", darken);
  }
  const to = theme.block?.to ?? mix(from, "#000000", 0.5);
  // The highlight is tinted with the accent itself, so settle the accent
  // first (lightening it lightens the panel too, hence the second pass).
  const firstPass = ensureContrast(accentBase, mix(from, accentBase, 0.16), "#FFFFFF");
  const accent = ensureContrast(firstPass, mix(from, firstPass, 0.16), "#FFFFFF");
  const lightest = mix(from, accent, 0.16);
  const text = ensureContrast(theme.block?.text ?? mix("#FFFFFF", s0, 0.5), lightest, "#FFFFFF", 7);
  const textDim = ensureContrast(theme.block?.textDim ?? mix(text, from, 0.22), lightest, text);
  const accentForeground = ensureContrast(theme.block?.accentForeground ?? to, accent, "#000000");
  return { from, to, text, textDim, accent, accentForeground };
}

/** Scene colours, derived from the palette unless the theme overrides them. */
export function getSceneColors(theme: ThemeDefinition): SceneColors {
  const [s0, s1, s2] = theme.stops;
  const background = mix(theme.ink, s1, 0.22);
  const derived: SceneColors = {
    background,
    paper: mix("#FFFFFF", s0, 0.45),
    keyLight: mix("#FFE4C4", s0, 0.35),
    skyLight: mix("#BCCDE4", s0, 0.35),
    groundLight: mix(theme.ink, s1, 0.5),
    particles: mix(theme.ink, s2, 0.55),
    wisps: mix(theme.ink, s1, 0.45),
    zenith: mix("#A3B9D8", background, 0.4),
    sun: mix("#FFE7C4", s1, 0.3),
    // The city's real-world colours (river, park), pulled a little towards
    // the haze so they sit in the theme's light.
    water: mix("#52667A", background, 0.2),
    park: mix("#7A975A", background, 0.18),
    foliage: mix("#4B6838", background, 0.1),
    windows: mix("#FFC47A", s1, 0.25),
  };
  return { ...derived, ...theme.scene };
}

/* -------------------------------------------------------------------------- */
/* CSS + pre-paint script                                                     */
/* -------------------------------------------------------------------------- */

function themeVariables(theme: ThemeDefinition): string {
  const [, s1, s2, s3, s4] = theme.stops;
  const block = getBlockColors(theme);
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
    `--world-block-from:${block.from}`,
    `--world-block-to:${block.to}`,
    `--world-block-text:${block.text}`,
    `--world-block-text-dim:${block.textDim}`,
    `--world-block-accent:${block.accent}`,
    `--world-block-accent-fg:${block.accentForeground}`,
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
        // The first rule tints the page behind the app (seen when overscrolling).
        `:root[data-theme="${theme.id}"]{--background:${theme.ink}}\n` +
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
