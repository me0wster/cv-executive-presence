import { clamp, lerp } from "@/lib/world/math";
import type { WorldChapter } from "@/lib/world/types";

export interface InterpolatedWorldState {
  fog: number;
  key: number;
  practicals: number;
  particles: number;
  windows: number;
}

export function interpolateWorldState(
  chapters: WorldChapter[],
  progress: number
): InterpolatedWorldState {
  const last = chapters.length - 1;
  const index = clamp(Math.floor(progress), 0, last - 1);
  const local = clamp(progress - index, 0, 1);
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
