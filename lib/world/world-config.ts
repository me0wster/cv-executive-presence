import { buildExecutivePresenceWorld } from "@/lib/world/scene/build-executive-presence-world";
import { worldChapters } from "@/lib/world/chapters";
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

export const worldConfig = {
  chapters: worldChapters,
  quality: worldQuality,
  buildWorld: buildExecutivePresenceWorld,
} as const;

export function getChapterIndex(id: string): number {
  return worldChapters.findIndex((chapter) => chapter.id === id);
}
