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
  dispose: () => void;
}
