import * as THREE from "three";
import type { SceneColors } from "@/lib/theme/themes";
import { buildCity, type City } from "@/lib/world/scene/city";
import { loadCityData } from "@/lib/world/scene/city-data";
import { applyWorldEffects, createWorldUniforms, RISEN } from "@/lib/world/scene/effects";
import { createSky, SUN_DIRECTION } from "@/lib/world/scene/sky";
import type { ScrollWorldScene } from "@/lib/world/scene/types";
import { createWaterMaterial } from "@/lib/world/scene/water";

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
const ROUTE = { south: 240, north: -60, x: 7 };
/** How far the load animation's wave travels before everything stands. */
const RISE_REACH = 420;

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
  const isMobile = Boolean(options.isMobile);
  let colors = options.colors;
  const uniforms = createWorldUniforms(colors.background, colors.sun);
  const root = new THREE.Group();
  root.name = "executive-presence";

  const shadows = (options.shadowMapSize ?? 0) > 0;

  // The floor is the harbour and rivers around the island: smooth water that
  // reflects the sky, broken up by ripples.
  const waterMaterial = createWaterMaterial(options.colors.water, uniforms);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), waterMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = (ROUTE.south + ROUTE.north) / 2;
  floor.receiveShadow = shadows;
  root.add(floor);

  // The city arrives in prepare(): its data downloads while the sky compiles.
  let city: City | null = null;
  let disposed = false;
  const cityData = loadCityData();
  cityData.catch(() => {}); // handled in prepare()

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
  const background = new THREE.Color(options.colors.background);
  scene.background = background;

  // Dust in the air along the whole route.
  const dust = (color: string, size: number) =>
    applyWorldEffects(new THREE.PointsMaterial({ color, size, transparent: true, opacity: 0, depthWrite: false }), {
      uniforms,
      key: "dust",
    });
  const particles = new THREE.Points(
    scatter(Math.max(90, Math.round(520 * particleScale)), (p, i) => {
      p[i] = ROUTE.x + (Math.random() - 0.5) * 30;
      p[i + 1] = 1 + Math.random() * 16;
      p[i + 2] = ROUTE.north + Math.random() * routeLength;
    }),
    dust(options.colors.particles, 0.06)
  );
  const wisps = new THREE.Points(
    scatter(Math.max(24, Math.round(90 * particleScale)), (p, i) => {
      p[i] = ROUTE.x + (Math.random() - 0.5) * 18;
      p[i + 1] = 4 + Math.random() * 9;
      p[i + 2] = ROUTE.north + Math.random() * routeLength;
    }),
    dust(options.colors.wisps, 0.1)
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
    particles,
    wisps,
    setColors(next) {
      colors = next;
      uniforms.uHazeColor.value.set(colors.background);
      uniforms.uHazeSun.value.set(colors.sun);
      waterMaterial.color.set(colors.water);
      sky.setColors(colors);
      // Before prepare() has run there is nothing to re-bake yet.
      if (scene.environment) scene.environment = sky.bake();
      keyLight.color.set(colors.keyLight);
      fillLight.color.set(colors.skyLight);
      fillLight.groundColor.set(colors.groundLight);
      background.set(colors.background);
      particles.material.color.set(colors.particles);
      wisps.material.color.set(colors.wisps);
      city?.setColors(colors);
    },
    setHaze(density) {
      uniforms.uHazeDensity.value = density;
    },
    setWindowGlow(level) {
      city?.setWindowGlow(level);
    },
    setRise(progress, camera) {
      // Slow where the buildings are close and large, then sweeping away.
      uniforms.uRise.value = progress >= 1 ? RISEN : RISE_REACH * progress ** 2.6;
      if (progress <= 0) uniforms.uRiseOrigin.value.set(camera.position.x, camera.position.z);
    },
    async prepare(camera) {
      const { renderer } = options;
      await sky.precompile();
      try {
        const data = await cityData;
        if (disposed) return;
        city = await buildCity({ data, colors, uniforms, isMobile, shadows });
        if (disposed) {
          city.dispose();
          return;
        }
        city.setColors(colors); // in case the theme changed meanwhile
        root.add(city.group);
      } catch (error) {
        // Without the city there is still the harbour and the sky.
        console.warn("The city could not be loaded", error);
      }
      if (!renderer || disposed) return;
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
      disposed = true;
      city?.dispose();
      sky.dispose();
      scene.environment = null;
      scene.remove(keyLight.target);
      disposables.forEach((item) => item.dispose());
      scene.remove(root, keyLight, fillLight);
    },
  };
}
