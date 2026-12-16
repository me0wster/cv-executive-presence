import * as THREE from "three";
import type { SceneColors } from "@/lib/theme/themes";
import { buildCity } from "@/lib/world/scene/city";
import type { ScrollWorldScene } from "@/lib/world/scene/types";

export interface BuildExecutivePresenceWorldOptions {
  particleScale?: number;
  colors: SceneColors;
  isMobile?: boolean;
}

/** Route covered by the camera, south (+z) to north (-z). */
const ROUTE = { south: 40, north: -170 };

/** Low sun, just right of the view north up the island (behind the skyline in the hero). */
const SUN_DIRECTION = new THREE.Vector3(0.14, 0.06, -1).normalize();

/**
 * Sky dome: a gradient from the haze colour at the horizon (so it meets the
 * fog seamlessly) to `zenith`, with a soft glow around a low sun. Drawn first,
 * centred on the camera, without depth.
 */
function createSky(colors: SceneColors) {
  const uniforms = {
    uHorizon: { value: new THREE.Color(colors.background) },
    uZenith: { value: new THREE.Color(colors.zenith) },
    uSun: { value: new THREE.Color(colors.sun) },
    uSunDirection: { value: SUN_DIRECTION },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        // Rotation only: the dome moves with the camera.
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = vec4(clip.xy, 0.0, clip.w);
      }
    `,
    fragmentShader: `
      uniform vec3 uHorizon;
      uniform vec3 uZenith;
      uniform vec3 uSun;
      uniform vec3 uSunDirection;
      varying vec3 vDirection;
      void main() {
        vec3 direction = normalize(vDirection);
        float height = max(direction.y, 0.0);
        vec3 color = mix(uHorizon, uZenith, smoothstep(0.0, 0.5, height));
        float toSun = max(dot(direction, uSunDirection), 0.0);
        // Wide warm band along the horizon on the sun's side, a halo, and a soft disc.
        float band = pow(toSun, 3.0) * (1.0 - smoothstep(0.0, 0.25, height)) * 0.45;
        float halo = pow(toSun, 24.0) * 0.55;
        float disc = smoothstep(0.9988, 0.9996, toSun) * 0.7;
        color = mix(color, uSun, clamp(band + halo + disc, 0.0, 1.0));
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), material);
  mesh.name = "sky";
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return {
    mesh,
    setColors(next: SceneColors) {
      uniforms.uHorizon.value.set(next.background);
      uniforms.uZenith.value.set(next.zenith);
      uniforms.uSun.value.set(next.sun);
    },
  };
}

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

  // The floor is the harbour and rivers around the island.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardMaterial({
      color: options.colors.water,
      roughness: 0.7,
      metalness: 0.04,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = (ROUTE.south + ROUTE.north) / 2;
  root.add(floor);

  const city = buildCity({
    colors: options.colors,
    isMobile: Boolean(options.isMobile),
  });
  root.add(city.group);

  const sky = createSky(options.colors);
  root.add(sky.mesh);

  const keyLight = new THREE.DirectionalLight(options.colors.keyLight, 1.15);
  keyLight.position.set(-6, 14, 8);
  const fillLight = new THREE.HemisphereLight(
    options.colors.skyLight,
    options.colors.groundLight,
    0.65
  );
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
    sky.mesh.geometry,
    sky.mesh.material,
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
      (floor.material as THREE.MeshStandardMaterial).color.set(colors.water);
      sky.setColors(colors);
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
    dispose() {
      city.dispose();
      disposables.forEach((item) => item.dispose());
      scene.remove(root, keyLight, fillLight);
    },
  };
}
