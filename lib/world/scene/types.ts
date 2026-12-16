import * as THREE from "three";
import type { SceneColors } from "@/lib/theme/themes";

export interface ScrollWorldScene {
  root: THREE.Group;
  keyLight: THREE.DirectionalLight;
  fillLight: THREE.HemisphereLight;
  practicalLights: THREE.PointLight[];
  fog: THREE.FogExp2;
  particles: THREE.Points;
  wisps: THREE.Points;
  setColors: (colors: SceneColors) => void;
  /** Lit windows: 0 = dark, 1 = dusk. */
  setWindowGlow: (level: number) => void;
  /**
   * Bakes the environment and compiles every shader without blocking the
   * main thread. Resolve before the first render.
   */
  prepare: (camera: THREE.Camera) => Promise<void>;
  /** Called every frame before rendering (moves the sun's shadow camera with the view). */
  beforeRender: (camera: THREE.Camera) => void;
  dispose: () => void;
}
