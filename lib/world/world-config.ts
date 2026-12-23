import { buildExecutivePresenceWorld } from "@/lib/world/scene/build-executive-presence-world";
import { worldChapters } from "@/lib/world/chapters";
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

export const worldConfig = {
  chapters: worldChapters,
  quality: worldQuality,
  buildWorld: buildExecutivePresenceWorld,
} as const;

export function getChapterIndex(id: string): number {
  return worldChapters.findIndex((chapter) => chapter.id === id);
}
