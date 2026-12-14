import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type PlayerMood = 'idle' | 'busy' | 'win' | 'down' | 'coffee';

export interface PlayerTelemetry {
  rps?: number;
  succ?: number;
  latMs?: number;
  nodes?: number;
  edges?: number;
}

export interface PlayerRig {
  update: (timeSec: number, mood: PlayerMood, telemetry?: PlayerTelemetry) => void;
}

function createFabricBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const twill = ((x + y) % 8 === 0) ? 148 : ((x - y + 128) % 8 === 0 ? 110 : 128);
      ctx.fillStyle = `rgb(${twill},${twill},${twill})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

function drawWorkstationMonitor(
  canvas: HTMLCanvasElement,
  mood: PlayerMood,
  telemetry: PlayerTelemetry
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  ctx.fillStyle = '#070b16';
  ctx.fillRect(0, 0, w, h);

  // Sidebar file tree
  ctx.fillStyle = '#0e1628';
  ctx.fillRect(0, 0, 118, h);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(118, 0, 2, h);

  const tagColor =
    mood === 'down'
      ? '#fb7185'
      : mood === 'win'
        ? '#34d399'
        : mood === 'coffee'
          ? '#fbbf24'
          : '#7dd3fc';
  const tagText =
    mood === 'down'
      ? 'INCIDENT'
      : mood === 'win'
        ? 'DEPLOYED'
        : mood === 'coffee'
          ? 'BREAK'
          : mood === 'busy'
            ? 'SCALING'
            : 'ONLINE';

  ctx.fillStyle = tagColor;
  ctx.font = '700 20px "Space Grotesk", sans-serif';
  ctx.fillText(tagText, 18, 36);

  ctx.fillStyle = '#64748b';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(18, 62 + i * 28, 56 + ((i * 19) % 32), 7);
  }

  // Code lines
  const palette = ['#7dd3fc', '#34d399', '#a78bfa', '#fbbf24', '#fb7185', '#38bdf8'];
  for (let row = 0; row < 9; row++) {
    const y = 38 + row * 28;
    const x0 = 144 + ((row % 3) * 18);
    ctx.fillStyle = palette[row % palette.length];
    ctx.fillRect(x0, y, 120 + ((row * 47) % 140), 9);
    ctx.fillStyle = 'rgba(226,232,240,0.45)';
    ctx.fillRect(x0 + 135 + ((row * 47) % 140), y, 70 + ((row * 29) % 120), 9);
  }

  // Live telemetry footer pill
  ctx.fillStyle = '#111c33';
  ctx.fillRect(138, h - 58, w - 156, 42);
  ctx.strokeStyle = tagColor;
  ctx.lineWidth = 2;
  ctx.strokeRect(138, h - 58, w - 156, 42);

  const rps = Math.round(telemetry.rps ?? 0).toLocaleString('en-US');
  const succ = telemetry.succ !== undefined ? `${Math.round(telemetry.succ * 100)}%` : '100%';
  const lat = telemetry.latMs !== undefined ? `${Math.round(telemetry.latMs)}ms` : '18ms';
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 18px monospace';
  ctx.fillText(`RPS ${rps}  ·  OK ${succ}  ·  p95 ${lat}`, 154, h - 31);
}

function drawLaptopDisplay(canvas: HTMLCanvasElement, mood: PlayerMood, telemetry: PlayerTelemetry): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#09111f';
  ctx.fillRect(0, 0, w, h);

  const accent = mood === 'down' ? '#fb7185' : mood === 'coffee' ? '#fbbf24' : '#34d399';
  ctx.fillStyle = accent;
  ctx.font = '700 22px monospace';
  ctx.fillText(`nodes:${telemetry.nodes ?? 2} edges:${telemetry.edges ?? 0}`, 22, 46);

  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#7dd3fc' : '#64748b';
    ctx.fillRect(22, 76 + i * 24, 90 + ((i * 53) % 190), 8);
  }
}

export function createPlayer(scene: THREE.Scene, isMobile: boolean): PlayerRig {
  const fabricBump = createFabricBumpTexture();

  const mats = {
    chair: new THREE.MeshPhysicalMaterial({
      color: 0x151c26,
      roughness: 0.74,
      sheen: 0.45,
      bumpMap: fabricBump,
      bumpScale: 0.006,
    }),
    chairMetal: new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.28, metalness: 0.8 }),
    chairTrim: new THREE.MeshStandardMaterial({ color: 0x336676, roughness: 0.45, metalness: 0.25 }),
    desk: new THREE.MeshPhysicalMaterial({
      color: 0x19222d,
      roughness: 0.42,
      metalness: 0.16,
      clearcoat: 0.22,
      clearcoatRoughness: 0.45,
    }),
    deskEdge: new THREE.MeshStandardMaterial({ color: 0x2c3a47, roughness: 0.38, metalness: 0.35 }),
    keyboard: new THREE.MeshStandardMaterial({
      color: 0x17202b,
      roughness: 0.38,
      emissive: 0x0a2534,
      emissiveIntensity: 0.65,
    }),
    key: new THREE.MeshStandardMaterial({
      color: 0x567185,
      roughness: 0.46,
      emissive: 0x12384b,
      emissiveIntensity: 0.45,
    }),
    lamp: new THREE.MeshStandardMaterial({ color: 0x394450, roughness: 0.34, metalness: 0.6 }),
    lampGlow: new THREE.MeshBasicMaterial({ color: 0xffecb8 }),
    mug: new THREE.MeshPhysicalMaterial({ color: 0xece5d8, roughness: 0.32, clearcoat: 0.5 }),
    coffeeFill: new THREE.MeshStandardMaterial({ color: 0x3c2214, roughness: 0.18 }),
    laptop: new THREE.MeshStandardMaterial({ color: 0x333c48, roughness: 0.3, metalness: 0.72 }),
    monitorFrame: new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.36, metalness: 0.4 }),
  };

  const monitorCanvas = document.createElement('canvas');
  monitorCanvas.width = 640;
  monitorCanvas.height = 360;
  drawWorkstationMonitor(monitorCanvas, 'idle', {});
  const monitorTex = new THREE.CanvasTexture(monitorCanvas);
  monitorTex.colorSpace = THREE.SRGBColorSpace;

  const laptopCanvas = document.createElement('canvas');
  laptopCanvas.width = 400;
  laptopCanvas.height = 250;
  drawLaptopDisplay(laptopCanvas, 'idle', {});
  const laptopTex = new THREE.CanvasTexture(laptopCanvas);
  laptopTex.colorSpace = THREE.SRGBColorSpace;

  const monitorScreenMat = new THREE.MeshBasicMaterial({ map: monitorTex });
  const laptopScreenMat = new THREE.MeshBasicMaterial({ map: laptopTex });

  // Workstation sits behind the architecture board, turned slightly to the side
  const stationPivot = new THREE.Group();
  stationPivot.position.set(0, -2.55, 3.4);
  stationPivot.scale.setScalar(0.92);
  stationPivot.rotation.y = -0.45;
  scene.add(stationPivot);

  const addPart = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    scale: [number, number, number] = [1, 1, 1],
    parent: THREE.Object3D = stationPivot
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...pos);
    mesh.scale.set(...scale);
    mesh.castShadow = !isMobile;
    mesh.receiveShadow = !isMobile;
    parent.add(mesh);
    return mesh;
  };

  const addSegment = (
    parent: THREE.Object3D,
    start: THREE.Vector3,
    end: THREE.Vector3,
    rTop: number,
    rBot: number,
    material: THREE.Material
  ): THREE.Mesh => {
    const dir = new THREE.Vector3().subVectors(end, start);
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop, rBot, dir.length(), 14),
      material
    );
    mesh.position.copy(start).add(end).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mesh.castShadow = !isMobile;
    mesh.receiveShadow = !isMobile;
    parent.add(mesh);
    return mesh;
  };

  // Workstation desk
  const deskGroup = new THREE.Group();
  stationPivot.add(deskGroup);
  addPart(new RoundedBoxGeometry(4.5, 0.13, 1.56, 3, 0.03), mats.desk, [0, -0.22, 0.62], [1, 1, 1], deskGroup);
  addPart(new RoundedBoxGeometry(4.52, 0.055, 0.06, 2, 0.015), mats.deskEdge, [0, -0.18, -0.14], [1, 1, 1], deskGroup);
  for (const lx of [-1.92, 1.92]) {
    addPart(new RoundedBoxGeometry(0.13, 1.48, 0.13, 2, 0.02), mats.deskEdge, [lx, -1.0, 0.62], [1, 1, 1], deskGroup);
    addPart(new RoundedBoxGeometry(0.16, 0.05, 0.92, 2, 0.015), mats.deskEdge, [lx, -1.72, 0.62], [1, 1, 1], deskGroup);
  }

  // Cyan under-desk strip + fill bounce light
  const deskGlowStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(4.0, 0.045),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 })
  );
  deskGlowStrip.position.set(0, -0.29, 0.28);
  deskGroup.add(deskGlowStrip);
  const underLight = new THREE.PointLight(0x38bdf8, 1.15, 5.5);
  underLight.position.set(0, -0.68, 0.58);
  deskGroup.add(underLight);

  // Mechanical keyboard and mouse pad
  const keyboard = addPart(new RoundedBoxGeometry(1.16, 0.042, 0.38, 2, 0.012), mats.keyboard, [0, -0.13, 0.36], [1, 1, 1], deskGroup);
  keyboard.rotation.x = 0.06;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 9; c++) {
      addPart(new RoundedBoxGeometry(0.085, 0.018, 0.08, 1, 0.005), mats.key, [-0.44 + c * 0.11, -0.104 + r * 0.002, 0.24 + r * 0.1], [1, 1, 1], deskGroup);
    }
  }
  addPart(new RoundedBoxGeometry(0.42, 0.01, 0.44, 2, 0.004), mats.chair, [-0.82, -0.15, 0.4], [1, 1, 1], deskGroup);
  addPart(new RoundedBoxGeometry(0.16, 0.048, 0.24, 3, 0.022), mats.keyboard, [-0.82, -0.125, 0.4], [1, 1, 1], deskGroup);

  // Ultrawide monitor on an articulated arm
  const monitorMount = new THREE.Group();
  monitorMount.position.set(-1.38, 0.54, 0.16);
  monitorMount.rotation.y = 0.56;
  deskGroup.add(monitorMount);
  addSegment(deskGroup, new THREE.Vector3(-1.55, -0.16, 0.12), new THREE.Vector3(-1.46, 0.42, 0.12), 0.045, 0.05, mats.deskEdge);
  addPart(new RoundedBoxGeometry(1.56, 0.94, 0.08, 3, 0.025), mats.monitorFrame, [0, 0, 0], [1, 1, 1], monitorMount);
  const monitorPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.8), monitorScreenMat);
  monitorPlane.position.z = 0.043;
  monitorMount.add(monitorPlane);

  // Open laptop on the right side
  const laptopMount = new THREE.Group();
  laptopMount.position.set(1.18, -0.145, 0.42);
  laptopMount.rotation.y = -0.44;
  deskGroup.add(laptopMount);
  addPart(new RoundedBoxGeometry(0.84, 0.028, 0.56, 2, 0.01), mats.laptop, [0, 0, 0], [1, 1, 1], laptopMount);
  const lid = new THREE.Group();
  lid.position.set(0, 0.015, -0.26);
  lid.rotation.x = -0.26;
  addPart(new RoundedBoxGeometry(0.84, 0.54, 0.022, 2, 0.008), mats.laptop, [0, 0.27, 0], [1, 1, 1], lid);
  const laptopScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.46), laptopScreenMat);
  laptopScreen.position.set(0, 0.27, 0.013);
  lid.add(laptopScreen);
  laptopMount.add(lid);

  // Articulated desk lamp with a warm spot light
  const lampGroup = new THREE.Group();
  lampGroup.position.set(-1.55, -0.145, 0.52);
  deskGroup.add(lampGroup);
  addPart(new THREE.CylinderGeometry(0.22, 0.25, 0.055, 22), mats.lamp, [0, 0, 0], [1, 1, 1], lampGroup);
  const lampNeckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.02, 0),
    new THREE.Vector3(-0.08, 0.56, -0.05),
    new THREE.Vector3(0.32, 0.92, -0.04),
  ]);
  lampGroup.add(new THREE.Mesh(new THREE.TubeGeometry(lampNeckCurve, 18, 0.032, 10, false), mats.lamp));
  const shadeGroup = new THREE.Group();
  shadeGroup.position.set(0.38, 0.88, -0.02);
  shadeGroup.rotation.z = -0.62;
  addPart(new THREE.ConeGeometry(0.2, 0.28, 22, 1, true), mats.lamp, [0, 0, 0], [1, 1, 1], shadeGroup);
  addPart(new THREE.SphereGeometry(0.068, 16, 12), mats.lampGlow, [0, -0.1, 0], [1, 1, 1], shadeGroup);
  const deskSpot = new THREE.SpotLight(0xffcb80, 4.2, 4.5, 0.72, 0.62, 1.5);
  deskSpot.position.set(0, -0.08, 0);
  const spotTarget = new THREE.Object3D();
  spotTarget.position.set(0.5, -0.82, 0);
  shadeGroup.add(spotTarget);
  deskSpot.target = spotTarget;
  shadeGroup.add(deskSpot);
  lampGroup.add(shadeGroup);

  // Desk mug and rising steam wisps
  const deskMug = new THREE.Group();
  deskMug.position.set(-0.98, -0.025, 0.72);
  deskGroup.add(deskMug);
  addPart(new THREE.CylinderGeometry(0.135, 0.118, 0.25, 20), mats.mug, [0, 0, 0], [1, 1, 1], deskMug);
  addPart(new THREE.CircleGeometry(0.12, 16), mats.coffeeFill, [0, 0.124, 0], [1, 1, 1], deskMug).rotation.x = -Math.PI / 2;
  addPart(new THREE.TorusGeometry(0.095, 0.024, 10, 16), mats.mug, [0.13, 0, 0], [1, 1, 1], deskMug).rotation.z = Math.PI / 2;

  const steamWisps: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>[] = [];
  for (let i = 0; i < 4; i++) {
    const wisp = new THREE.Mesh(
      new THREE.SphereGeometry(0.04, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.28, depthWrite: false })
    );
    deskMug.add(wisp);
    steamWisps.push(wisp);
  }

  let lastScreenPaint = -1;

  return {
    update(timeSec: number, mood: PlayerMood, telemetry: PlayerTelemetry = {}): void {
      steamWisps.forEach((wisp, idx) => {
        const phase = (timeSec * 0.45 + idx * 0.25) % 1;
        wisp.position.set(Math.sin(phase * 4 + idx) * 0.04, 0.16 + phase * 0.42, 0);
        wisp.scale.setScalar(0.65 + phase * 0.9);
        wisp.material.opacity = (1 - phase) * 0.26;
      });

      // Throttled live screen texture refresh (~4 Hz)
      if (timeSec - lastScreenPaint >= 0.25) {
        lastScreenPaint = timeSec;
        drawWorkstationMonitor(monitorCanvas, mood, telemetry);
        monitorTex.needsUpdate = true;
        drawLaptopDisplay(laptopCanvas, mood, telemetry);
        laptopTex.needsUpdate = true;
      }
    },
  };
}
