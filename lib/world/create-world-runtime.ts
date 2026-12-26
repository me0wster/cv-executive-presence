import * as THREE from "three";
import type { SceneColors } from "@/lib/theme/themes";
import { createCameraRig } from "@/lib/world/camera-rig";
import { damp } from "@/lib/world/math";
import { interpolateWorldState } from "@/lib/world/world-state";
import { worldConfig } from "@/lib/world/world-config";
import type { ScrollProgressState, WorldRuntimeHandles } from "@/lib/world/types";

export interface CreateWorldRuntimeOptions {
  canvas: HTMLCanvasElement;
  colors: SceneColors;
}

const SMOOTH_EPS = 0.0008;
const POINTER_EPS = 0.002;
const ACTIVITY_MS = 140;
/** How long the city takes to build itself once loaded. */
const RISE_MS = 4000;

export function createWorldRuntime(
  options: CreateWorldRuntimeOptions
): WorldRuntimeHandles {
  const { chapters, quality: qualityConfig, buildWorld } = worldConfig;

  let running = true;
  let clock = 0;
  let lastTime = 0;
  let pointerX = 0;
  let pointerY = 0;
  let targetPointerX = 0;
  let targetPointerY = 0;
  let activityUntil = 0;
  let colors = options.colors;
  /** The scroll position the camera was last drawn at. */
  let drawnSmooth = 0;
  let progress: ScrollProgressState = {
    smooth: 0,
    smoothIndex: 0,
    smoothNext: 0,
  };

  const isMobile = () => window.innerWidth < 768;
  const quality = isMobile() ? qualityConfig.mobile : qualityConfig.desktop;
  const shadowsEnabled = quality.shadows > 0;

  const renderer = new THREE.WebGLRenderer({
    canvas: options.canvas,
    antialias: quality.dpr >= 1.25,
    alpha: false,
    // Keeps parks off the water (see city.ts).
    stencil: true,
    powerPreference: "default",
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = shadowsEnabled;
  if (shadowsEnabled) {
    renderer.shadowMap.type = THREE.PCFShadowMap;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(chapters[0].camera.fov, 1, 0.35, 620);
  const world = buildWorld(scene, {
    particleScale: quality.particles,
    colors: options.colors,
    isMobile: isMobile(),
    renderer,
    shadowMapSize: quality.shadows,
  });
  const cameraRig = createCameraRig({
    camera,
    waypoints: chapters.map((chapter) => chapter.camera),
    isMobile,
  });

  let perfScale = 1;
  let perfAcc = 0;
  let perfCount = 0;
  let perfRaised = false;
  /** Times a raise had to be taken back. */
  let perfSwings = 0;
  let drawnFrames = 0;
  /** The display's own frame interval, as far as it has been seen. */
  let shortestFrame = Infinity;
  let frame = 0;
  let hidden = false;
  // Nothing renders until every shader is compiled (see prepare()).
  let ready = false;
  /** When the city started to rise; 0 once it stands. */
  let riseStart = 0;

  function wake() {
    activityUntil = performance.now() + ACTIVITY_MS;
    scheduleFrame();
  }

  function scheduleFrame() {
    if (!running || hidden || frame || !ready) return;
    lastTime = 0;
    frame = requestAnimationFrame(tick);
  }

  function onVisibilityChange() {
    hidden = document.hidden;
    if (hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
      lastTime = 0;
      return;
    }
    wake();
  }

  document.addEventListener("visibilitychange", onVisibilityChange);

  function applySize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, quality.dpr) * perfScale;
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  // Resizing clears the canvas, so an idle scene has to be drawn again.
  function resize() {
    applySize();
    wake();
  }

  function applyWorldState(
    state = interpolateWorldState(chapters, progress.smooth)
  ) {
    world.setHaze(state.fog);
    world.setWindowGlow(state.windows);
    // A strong low sun against a cool, softer sky fill: golden-hour contrast.
    world.keyLight.intensity = 1.8 * state.key;
    world.fillLight.intensity = 0.28 + state.practicals * 0.2;
    const particleMaterial = world.particles.material as THREE.PointsMaterial;
    // Kept faint: a hint of dust in the low sun, not snow.
    particleMaterial.opacity = 0.05 + state.particles * 0.12;
    const wispMaterial = world.wisps.material as THREE.PointsMaterial;
    wispMaterial.opacity = 0.03 + state.particles * 0.08;
  }

  function updateWisps(dt: number) {
    const positions = world.wisps.geometry.getAttribute(
      "position"
    ) as THREE.BufferAttribute;
    for (let i = 0; i < positions.count; i += 1) {
      positions.setX(
        i,
        positions.getX(i) +
          Math.sin(clock * 0.6 + i) * dt * 0.08 +
          targetPointerX * dt * 0.04
      );
      positions.setY(
        i,
        positions.getY(i) + Math.cos(clock * 0.4 + i * 0.7) * dt * 0.03
      );
    }
    positions.needsUpdate = true;
  }

  function renderFrame(dt: number) {
    clock += dt;
    drawnSmooth = progress.smooth;
    drawnFrames += 1;
    cameraRig.apply(progress.smooth, {
      x: targetPointerX,
      y: targetPointerY,
    });
    applyWorldState();
    if (riseStart) {
      const elapsed = (performance.now() - riseStart) / RISE_MS;
      world.setRise(elapsed, camera);
      if (elapsed >= 1) riseStart = 0;
    }
    updateWisps(dt);
    world.beforeRender(camera);
    renderer.render(scene, camera);
  }

  function tick(now: number) {
    if (!running || hidden) {
      frame = 0;
      return;
    }

    const raw = lastTime ? (now - lastTime) / 1000 : 0;
    const dt = Math.min(raw || 1 / 60, 0.05);
    lastTime = now;

    targetPointerX = damp(targetPointerX, pointerX, 4.5, dt);
    targetPointerY = damp(targetPointerY, pointerY, 4.5, dt);

    const pointerAnimating =
      Math.abs(targetPointerX - pointerX) > POINTER_EPS ||
      Math.abs(targetPointerY - pointerY) > POINTER_EPS;
    const active =
      performance.now() < activityUntil || pointerAnimating || riseStart !== 0;

    if (active) {
      // Before drawing: a change of resolution clears the canvas.
      adaptQuality(raw);
      renderFrame(dt);
      frame = requestAnimationFrame(tick);
    } else {
      frame = 0;
    }
  }

  /** Trades resolution for frame rate, once the page has settled. */
  function adaptQuality(raw: number) {
    // The first frame after a pause has no interval to measure.
    if (!raw) return;
    shortestFrame = Math.min(shortestFrame, raw);
    if (drawnFrames <= 120) return;
    perfAcc += raw;
    perfCount += 1;
    if (perfCount < 40 && perfAcc <= 0.9) return;

    const avg = perfAcc / perfCount;
    perfAcc = 0;
    perfCount = 0;
    if (avg > 0.023 && perfScale > 0.5) {
      perfScale = Math.max(0.5, perfScale * (avg > 0.05 ? 0.64 : 0.85));
      if (perfRaised) perfSwings += 1;
      perfRaised = false;
      applySize();
    } else if (
      // Headroom means keeping up with this display, which may be 60 Hz. Stop
      // raising after a few swings, or the resolution would never settle.
      avg < Math.max(0.0138, shortestFrame * 1.15) &&
      perfScale < 1 &&
      perfSwings < 3
    ) {
      perfRaised = true;
      perfScale = Math.min(1, perfScale + 0.08);
      applySize();
    }
  }

  // three restores its own state after a lost context; the sky that was baked
  // into the environment map has to be made again.
  function onContextRestored() {
    world.setColors(colors);
    wake();
  }

  options.canvas.addEventListener("webglcontextrestored", onContextRestored);

  applySize();
  world
    .prepare(camera)
    .catch(() => {
      // A failed precompile only means the first frame compiles instead.
    })
    .then(() => {
      if (!running) return;
      ready = true;
      cameraRig.apply(progress.smooth);
      world.setRise(0, camera);
      riseStart = performance.now();
      wake();
      // The canvas fades in (globals.css) once there is a frame to show.
      requestAnimationFrame(() => {
        if (running) options.canvas.dataset.ready = "true";
      });
    });

  return {
    resize,
    update(nextProgress: ScrollProgressState) {
      const smoothChanged =
        // Against what is on screen, not the last value received: slow scrolling
        // moves in steps smaller than the threshold.
        Math.abs(nextProgress.smooth - drawnSmooth) > SMOOTH_EPS;
      const indexChanged =
        nextProgress.smoothIndex !== progress.smoothIndex ||
        nextProgress.smoothNext !== progress.smoothNext;
      progress = nextProgress;
      if (smoothChanged || indexChanged) wake();
    },
    setColors(next: SceneColors) {
      colors = next;
      world.setColors(colors);
      wake();
    },
    setPointer(x: number, y: number) {
      if (
        Math.abs(x - pointerX) > POINTER_EPS ||
        Math.abs(y - pointerY) > POINTER_EPS
      ) {
        pointerX = x;
        pointerY = y;
        wake();
      }
    },
    dispose() {
      running = false;
      cancelAnimationFrame(frame);
      frame = 0;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      options.canvas.removeEventListener("webglcontextrestored", onContextRestored);
      world.dispose();
      cameraRig.dispose();
      renderer.dispose();
      scene.clear();
    },
  };
}
