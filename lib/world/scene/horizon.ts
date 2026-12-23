/** Glow around the sun, 0–1; `toSun` is the cosine to the sun, `height` the sine above the horizon. */
export const HORIZON_GLOW = /* glsl */ `
  float horizonGlow(float toSun, float height) {
    float mie = pow(toSun, 6.0) * 0.32 + pow(toSun, 48.0) * 0.45;
    float band = pow(toSun, 1.5) * exp(-height * 12.0) * 0.55;
    return clamp(mie + band, 0.0, 1.0);
  }
`;
