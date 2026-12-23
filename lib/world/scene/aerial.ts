import * as THREE from "three";
import { METRES_PER_UNIT } from "@/lib/world/scene/city-data";

/*
 * Real aerial photographs, laid over roofs, streets, parks and the far shores.
 * Made by scripts/build-aerial.mjs; the rectangles below are its NEAR and FAR
 * in world units, so keep the two in step.
 */

const rectangle = (x: number, north: number, width: number, height: number) =>
  new THREE.Vector4(x, -north, width, height).divideScalar(METRES_PER_UNIT);

export interface AerialUniforms {
  uAerialNear: { value: THREE.Texture };
  uAerialFar: { value: THREE.Texture };
  /** 0 until the photographs have loaded. */
  uAerial: { value: number };
  uAerialNearArea: { value: THREE.Vector4 };
  uAerialFarArea: { value: THREE.Vector4 };
}

export function createAerialUniforms(): AerialUniforms {
  const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  blank.needsUpdate = true;
  return {
    uAerialNear: { value: blank },
    uAerialFar: { value: blank },
    uAerial: { value: 0 },
    uAerialNearArea: { value: rectangle(-1420, 4300, 5080, 15000) },
    uAerialFarArea: { value: rectangle(-14000, 15000, 28000, 30000) },
  };
}

/** `aerialAt(xz, bias)`: the photograph's colour there. */
export const AERIAL_GLSL = /* glsl */ `
  uniform sampler2D uAerialNear;
  uniform sampler2D uAerialFar;
  uniform float uAerial;
  uniform vec4 uAerialNearArea;
  uniform vec4 uAerialFarArea;
  vec3 aerialAt(vec2 xz, float bias) {
    vec2 nearUv = (xz - uAerialNearArea.xy) / uAerialNearArea.zw;
    vec2 farUv = (xz - uAerialFarArea.xy) / uAerialFarArea.zw;
    vec2 inner = smoothstep(vec2(0.0), vec2(0.02, 0.01), nearUv) * smoothstep(vec2(0.0), vec2(0.02, 0.01), 1.0 - nearUv);
    vec3 far = texture2D(uAerialFar, farUv, bias).rgb;
    vec3 near = texture2D(uAerialNear, nearUv, bias).rgb;
    return mix(far, near, inner.x * inner.y);
  }
`;

async function load(url: string, anisotropy: number) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Aerial photograph: HTTP ${response.status}`);
  // Decoded off the main thread.
  const bitmap = await createImageBitmap(await response.blob());
  const texture = new THREE.Texture(bitmap);
  texture.flipY = false; // the first row is north, which is -z
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

export async function loadAerial(small: boolean, anisotropy: number) {
  const suffix = small ? "-small" : "";
  const [near, far] = await Promise.all(
    ["near", "far"].map((name) => load(`/world/aerial-${name}${suffix}.avif`, anisotropy))
  );
  return { near, far };
}
