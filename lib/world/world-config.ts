import type { QualityProfile } from "@/lib/world/types";

export const worldQuality = {
  mobile: {
    dpr: 1,
    shadows: 0,
    particles: 0.25,
  } satisfies QualityProfile,
  desktop: {
    dpr: 1.125,
    shadows: 2048,
    particles: 0.4,
  } satisfies QualityProfile,
};
