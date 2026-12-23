import type { QualityProfile } from "@/lib/world/types";

export const worldQuality = {
  mobile: {
    dpr: 1.5,
    shadows: 3072,
  } satisfies QualityProfile,
  desktop: {
    dpr: 1.5,
    shadows: 6144,
  } satisfies QualityProfile,
};
