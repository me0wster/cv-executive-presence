import * as THREE from "three";
import { clamp, lerp } from "@/lib/world/math";
import type { CameraWaypoint } from "@/lib/world/types";

const _position = new THREE.Vector3();
const _target = new THREE.Vector3();
const _direction = new THREE.Vector3();

interface CameraRigOptions {
  waypoints: CameraWaypoint[];
  camera: THREE.PerspectiveCamera;
  isMobile: () => boolean;
}

interface CameraRig {
  apply: (progress: number, pointer?: { x: number; y: number }) => void;
}

function aspectFix(aspect: number): number {
  return clamp((1.62 - aspect) / 1.05, 0, 1);
}

function fitAspect(
  position: THREE.Vector3,
  target: THREE.Vector3,
  fov: number,
  aspect: number
): number {
  const narrowFactor = aspectFix(aspect);
  if (narrowFactor <= 0) return fov;
  _direction.subVectors(position, target).normalize();
  position.addScaledVector(_direction, narrowFactor * 8.2);
  position.y += narrowFactor * 1.1;
  return fov * (1 + narrowFactor * 0.4);
}

/** The curve the camera follows through a set of waypoints. */
export function flightCurve(points: CameraWaypoint["position"][]) {
  return new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)), false, "catmullrom", 0.42);
}

export function createCameraRig(options: CameraRigOptions): CameraRig {
  const { camera, waypoints, isMobile } = options;

  let shots: Pick<CameraWaypoint, "position" | "target" | "fov">[] = [];
  let curveP = new THREE.CatmullRomCurve3();
  let curveT = new THREE.CatmullRomCurve3();
  let builtForMobile: boolean | null = null;

  // Rebuilt when the width crosses the phone breakpoint (a rotated phone, say),
  // so the path and the field of view always come from the same set.
  function build() {
    const mobile = isMobile();
    if (mobile === builtForMobile) return;
    builtForMobile = mobile;
    shots = waypoints.map((waypoint) => (mobile && waypoint.mobile) || waypoint);
    curveP = flightCurve(shots.map((shot) => shot.position));
    curveT = flightCurve(shots.map((shot) => shot.target));
  }

  return {
    apply(progress: number, pointer = { x: 0, y: 0 }) {
      build();
      const last = waypoints.length - 1;
      const u = progress / last;
      curveP.getPoint(u, _position);
      curveT.getPoint(u, _target);

      const index = Math.min(Math.floor(progress), last - 1);
      const local = progress - index;
      let fov = lerp(shots[index].fov, shots[index + 1].fov, local);
      fov = fitAspect(_position, _target, fov, camera.aspect);

      const parallax = 1 - Math.min(progress / 1.6, 1) * 0.55;
      _position.x += pointer.x * 0.62 * parallax;
      _position.y += pointer.y * 0.34 * parallax;
      _target.x -= pointer.x * 0.2 * parallax;
      _target.y -= pointer.y * 0.12 * parallax;

      camera.position.copy(_position);
      camera.lookAt(_target);

      if (Math.abs(camera.fov - fov) > 1e-4) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    },
  };
}
