import * as THREE from "three";
import type { SceneColors } from "@/lib/theme/themes";
import { buildCity } from "@/lib/world/scene/city";
import type { ScrollWorldScene } from "@/lib/world/scene/types";

export interface BuildExecutivePresenceWorldOptions {
  particleScale?: number;
  colors: SceneColors;
  isMobile?: boolean;
}

/** Route covered by the camera, south (+z) to north (-z). */
const ROUTE = { south: 40, north: -170 };

/** Water sits a step darker than the land. */
function waterColor(colors: SceneColors) {
  return new THREE.Color(colors.floor).lerp(new THREE.Color(colors.particles), 0.5);
}

function scatter(count: number, fill: (positions: Float32Array, i: number) => void) {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) fill(positions, i * 3);
  return new THREE.BufferGeometry().setAttribute(
    "position",
    new THREE.BufferAttribute(positions, 3)
  );
}

export function buildExecutivePresenceWorld(
  scene: THREE.Scene,
  options: BuildExecutivePresenceWorldOptions
): ScrollWorldScene {
  const particleScale = options.particleScale ?? 0.4;
  const routeLength = ROUTE.south - ROUTE.north;
  const root = new THREE.Group();
  root.name = "executive-presence";

  // The floor is the harbour and rivers around the island.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardMaterial({
      color: waterColor(options.colors),
      roughness: 0.7,
      metalness: 0.04,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = (ROUTE.south + ROUTE.north) / 2;
  root.add(floor);

  const city = buildCity({
    colors: options.colors,
    isMobile: Boolean(options.isMobile),
  });
  root.add(city.group);

  const keyLight = new THREE.DirectionalLight(options.colors.keyLight, 1.15);
  keyLight.position.set(-6, 14, 8);
  const fillLight = new THREE.HemisphereLight(
    options.colors.skyLight,
    options.colors.groundLight,
    0.65
  );
  const fog = new THREE.FogExp2(options.colors.background, 0.013);
  const background = new THREE.Color(options.colors.background);
  scene.fog = fog;
  scene.background = background;

  // Dust in the air along the whole route.
  const particles = new THREE.Points(
    scatter(Math.max(60, Math.round(360 * particleScale)), (p, i) => {
      p[i] = (Math.random() - 0.5) * 30;
      p[i + 1] = 1 + Math.random() * 16;
      p[i + 2] = ROUTE.north + Math.random() * routeLength;
    }),
    new THREE.PointsMaterial({
      color: options.colors.particles,
      size: 0.06,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    })
  );
  const wisps = new THREE.Points(
    scatter(Math.max(24, Math.round(90 * particleScale)), (p, i) => {
      p[i] = (Math.random() - 0.5) * 18;
      p[i + 1] = 1.5 + Math.random() * 6;
      p[i + 2] = ROUTE.north + Math.random() * routeLength;
    }),
    new THREE.PointsMaterial({
      color: options.colors.wisps,
      size: 0.1,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    })
  );
  root.add(particles, wisps);

  scene.add(root, keyLight, fillLight);

  const disposables: Array<THREE.BufferGeometry | THREE.Material> = [
    floor.geometry,
    floor.material,
    particles.geometry,
    particles.material,
    wisps.geometry,
    wisps.material,
  ];

  return {
    root,
    keyLight,
    fillLight,
    practicalLights: [],
    fog,
    particles,
    wisps,
    setColors(colors) {
      (floor.material as THREE.MeshStandardMaterial).color.copy(waterColor(colors));
      keyLight.color.set(colors.keyLight);
      fillLight.color.set(colors.skyLight);
      fillLight.groundColor.set(colors.groundLight);
      fog.color.set(colors.background);
      background.set(colors.background);
      (particles.material as THREE.PointsMaterial).color.set(colors.particles);
      (wisps.material as THREE.PointsMaterial).color.set(colors.wisps);
      city.setColors(colors);
    },
    dispose() {
      city.dispose();
      disposables.forEach((item) => item.dispose());
      scene.remove(root, keyLight, fillLight);
    },
  };
}
