import * as THREE from "three";
import type { SceneColors } from "@/lib/theme/themes";

export interface ScrollWorldScene {
  keyLight: THREE.DirectionalLight;
  fillLight: THREE.HemisphereLight;
  particles: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  wisps: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  setColors: (colors: SceneColors) => void;
  /** How quickly distance fades into the haze. */
  setHaze: (density: number) => void;
  /**
   * The load animation: at 0 the city lies flat (and the wave's origin is set
   * to the camera), at 1 it stands.
   */
  setRise: (progress: number, camera: THREE.Camera) => void;
  /** Lit windows: 0 = dark, 1 = dusk. */
  setWindowGlow: (level: number) => void;
  /**
   * Loads the city, bakes the environment and compiles the scene's shaders
   * without blocking the main thread. Wait for it before the first render.
   * (Shadow depth shaders still compile on the first frame.)
   */
  prepare: (camera: THREE.Camera) => Promise<void>;
  /** Called every frame before rendering (moves the sun's shadow camera with the view). */
  beforeRender: (camera: THREE.Camera) => void;
  dispose: () => void;
}
