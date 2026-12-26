import { lerp } from "@/lib/world/math";
import type { WorldChapter, WorldChapterState } from "@/lib/world/types";

export function interpolateWorldState(
  chapters: WorldChapter[],
  progress: number
): WorldChapterState {
  const last = chapters.length - 1;
  const index = Math.min(Math.floor(progress), last - 1);
  const local = progress - index;
  const current = chapters[index].world;
  const next = chapters[index + 1].world;

  return {
    fog: lerp(current.fog, next.fog, local),
    key: lerp(current.key, next.key, local),
    practicals: lerp(current.practicals, next.practicals, local),
    particles: lerp(current.particles, next.particles, local),
    windows: lerp(current.windows, next.windows, local),
  };
}
