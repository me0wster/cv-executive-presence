import * as THREE from "three";
import type { SceneColors } from "@/lib/theme/themes";
import { HORIZON_GLOW } from "@/lib/world/scene/horizon";

/**
 * Direction towards the sun: low in the west-northwest, setting over the
 * Hudson. The key light shines from here (so shadows fall to the east) and
 * the sky glows around it.
 */
export const SUN_DIRECTION = new THREE.Vector3(-0.8, 0.17, -0.55).normalize();

const skyVertexShader = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    // Rotation only: the dome stays centred on the camera. z = 0 keeps it
    // inside the clip range; it is drawn first and without depth.
    vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    gl_Position = vec4(clip.xy, 0.0, clip.w);
  }
`;

const skyFragmentShader = /* glsl */ `
  uniform vec3 uHorizon;
  uniform vec3 uZenith;
  uniform vec3 uSun;
  uniform vec3 uSunDirection;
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
    // Haze at the horizon (the fog colour, so distant buildings melt into
    // it), clearing quickly to the zenith.
    vec3 color = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.42, height), 0.75));
    float toSun = max(dot(direction, uSunDirection), 0.0);
    // Forward scattering around the sun, and a warm band along the horizon
    // on the sun's side of the sky.
    color = mix(color, uSun, horizonGlow(toSun, height));
    // High, thin clouds, stretched along the wind and thinning towards the
    // horizon; lit warm on the sun's side.
    vec2 cloudUv = direction.xz / (height + 0.12) * vec2(1.1, 2.6);
    float clouds = smoothstep(0.5, 0.82, fbm(cloudUv * 1.4 + vec2(3.0, 1.0)));
    clouds *= smoothstep(0.02, 0.22, height) * 0.55;
    vec3 cloudColor = mix(mix(uHorizon, vec3(1.0), 0.55), uSun, pow(toSun, 3.0) * 0.7);
    color = mix(color, cloudColor, clouds);
    // The sun itself: a small bright disc with a soft edge.
    color += uSun * smoothstep(0.9993, 0.9998, toSun) * 1.6;
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function createSkyMaterial(colors: SceneColors) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uHorizon: { value: new THREE.Color(colors.background) },
      uZenith: { value: new THREE.Color(colors.zenith) },
      uSun: { value: new THREE.Color(colors.sun) },
      uSunDirection: { value: SUN_DIRECTION },
    },
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    vertexShader: skyVertexShader,
    fragmentShader: skyFragmentShader,
  });
}

function setSkyColors(material: THREE.ShaderMaterial, colors: SceneColors) {
  material.uniforms.uHorizon.value.set(colors.background);
  material.uniforms.uZenith.value.set(colors.zenith);
  material.uniforms.uSun.value.set(colors.sun);
}

/**
 * The sky dome, plus an environment map baked from the same sky so glass,
 * water and every other surface reflect and are lit by it.
 */
export function createSky(colors: SceneColors, renderer?: THREE.WebGLRenderer) {
  const geometry = new THREE.SphereGeometry(1, 48, 24);
  const material = createSkyMaterial(colors);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "sky";
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;

  // A second copy of the sky, alone in its own scene, for baking.
  const bakeMaterial = createSkyMaterial(colors);
  const bakeScene = new THREE.Scene();
  bakeScene.add(new THREE.Mesh(geometry, bakeMaterial));
  const pmrem = renderer ? new THREE.PMREMGenerator(renderer) : null;
  let environment: THREE.WebGLRenderTarget | null = null;

  function bake() {
    if (!pmrem) return null;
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
      if (!renderer) return;
      // The bake draws into a render target, which needs a different variant of
      // the shader from drawing to the screen, so compile with one bound.
      const target = new THREE.WebGLRenderTarget(1, 1);
      renderer.setRenderTarget(target);
      const compiled = renderer.compileAsync(bakeScene, new THREE.PerspectiveCamera());
      renderer.setRenderTarget(null);
      await compiled;
      target.dispose();
    },
    /** Re-bakes and returns the environment map (null without a renderer). */
    bake,
    setColors(next: SceneColors) {
      setSkyColors(material, next);
      setSkyColors(bakeMaterial, next);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      bakeMaterial.dispose();
      environment?.dispose();
      pmrem?.dispose();
    },
  };
}
