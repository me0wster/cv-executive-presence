import * as THREE from "three";
import { WALL, type CityPrisms, type MaterialKind } from "@/lib/world/scene/city-data";
import { applyWorldEffects, type WorldUniforms } from "@/lib/world/scene/effects";

/*
 * Buildings with their real outline. Walls are instances of one quad (a wall
 * is two corners and two heights); roofs are the outlines, triangulated, with
 * courtyards cut out, and coloured by the aerial photographs.
 */

/** Roofs lie this far below the top of the walls, which makes the parapets. */
const PARAPET = 0.022;

export interface BuildingLook {
  /** sRGB, 0–255. */
  colour: [number, number, number];
  seed: number;
  glow: number;
  /** 1 curtain wall, 0 masonry, -1 plain. */
  glass: number;
}

export interface BuildingBlock {
  walls: THREE.InstancedBufferGeometry;
  roofs: THREE.BufferGeometry;
  /** Draws only the first few of the buildings. */
  show: (count: number) => void;
}

/** The quad every wall is an instance of. */
export function createWallQuad() {
  const quad = new THREE.BufferGeometry();
  quad.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
  // Replaced in the shader, but three looks for it.
  quad.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  return quad;
}

/** Turns some of the buildings into geometry. */
export function buildBlock(
  prisms: CityPrisms,
  items: number[],
  tops: Float32Array,
  ground: number,
  quad: THREE.BufferGeometry,
  look: (i: number) => BuildingLook
): BuildingBlock {
  const { firstRing, firstPoint, x, z, wall, bottom } = prisms;
  let wallCount = 0;
  let pointCount = 0;
  for (const i of items) {
    for (let p = firstPoint[firstRing[i]]; p < firstPoint[firstRing[i + 1]]; p += 1) {
      pointCount += 1;
      if (wall[p] !== WALL.hidden) wallCount += 1;
    }
  }
  const aWall = new Float32Array(wallCount * 4);
  const aSpan = new Float32Array(wallCount * 4);
  const aLook = new Uint8Array(wallCount * 4);
  const aFacade = new Uint8Array(wallCount * 4);
  const positions = new Float32Array(pointCount * 3);
  const centres = new Float32Array(pointCount * 2);
  const roofLooks = new Uint8Array(pointCount * 4);
  const triangles: number[] = [];
  /** Where each building's walls and roof end. */
  const wallEnds = [0];
  const roofEnds = [0];
  const bounds = new THREE.Box3();
  const corner = new THREE.Vector3();
  let w = 0;
  let v = 0;
  for (const i of items) {
    const { colour, seed, glow, glass } = look(i);
    const [y0, y1] = [ground + bottom[i], ground + tops[i]];
    const start = firstPoint[firstRing[i]];
    const end = firstPoint[firstRing[i] + 1];
    // The middle of the building: all of it rises at once.
    let [cx, cz] = [0, 0];
    for (let p = start; p < end; p += 1) {
      cx += x[p] / (end - start);
      cz += z[p] / (end - start);
    }
    const base = v;
    const rings: THREE.Vector2[][] = [];
    for (let r = firstRing[i]; r < firstRing[i + 1]; r += 1) {
      const ring: THREE.Vector2[] = [];
      for (let p = firstPoint[r]; p < firstPoint[r + 1]; p += 1) {
        const next = p + 1 < firstPoint[r + 1] ? p + 1 : firstPoint[r];
        if (wall[p] !== WALL.hidden) {
          aWall.set([x[p], z[p], x[next], z[next]], w * 4);
          aSpan.set([y0, y1, cx, cz], w * 4);
          aLook.set([...colour, seed * 255], w * 4);
          aFacade.set([glow * 255, (glass + 1) * 127.5, wall[p] === WALL.blank ? 255 : 0, 0], w * 4);
          w += 1;
        }
        positions.set([x[p], y1 - PARAPET, z[p]], v * 3);
        centres.set([cx, cz], v * 2);
        // Built since the photographs: 255 means a drawn roof.
        roofLooks.set([...colour, prisms.isNew[i] ? 255 : seed * 254], v * 4);
        ring.push(new THREE.Vector2(x[p], z[p]));
        bounds.expandByPoint(corner.set(x[p], y1, z[p]));
        bounds.expandByPoint(corner.set(x[p], y0, z[p]));
        v += 1;
      }
      rings.push(ring);
    }
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(rings[0], rings.slice(1))) triangles.push(base + a, base + b, base + c);
    wallEnds.push(w);
    roofEnds.push(triangles.length);
  }

  const walls = new THREE.InstancedBufferGeometry();
  walls.setIndex(quad.index);
  walls.setAttribute("position", quad.getAttribute("position"));
  walls.setAttribute("normal", quad.getAttribute("normal"));
  walls.setAttribute("aWall", new THREE.InstancedBufferAttribute(aWall, 4));
  walls.setAttribute("aSpan", new THREE.InstancedBufferAttribute(aSpan, 4));
  walls.setAttribute("aLook", new THREE.InstancedBufferAttribute(aLook, 4, true));
  walls.setAttribute("aFacade", new THREE.InstancedBufferAttribute(aFacade, 4, true));
  walls.instanceCount = wallCount;

  const roofs = new THREE.BufferGeometry();
  roofs.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  roofs.setAttribute("aCentre", new THREE.BufferAttribute(centres, 2));
  roofs.setAttribute("aLook", new THREE.BufferAttribute(roofLooks, 4, true));
  roofs.setIndex(triangles);

  walls.boundingBox = roofs.boundingBox = bounds;
  walls.boundingSphere = roofs.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
  return {
    walls,
    roofs,
    show(count) {
      walls.instanceCount = wallEnds[count];
      roofs.setDrawRange(0, roofEnds[count]);
    },
  };
}

export function createRoofMaterial(uniforms: WorldUniforms) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide });
  return applyWorldEffects(material, {
    uniforms,
    rise: "custom",
    key: "roof",
    extend(shader) {
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute vec2 aCentre;\nattribute vec4 aLook;\nvarying vec4 vRoof;"
        )
        .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3(0.0, 1.0, 0.0);")
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          transformed.y *= risenAt(aCentre, 0.0);
          vRoof = aLook;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec4 vRoof;
          float roofHash(vec2 p) {
            vec3 q = fract(vec3(p.xyx) * 0.1031);
            q += dot(q, q.yzx + 33.33);
            return fract((q.x + q.y) * q.z);
          }`
        )
        // The outline may be wound either way; a roof always faces up.
        .replace(
          "#include <normal_fragment_begin>",
          `#include <normal_fragment_begin>
          normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);`
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          vec3 roofPlain = vRoof.a < 0.4 ? vec3(0.5, 0.49, 0.47)
            : vRoof.a < 0.75 ? vec3(0.3, 0.29, 0.28)
            : vec3(0.17, 0.17, 0.18);
          vec3 roofPhoto = aerialAt(worldPoint.xz, -0.5);
          float roofIsNew = step(0.999, vRoof.a);
          diffuseColor.rgb = mix(roofPlain, roofPhoto * 1.15, uAerial * (1.0 - roofIsNew));
          // Grit, up close, where the photograph runs out of detail.
          vec2 roofGrain = worldPoint.xz * 60.0;
          float roofNear = 1.0 - smoothstep(0.4, 1.2, length(fwidth(roofGrain)));
          diffuseColor.rgb *= 1.0 + (roofHash(floor(roofGrain)) - 0.5) * 0.14 * roofNear;`
        );
    },
  });
}

/** How lit each material's windows are (glass towers glow the most). */
export const GLOW: Record<MaterialKind, number> = { glass: 1, stone: 0.6, brick: 0.4, brownstone: 0.4, plain: 0 };
export const GLASS_FLAG: Record<MaterialKind, number> = { glass: 1, stone: 0, brick: 0, brownstone: 0, plain: -1 };
