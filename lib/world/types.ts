import type { SceneColors } from "@/lib/theme/themes";

export type Vec3 = [number, number, number];

export interface CameraWaypoint {
  position: Vec3;
  target: Vec3;
  fov: number;
  mobile?: {
    position: Vec3;
    target: Vec3;
    fov: number;
  };
}

export interface WorldChapterState {
  fog: number;
  key: number;
  practicals: number;
  particles: number;
  /** How lit the city's windows are, 0–1; rises towards dusk as you scroll. */
  windows: number;
}

export interface WorldChapterCopy {
  eyebrow: string;
  title: string;
  body: string;
}

export interface WorldChapter {
  id: string;
  label: string;
  scrollWeight: number;
  copy: WorldChapterCopy;
  camera: CameraWaypoint;
  world: WorldChapterState;
}

export interface ScrollProgressState {
  smooth: number;
  smoothIndex: number;
  smoothNext: number;
}

export interface QualityProfile {
  dpr: number;
  shadows: number;
  particles: number;
}

export interface WorldRuntimeHandles {
  dispose: () => void;
  resize: () => void;
  update: (progress: ScrollProgressState) => void;
  setPointer: (x: number, y: number) => void;
  setColors: (colors: SceneColors) => void;
}
