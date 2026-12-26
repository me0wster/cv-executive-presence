import * as THREE from "three";
import { createRandom } from "@/lib/world/scene/random";

/*
 * Phones are held back by how much geometry there is, not by resolution, and
 * most of the city is too far away to make out. So each block lists its largest
 * things first, and only as many are drawn as are big enough to see from the
 * camera. The aerial photograph on the ground stands in for the rest.
 */

/** Smallest thing drawn: size over distance (about two CSS pixels on a phone). */
const MIN_ANGLE = 0.005;

interface Block {
  bounds: THREE.Box3;
  /** Largest first. */
  sizes: ArrayLike<number>;
  show: (count: number, distance: number) => void;
}

export function createDetail() {
  const blocks: Block[] = [];
  return {
    add(block: Block) {
      blocks.push(block);
    },
    /** `quality`: 1 normally, less on a device that can't keep up. */
    update(camera: THREE.Vector3, quality: number) {
      for (const { bounds, sizes, show } of blocks) {
        const distance = bounds.distanceToPoint(camera);
        const smallest = (distance * MIN_ANGLE) / quality;
        let [low, high] = [0, sizes.length];
        while (low < high) {
          const middle = (low + high) >> 1;
          if (sizes[middle] >= smallest) low = middle + 1;
          else high = middle;
        }
        show(low, distance);
      }
    },
  };
}

/** Sizes for things that are all alike, so that they thin out bit by bit. */
export const gradedSizes = (count: number, size: number) =>
  Float32Array.from({ length: count }, (_, n) => size * (1 - (0.5 * n) / count));

/** The same shuffle on every visit. */
export function shuffled<T>(items: readonly T[]) {
  const random = createRandom(1857); // 1857: the design of Central Park
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
