import * as THREE from "three";
import type { SceneColors } from "@/lib/theme/themes";
import { loadAerial } from "@/lib/world/scene/aerial";
import { buildCity, nextTask, type City } from "@/lib/world/scene/city";
import { loadCityData } from "@/lib/world/scene/city-data";
import { applyWorldEffects, createWorldUniforms, RISEN } from "@/lib/world/scene/effects";
import { bakeSkyline } from "@/lib/world/scene/skylight";
import { createSky, SUN_DIRECTION } from "@/lib/world/scene/sky";
import type { ScrollWorldScene } from "@/lib/world/scene/types";
import { createWaterMaterial } from "@/lib/world/scene/water";

export interface BuildExecutivePresenceWorldOptions {
  colors: SceneColors;
  isMobile?: boolean;
  /** Needed to bake the sky into an environment map for reflections. */
  renderer?: THREE.WebGLRenderer;
  /** Width of the shadow map (it is half as high); 0 turns shadows off. */
  shadowMapSize?: number;
}

/**
 * What the shadow map covers: Manhattan up to the north end of Central Park.
 * The sun and the city stand still, so it is drawn once, when the city loads.
 */
const SHADOW_AREA = { x0: -32, x1: 80, z0: -92, z1: 236, height: 13 };
/** The city's photographs may arrive this long (ms) after its buildings and still be waited for. */
const AERIAL_PATIENCE = 2500;

/** Middle of the camera's route, south (+z) to north (-z). */
const ROUTE_MIDDLE = 90;
/** How far the load animation's wave travels before everything stands. */
const RISE_REACH = 420;

export function buildExecutivePresenceWorld(
  scene: THREE.Scene,
  options: BuildExecutivePresenceWorldOptions
): ScrollWorldScene {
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
  floor.position.z = ROUTE_MIDDLE;
  floor.receiveShadow = shadows;
  root.add(floor);

  // The city arrives in prepare(): its data downloads while the sky compiles.
  let city: City | null = null;
  let disposed = false;
  const cityData = loadCityData();
  cityData.catch(() => {}); // handled in prepare()
  const aerial = loadAerial(isMobile, Math.min(8, options.renderer?.capabilities.getMaxAnisotropy() ?? 1)).then(
    ({ near, far }) => {
      if (disposed) {
        near.dispose();
        far.dispose();
        return false;
      }
      uniforms.uAerialNear.value = near;
      uniforms.uAerialFar.value = far;
      uniforms.uAerial.value = 1;
      return true;
    }
  );
  aerial.catch((error) => {
    // Plain colours will do.
    console.warn("The aerial photographs could not be loaded", error);
  });

  // The sky, and the same sky as image-based lighting for every surface.
  const sky = createSky(options.colors, options.renderer);
  root.add(sky.mesh);
  // Baked in prepare(), not here: baking and compiling cold shaders would
  // otherwise freeze the page for seconds on a first visit.
  scene.environmentIntensity = 0.72;

  // The sun.
  const keyLight = new THREE.DirectionalLight(options.colors.keyLight, 1.15);
  keyLight.position.copy(SUN_DIRECTION).multiplyScalar(60);
  keyLight.castShadow = shadows;
  if (shadows) {
    const size = options.shadowMapSize ?? 4096;
    const { shadow } = keyLight;
    shadow.mapSize.set(size, size / 2);
    shadow.autoUpdate = false;
    shadow.bias = -0.0006;
    shadow.normalBias = 0.05;
    // Turned so the island runs along the map's long side, then fitted to it.
    const { x0, x1, z0, z1, height } = SHADOW_AREA;
    keyLight.target.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
    keyLight.position.copy(keyLight.target.position).addScaledVector(SUN_DIRECTION, 260);
    shadow.camera.up.crossVectors(SUN_DIRECTION, new THREE.Vector3(0, 0, 1)).normalize();
    shadow.camera.position.copy(keyLight.position);
    shadow.camera.lookAt(keyLight.target.position);
    shadow.camera.updateMatrixWorld();
    const seen = new THREE.Box3();
    for (const x of [x0, x1]) {
      for (const y of [0, height]) {
        for (const z of [z0, z1]) {
          seen.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(shadow.camera.matrixWorldInverse));
        }
      }
    }
    shadow.camera.left = seen.min.x;
    shadow.camera.right = seen.max.x;
    shadow.camera.bottom = seen.min.y;
    shadow.camera.top = seen.max.y;
    shadow.camera.near = -seen.max.z;
    shadow.camera.far = -seen.min.z;
    shadow.camera.updateProjectionMatrix();
  }
  scene.add(keyLight.target);
  const fillLight = new THREE.HemisphereLight(
    options.colors.skyLight,
    options.colors.groundLight,
    0.65
  );

  const background = new THREE.Color(options.colors.background);
  scene.background = background;

  scene.add(root, keyLight, fillLight);

  const disposables: Array<THREE.BufferGeometry | THREE.Material> = [
    floor.geometry,
    floor.material,
  ];

  return {
    root,
    keyLight,
    fillLight,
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
        uniforms.uSkyline.value = bakeSkyline(data);
        city.setColors(colors); // in case the theme changed meanwhile
        root.add(city.group);
      } catch (error) {
        // Without the city there is still the harbour and the sky.
        console.warn("The city could not be loaded", error);
      }
      // Better to start a moment later than to see the ground change.
      await Promise.race([aerial.catch(() => false), new Promise((resolve) => setTimeout(resolve, AERIAL_PATIENCE))]);
      if (!renderer || disposed) return;
      scene.environment = sky.bake();
      // The environment map changes every material's shader, so compile
      // after baking.
      await renderer.compileAsync(scene, camera);
      if (disposed) return;
      // Uploads the photographs, then draws the shadows, out of sight: one step
      // at a time, so the page can breathe.
      if (uniforms.uAerial.value) {
        for (const { value } of [uniforms.uAerialNear, uniforms.uAerialFar]) {
          renderer.initTexture(value);
          await nextTask();
        }
        if (disposed) return;
      }
      keyLight.shadow.needsUpdate = shadows;
      const unseen = new THREE.WebGLRenderTarget(1, 1);
      renderer.setRenderTarget(unseen);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      unseen.dispose();
    },
    dispose() {
      disposed = true;
      city?.dispose();
      sky.dispose();
      scene.environment = null;
      for (const { value } of [uniforms.uAerialNear, uniforms.uAerialFar, uniforms.uSkyline]) value.dispose();
      keyLight.dispose();
      scene.remove(keyLight.target);
      disposables.forEach((item) => item.dispose());
      scene.remove(root, keyLight, fillLight);
    },
  };
}
