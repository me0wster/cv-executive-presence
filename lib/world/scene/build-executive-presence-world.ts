import * as THREE from "three";
import type { SceneColors } from "@/lib/theme/themes";
import { buildCity } from "@/lib/world/scene/city";
import { createSky, SUN_DIRECTION } from "@/lib/world/scene/sky";
import type { ScrollWorldScene } from "@/lib/world/scene/types";
import { addWaterDetail } from "@/lib/world/scene/water";

export interface BuildExecutivePresenceWorldOptions {
  particleScale?: number;
  colors: SceneColors;
  isMobile?: boolean;
  /** Needed to bake the sky into an environment map for reflections. */
  renderer?: THREE.WebGLRenderer;
  /** Shadow map size; 0 turns shadows off. */
  shadowMapSize?: number;
}

/** Half-width of the area around the view that receives sun shadows. */
const SHADOW_EXTENT = 30;
/** How far ahead of the camera that area is centred. */
const SHADOW_LOOKAHEAD = 24;

/** Route covered by the camera, south (+z) to north (-z). */
const ROUTE = { south: 40, north: -170 };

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

  const shadows = (options.shadowMapSize ?? 0) > 0;

  // The floor is the harbour and rivers around the island: smooth water that
  // reflects the sky, broken up by ripples.
  const waterMaterial = new THREE.MeshStandardMaterial({
    color: options.colors.water,
    roughness: 0.1,
    metalness: 0,
  });
  addWaterDetail(waterMaterial);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), waterMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = (ROUTE.south + ROUTE.north) / 2;
  floor.receiveShadow = shadows;
  root.add(floor);

  const city = buildCity({
    colors: options.colors,
    isMobile: Boolean(options.isMobile),
    shadows,
  });
  root.add(city.group);

  // The sky, and the same sky as image-based lighting for every surface.
  const sky = createSky(options.colors, options.renderer);
  root.add(sky.mesh);
  // Baked in prepare(), not here: baking and compiling cold shaders would
  // otherwise freeze the page for seconds on a first visit.
  scene.environmentIntensity = 0.45;

  // The sun. Its shadow camera follows the view (see beforeRender), so a
  // single shadow map covers what is on screen.
  const keyLight = new THREE.DirectionalLight(options.colors.keyLight, 1.15);
  keyLight.position.copy(SUN_DIRECTION).multiplyScalar(60);
  keyLight.castShadow = shadows;
  if (shadows) {
    const size = options.shadowMapSize ?? 2048;
    keyLight.shadow.mapSize.set(size, size);
    const shadowCamera = keyLight.shadow.camera;
    shadowCamera.left = -SHADOW_EXTENT;
    shadowCamera.right = SHADOW_EXTENT;
    shadowCamera.top = SHADOW_EXTENT;
    shadowCamera.bottom = -SHADOW_EXTENT;
    shadowCamera.near = 1;
    shadowCamera.far = 160;
    shadowCamera.updateProjectionMatrix();
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.025;
  }
  scene.add(keyLight.target);
  const fillLight = new THREE.HemisphereLight(
    options.colors.skyLight,
    options.colors.groundLight,
    0.65
  );

  // Light-space axes, for snapping the shadow camera to whole texels so
  // shadow edges don't crawl as the camera glides.
  const lightRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIRECTION).normalize();
  const lightUp = new THREE.Vector3().crossVectors(SUN_DIRECTION, lightRight);
  const forward = new THREE.Vector3();
  const focus = new THREE.Vector3();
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
      waterMaterial.color.set(colors.water);
      sky.setColors(colors);
      // Before prepare() has run there is nothing to re-bake yet.
      if (scene.environment) scene.environment = sky.bake();
      keyLight.color.set(colors.keyLight);
      fillLight.color.set(colors.skyLight);
      fillLight.groundColor.set(colors.groundLight);
      fog.color.set(colors.background);
      background.set(colors.background);
      (particles.material as THREE.PointsMaterial).color.set(colors.particles);
      (wisps.material as THREE.PointsMaterial).color.set(colors.wisps);
      city.setColors(colors);
    },
    setWindowGlow: city.setWindowGlow,
    async prepare(camera) {
      const { renderer } = options;
      if (!renderer) return;
      await sky.precompile();
      scene.environment = sky.bake();
      // The environment map changes every material's shader, so compile
      // after baking.
      await renderer.compileAsync(scene, camera);
    },
    beforeRender(camera) {
      if (!shadows) return;
      camera.getWorldDirection(forward);
      forward.y = 0;
      forward.normalize();
      focus.copy(camera.position).addScaledVector(forward, SHADOW_LOOKAHEAD);
      focus.y = 0;
      const texel = (2 * SHADOW_EXTENT) / keyLight.shadow.mapSize.x;
      const along = focus.dot(SUN_DIRECTION);
      const a = Math.round(focus.dot(lightRight) / texel) * texel;
      const b = Math.round(focus.dot(lightUp) / texel) * texel;
      focus
        .copy(lightRight)
        .multiplyScalar(a)
        .addScaledVector(lightUp, b)
        .addScaledVector(SUN_DIRECTION, along);
      keyLight.target.position.copy(focus);
      keyLight.target.updateMatrixWorld();
      keyLight.position.copy(focus).addScaledVector(SUN_DIRECTION, 70);
      keyLight.updateMatrixWorld();
    },
    dispose() {
      city.dispose();
      sky.dispose();
      scene.environment = null;
      scene.remove(keyLight.target);
      disposables.forEach((item) => item.dispose());
      scene.remove(root, keyLight, fillLight);
    },
  };
}
