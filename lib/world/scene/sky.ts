import * as THREE from "three";
import type { SceneColors } from "@/lib/theme/themes";
import { HORIZON_GLOW } from "@/lib/world/scene/horizon";

/**
 * Direction towards the sun: an autumn afternoon, over the Hudson to the
 * south-west. The key light shines from here (so the walls that face the camera
 * on the way north are lit) and the sky glows around it.
 */
export const SUN_DIRECTION = new THREE.Vector3(-0.74, 0.56, 0.46).normalize();

const skyVertexShader = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    // Rotation only: the dome stays centred on the camera, just inside the far
    // plane. It is drawn after the city, so clouds behind towers cost nothing.
    vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    gl_Position = vec4(clip.xy, clip.w * 0.999999, clip.w);
  }
`;

const skyFragmentShader = /* glsl */ `
  uniform vec3 uHorizon;
  uniform vec3 uZenith;
  uniform vec3 uSun;
  uniform vec3 uSunDirection;
  /** Only in the reflected sky: the city below the horizon. */
  uniform vec3 uGround;
  uniform float uHasGround;
  varying vec3 vDirection;
  ${HORIZON_GLOW}

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 5; i++) {
      value += amplitude * noise(p);
      p = p * 2.03 + vec2(17.0, 9.0);
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    vec3 direction = normalize(vDirection);
    float height = max(direction.y, 0.0);
    // Haze at the horizon (the haze colour, so distant buildings melt into
    // it), clearing quickly to the zenith.
    vec3 color = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.5, height), 0.7));
    float toSun = max(dot(direction, uSunDirection), 0.0);
    // Forward scattering around the sun, and a warm band along the horizon
    // on the sun's side of the sky.
    color = mix(color, uSun, horizonGlow(toSun, height));
    // Fair-weather clouds: heaps, flat-bottomed towards the horizon, white
    // where they face the sun and grey-blue where they are deep.
    vec2 cloudUv = direction.xz / (height + 0.16) * 1.15 + vec2(3.0, 1.0);
    vec2 cloudWarp = vec2(fbm(cloudUv * 1.7), fbm(cloudUv * 1.7 + 31.0)) - 0.5;
    float cloudDepth = fbm(cloudUv + cloudWarp * 0.55);
    float cloudSunward = fbm(cloudUv + cloudWarp * 0.55 + normalize(uSunDirection.xz) * 0.09);
    float clouds = smoothstep(0.5, 0.68, cloudDepth) * smoothstep(0.015, 0.16, height);
    float cloudLight = clamp(0.62 + (cloudDepth - cloudSunward) * 3.4 - (cloudDepth - 0.5) * 0.7, 0.0, 1.0);
    vec3 cloudColor = mix(mix(uZenith, uHorizon, 0.6) * 0.82, mix(vec3(1.0), uSun, 0.25) * 1.12, cloudLight);
    // Far clouds sink into the haze.
    cloudColor = mix(uHorizon, cloudColor, smoothstep(0.0, 0.2, height));
    color = mix(color, cloudColor, clouds * 0.9);
    // The sun itself: a small bright disc with a soft edge.
    color += uSun * smoothstep(0.9993, 0.9998, toSun) * 1.6;
    color = mix(color, uGround, uHasGround * smoothstep(0.02, -0.06, direction.y));
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function createSkyMaterial(colors: SceneColors, hasGround = false) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uHorizon: { value: new THREE.Color(colors.background) },
      uZenith: { value: new THREE.Color(colors.zenith) },
      uSun: { value: new THREE.Color(colors.sun) },
      uSunDirection: { value: SUN_DIRECTION },
      uGround: { value: new THREE.Color("#6B6862") },
      uHasGround: { value: hasGround ? 1 : 0 },
    },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: skyVertexShader,
    fragmentShader: skyFragmentShader,
  });
}

/**
 * The sky dome, plus an environment map baked from the same sky so glass,
 * water and every other surface reflect and are lit by it.
 */
export function createSky(colors: SceneColors, renderer: THREE.WebGLRenderer) {
  const geometry = new THREE.SphereGeometry(1, 48, 24);
  const material = createSkyMaterial(colors);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;

  // A second copy of the sky, alone in its own scene, for baking.
  const bakeMaterial = createSkyMaterial(colors, true);
  const bakeScene = new THREE.Scene();
  bakeScene.add(new THREE.Mesh(geometry, bakeMaterial));
  const pmrem = new THREE.PMREMGenerator(renderer);
  let environment: THREE.WebGLRenderTarget | null = null;

  function bake() {
    environment?.dispose();
    environment = pmrem.fromScene(bakeScene, 0.02);
    return environment.texture;
  }

  return {
    mesh,
    /**
     * Compiles the bake shader off the main thread, so the first bake does
     * not stall the page.
     */
    async precompile() {
      // The bake draws into a render target, which needs a different variant of
      // the shader from drawing to the screen, so compile with one bound.
      const target = new THREE.WebGLRenderTarget(1, 1);
      renderer.setRenderTarget(target);
      const compiled = renderer.compileAsync(bakeScene, new THREE.PerspectiveCamera());
      renderer.setRenderTarget(null);
      await compiled;
      target.dispose();
    },
    /** Re-bakes and returns the environment map. */
    bake,
    setColors(next: SceneColors) {
      for (const { uniforms } of [material, bakeMaterial]) {
        uniforms.uHorizon.value.set(next.background);
        uniforms.uZenith.value.set(next.zenith);
        uniforms.uSun.value.set(next.sun);
      }
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      bakeMaterial.dispose();
      environment?.dispose();
      pmrem.dispose();
    },
  };
}
