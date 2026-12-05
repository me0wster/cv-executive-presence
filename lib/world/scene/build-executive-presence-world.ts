import * as THREE from "three";
import type { SceneColors } from "@/lib/theme/themes";
import type { ScrollWorldScene } from "@/lib/world/scene/types";

function createPaperTexture(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#f7f2ea";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 800; i += 1) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const alpha = Math.random() * 0.04;
    ctx.fillStyle = `rgba(120, 100, 80, ${alpha})`;
    ctx.fillRect(x, y, 1, 1);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export interface BuildExecutivePresenceWorldOptions {
  particleScale?: number;
  colors: SceneColors;
}

export function buildExecutivePresenceWorld(
  scene: THREE.Scene,
  options: BuildExecutivePresenceWorldOptions
): ScrollWorldScene {
  const particleScale = options.particleScale ?? 0.4;
  const root = new THREE.Group();
  root.name = "executive-presence";

  const paperTexture = createPaperTexture();
  const textures: THREE.Texture[] = [paperTexture];

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(120, 120),
    new THREE.MeshStandardMaterial({
      color: options.colors.floor,
      roughness: 0.95,
      metalness: 0,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = false;
  root.add(floor);

  const paperMat = new THREE.MeshStandardMaterial({
    map: paperTexture,
    color: options.colors.paper,
    roughness: 0.94,
    metalness: 0,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.52,
  });

  const frames: Array<{ x: number; y: number; z: number; w: number; h: number; rotY: number }> = [
    { x: -7, y: 3.8, z: -3, w: 5.2, h: 6.8, rotY: 0.22 },
    { x: 6.5, y: 3.2, z: -5, w: 4.4, h: 5.6, rotY: -0.28 },
    { x: 1, y: 4.8, z: -9, w: 6.5, h: 3.8, rotY: 0.08 },
    { x: -4, y: 2.2, z: 3, w: 3.4, h: 4.2, rotY: 0.4 },
    { x: 5, y: 1.8, z: 2, w: 3.8, h: 2.8, rotY: -0.18 },
    { x: -2, y: 5.5, z: -14, w: 4.8, h: 3.2, rotY: -0.05 },
  ];

  const disposables: Array<THREE.BufferGeometry | THREE.Material> = [
    floor.geometry,
    floor.material,
    paperMat,
  ];

  const borderMat = new THREE.MeshStandardMaterial({
    color: options.colors.border,
    roughness: 0.92,
    metalness: 0.02,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.28,
  });
  disposables.push(borderMat);

  frames.forEach((frame, index) => {
    const sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(frame.w, frame.h),
      paperMat
    );
    sheet.position.set(frame.x, frame.y, frame.z);
    sheet.rotation.y = frame.rotY;
    sheet.castShadow = false;
    sheet.receiveShadow = false;
    sheet.name = `paper-${index}`;
    root.add(sheet);
    disposables.push(sheet.geometry);

    const border = new THREE.Mesh(
      new THREE.PlaneGeometry(frame.w + 0.08, frame.h + 0.08),
      borderMat
    );
    border.position.copy(sheet.position);
    border.rotation.copy(sheet.rotation);
    border.position.z -= 0.02;
    root.add(border);
    disposables.push(border.geometry);
  });

  const accentGeo = new THREE.BoxGeometry(0.06, 2.4, 0.06);
  const accentMat = new THREE.MeshStandardMaterial({
    color: options.colors.accent,
    roughness: 0.4,
    metalness: 0.1,
  });
  [-8, 8].forEach((x) => {
    const accent = new THREE.Mesh(accentGeo, accentMat);
    accent.position.set(x, 1.2, -2);
    accent.castShadow = false;
    root.add(accent);
  });
  disposables.push(accentGeo, accentMat);

  const keyLight = new THREE.DirectionalLight(options.colors.keyLight, 1.15);
  keyLight.position.set(-6, 14, 8);
  keyLight.castShadow = false;

  const fillLight = new THREE.HemisphereLight(
    options.colors.skyLight,
    options.colors.groundLight,
    0.65
  );
  const fog = new THREE.FogExp2(options.colors.background, 0.0045);
  const background = new THREE.Color(options.colors.background);
  scene.fog = fog;
  scene.background = background;

  const particleCount = Math.max(24, Math.round(120 * particleScale));
  const positions = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 30;
    positions[i * 3 + 1] = 0.5 + Math.random() * 10;
    positions[i * 3 + 2] = -6 + Math.random() * 20;
  }
  const particles = new THREE.Points(
    new THREE.BufferGeometry().setAttribute(
      "position",
      new THREE.BufferAttribute(positions, 3)
    ),
    new THREE.PointsMaterial({
      color: options.colors.particles,
      size: 0.06,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    })
  );

  const wispCount = Math.max(12, Math.round(36 * particleScale));
  const wispPositions = new Float32Array(wispCount * 3);
  for (let i = 0; i < wispCount; i += 1) {
    wispPositions[i * 3] = (Math.random() - 0.5) * 18;
    wispPositions[i * 3 + 1] = 1.5 + Math.random() * 6;
    wispPositions[i * 3 + 2] = -2 + Math.random() * 14;
  }
  const wisps = new THREE.Points(
    new THREE.BufferGeometry().setAttribute(
      "position",
      new THREE.BufferAttribute(wispPositions, 3)
    ),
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
  disposables.push(
    particles.geometry,
    particles.material,
    wisps.geometry,
    wisps.material
  );

  return {
    root,
    keyLight,
    fillLight,
    practicalLights: [],
    fog,
    particles,
    wisps,
    setColors(colors) {
      (floor.material as THREE.MeshStandardMaterial).color.set(colors.floor);
      paperMat.color.set(colors.paper);
      borderMat.color.set(colors.border);
      accentMat.color.set(colors.accent);
      keyLight.color.set(colors.keyLight);
      fillLight.color.set(colors.skyLight);
      fillLight.groundColor.set(colors.groundLight);
      fog.color.set(colors.background);
      background.set(colors.background);
      (particles.material as THREE.PointsMaterial).color.set(colors.particles);
      (wisps.material as THREE.PointsMaterial).color.set(colors.wisps);
    },
    dispose() {
      textures.forEach((texture) => texture.dispose());
      disposables.forEach((item) => item.dispose());
      scene.remove(root, keyLight, fillLight);
    },
  };
}
