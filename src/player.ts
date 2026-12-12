import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Blinker } from './character-config.ts';
import {
  HAIR_COLORS,
  HAIR_LIGHT_COLORS,
  OUTFIT_COLORS,
  OUTFIT_TRIM_COLORS,
  SKIN_COLORS,
  STATION_ANGLES,
  resolveCustomization,
  type PlayerCustomization,
} from './player-options.ts';

export type { PlayerCustomization } from './player-options.ts';

export type PlayerMood = 'idle' | 'busy' | 'win' | 'down' | 'coffee';

export interface PlayerTelemetry {
  rps?: number;
  succ?: number;
  latMs?: number;
  nodes?: number;
  edges?: number;
}

export interface PlayerRig {
  update: (
    timeSec: number,
    mood: PlayerMood,
    look?: { x: number; y: number },
    telemetry?: PlayerTelemetry
  ) => void;
  setCustomization: (options: Partial<PlayerCustomization>) => void;
  getCustomization: () => PlayerCustomization;
}

interface ArmRig {
  shoulder: THREE.Group;
  elbow: THREE.Group;
}

interface LegRig {
  hip: THREE.Group;
  knee: THREE.Group;
}

interface EyeRig {
  group: THREE.Group;
  pupilGroup: THREE.Group;
  upperLid: THREE.Mesh;
  lowerLid: THREE.Mesh;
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

function createIrisTexture(irisHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 256, 256);

  const irisGrad = ctx.createRadialGradient(128, 128, 16, 128, 128, 118);
  irisGrad.addColorStop(0, '#140c08');
  irisGrad.addColorStop(0.28, '#1a100b');
  irisGrad.addColorStop(0.32, irisHex);
  irisGrad.addColorStop(0.84, '#2f1a10');
  irisGrad.addColorStop(1, '#120a07');
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(128, 128, 116, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 215, 175, 0.16)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 38, 128 + Math.sin(a) * 38);
    ctx.lineTo(128 + Math.cos(a) * 102, 128 + Math.sin(a) * 102);
    ctx.stroke();
  }

  // Soft Pixar catchlights
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(154, 102, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.arc(104, 154, 9, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStubbleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 128;
    const ny = y / 128;
    const nx = Math.abs(x - 128) / 128;
    const mask = Math.max(0, 1 - nx * 1.1) * (ny > 0.25 ? 1 : 0.2);
    if (Math.random() > mask) continue;
    ctx.fillStyle = `rgba(38, 26, 20, ${0.15 + Math.random() * 0.25})`;
    ctx.fillRect(x, y, 1.6, 2.2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCodeEmblemTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
  ctx.font = '700 128px "Space Grotesk", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('</>', 256, 134);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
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
  const irisTex = createIrisTexture('#59331c');
  const stubbleTex = createStubbleTexture();

  const mats = {
    shirt: new THREE.MeshPhysicalMaterial({
      color: OUTFIT_COLORS.olive,
      roughness: 0.86,
      metalness: 0,
      sheen: 0.92,
      sheenRoughness: 0.48,
      sheenColor: new THREE.Color(0xcbd5c0),
      bumpMap: fabricBump,
      bumpScale: 0.008,
    }),
    shirtTrim: new THREE.MeshPhysicalMaterial({
      color: OUTFIT_TRIM_COLORS.olive,
      roughness: 0.8,
      sheen: 0.65,
    }),
    skin: new THREE.MeshPhysicalMaterial({
      color: SKIN_COLORS.warm,
      roughness: 0.54,
      metalness: 0,
      sheen: 0.42,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color(0xff9b7d),
      clearcoat: 0.05,
      clearcoatRoughness: 0.55,
    }),
    hair: new THREE.MeshPhysicalMaterial({
      color: HAIR_COLORS.brown,
      roughness: 0.58,
      sheen: 0.3,
    }),
    hairLight: new THREE.MeshPhysicalMaterial({
      color: HAIR_LIGHT_COLORS.brown,
      roughness: 0.52,
      sheen: 0.35,
    }),
    stubble: new THREE.MeshStandardMaterial({
      map: stubbleTex,
      transparent: true,
      roughness: 0.85,
      depthWrite: false,
    }),
    blush: new THREE.MeshBasicMaterial({
      color: 0xe97b6c,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    }),
    cap: new THREE.MeshPhysicalMaterial({
      color: 0x4b3b30,
      roughness: 0.86,
      sheen: 0.78,
      sheenRoughness: 0.52,
      sheenColor: new THREE.Color(0x9a826c),
      bumpMap: fabricBump,
      bumpScale: 0.01,
    }),
    capTrim: new THREE.MeshPhysicalMaterial({
      color: 0x352921,
      roughness: 0.82,
      sheen: 0.6,
    }),
    pants: new THREE.MeshPhysicalMaterial({
      color: 0x1e3044,
      roughness: 0.82,
      sheen: 0.72,
      sheenColor: new THREE.Color(0x6d8bb2),
      bumpMap: fabricBump,
      bumpScale: 0.009,
    }),
    shoes: new THREE.MeshPhysicalMaterial({ color: 0x404954, roughness: 0.76, sheen: 0.3 }),
    shoeSole: new THREE.MeshPhysicalMaterial({ color: 0xe8ecf0, roughness: 0.42, clearcoat: 0.2 }),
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
    sclera: new THREE.MeshPhysicalMaterial({ color: 0xf9fafb, roughness: 0.18, clearcoat: 0.7 }),
    iris: new THREE.MeshPhysicalMaterial({
      map: irisTex,
      roughness: 0.14,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
    }),
    mouth: new THREE.MeshStandardMaterial({ color: 0x743c32, roughness: 0.55 }),
    glassesFrame: new THREE.MeshStandardMaterial({ color: 0x222933, roughness: 0.22, metalness: 0.85 }),
    glassesLens: new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      roughness: 0.06,
      transparent: true,
      opacity: 0.22,
      clearcoat: 1,
    }),
    watchBody: new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.22, metalness: 0.5, clearcoat: 0.8 }),
    watchBand: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 }),
    watchScreen: new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    headsetBand: new THREE.MeshStandardMaterial({ color: 0x2c3541, roughness: 0.38, metalness: 0.55 }),
    headsetCup: new THREE.MeshPhysicalMaterial({ color: 0x171e26, roughness: 0.45, clearcoat: 0.35 }),
    headsetAccent: new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0x394450, roughness: 0.34, metalness: 0.6 }),
    lampGlow: new THREE.MeshBasicMaterial({ color: 0xffecb8 }),
    mug: new THREE.MeshPhysicalMaterial({ color: 0xece5d8, roughness: 0.32, clearcoat: 0.5 }),
    coffeeFill: new THREE.MeshStandardMaterial({ color: 0x3c2214, roughness: 0.18 }),
    laptop: new THREE.MeshStandardMaterial({ color: 0x333c48, roughness: 0.3, metalness: 0.72 }),
    monitorFrame: new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.36, metalness: 0.4 }),
    sweat: new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0 }),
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

  // Entire workstation + developer pivots together cleanly for 45° Left / Front / 45° Right views
  const stationPivot = new THREE.Group();
  stationPivot.position.set(0, -2.18, 4.18);
  scene.add(stationPivot);

  const charRoot = new THREE.Group();
  charRoot.position.set(0, 0.08, -0.14);
  stationPivot.add(charRoot);

  const sphereGeo = new THREE.SphereGeometry(1, 24, 18);
  const addPart = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    scale: [number, number, number] = [1, 1, 1],
    parent: THREE.Object3D = charRoot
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

  // Sculpted Pixar Torso (Lathe profile gently ovaled in X/Z)
  const torsoProfile = [
    new THREE.Vector2(0.0, -0.48),
    new THREE.Vector2(0.32, -0.48),
    new THREE.Vector2(0.36, -0.32),
    new THREE.Vector2(0.35, -0.05),
    new THREE.Vector2(0.41, 0.25),
    new THREE.Vector2(0.37, 0.44),
    new THREE.Vector2(0.16, 0.5),
    new THREE.Vector2(0.0, 0.5),
  ];
  const torso = addPart(
    new THREE.LatheGeometry(torsoProfile, 28),
    mats.shirt,
    [0, 0.04, 0],
    [1.04, 1, 0.72]
  );
  // Neck & crew collar
  addPart(new THREE.CylinderGeometry(0.105, 0.125, 0.3, 18), mats.skin, [0, 0.64, 0]);
  const collar = addPart(new THREE.TorusGeometry(0.165, 0.032, 12, 24), mats.shirtTrim, [0, 0.53, 0.02]);
  collar.rotation.x = Math.PI / 2;

  // Crisp </> chest emblem facing +Z (camera!)
  const logoMat = new THREE.MeshBasicMaterial({
    map: createCodeEmblemTexture(),
    transparent: true,
  });
  addPart(new THREE.PlaneGeometry(0.36, 0.18), logoMat, [0, 0.14, 0.295]);

  // Sculpted Head Rig (faces +Z toward camera)
  const head = new THREE.Group();
  head.position.set(0, 0.96, 0.02);
  charRoot.add(head);

  addPart(sphereGeo, mats.skin, [0, 0, 0], [0.275, 0.32, 0.275], head);
  // Warm cheeks
  addPart(sphereGeo, mats.blush, [-0.14, -0.055, 0.22], [0.072, 0.05, 0.04], head);
  addPart(sphereGeo, mats.blush, [0.14, -0.055, 0.22], [0.072, 0.05, 0.04], head);
  // Ears
  addPart(sphereGeo, mats.skin, [-0.27, -0.02, -0.01], [0.052, 0.076, 0.052], head);
  addPart(sphereGeo, mats.skin, [0.27, -0.02, -0.01], [0.052, 0.076, 0.052], head);
  // Rounded button nose
  addPart(sphereGeo, mats.skin, [0, -0.032, 0.285], [0.05, 0.052, 0.068], head);

  // Sculpted warm mouth
  const mouthCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.068, -0.125, 0.242),
    new THREE.Vector3(-0.025, -0.145, 0.256),
    new THREE.Vector3(0.025, -0.145, 0.256),
    new THREE.Vector3(0.068, -0.125, 0.242),
  ]);
  const mouth = new THREE.Mesh(new THREE.TubeGeometry(mouthCurve, 12, 0.011, 8, false), mats.mouth);
  head.add(mouth);

  // Stubble Beard Option
  const beardGroup = new THREE.Group();
  head.add(beardGroup);
  const beardShell = addPart(
    new THREE.SphereGeometry(0.281, 24, 16, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.56, Math.PI * 0.36),
    mats.stubble,
    [0, -0.01, 0.008],
    [0.98, 1.12, 0.99],
    beardGroup
  );
  beardShell.castShadow = false;

  // Multi-layer Expressive Eyes + Eyebrows + Blinking Eyelids
  const makeEye = (side: -1 | 1): EyeRig => {
    const group = new THREE.Group();
    group.position.set(side * 0.095, 0.032, 0.236);
    head.add(group);

    addPart(sphereGeo, mats.sclera, [0, 0, 0], [0.054, 0.062, 0.042], group);
    const pupilGroup = new THREE.Group();
    pupilGroup.position.set(0, 0, 0.034);
    group.add(pupilGroup);
    addPart(new THREE.SphereGeometry(0.034, 16, 12), mats.iris, [0, 0, 0], [1, 1.05, 0.45], pupilGroup);

    const upperLid = new THREE.Mesh(
      new THREE.SphereGeometry(0.058, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
      mats.skin
    );
    upperLid.rotation.x = -0.35;
    group.add(upperLid);

    const lowerLid = new THREE.Mesh(
      new THREE.SphereGeometry(0.057, 16, 10, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52),
      mats.skin
    );
    lowerLid.rotation.x = 0.28;
    group.add(lowerLid);

    return { group, pupilGroup, upperLid, lowerLid };
  };

  const eyeL = makeEye(-1);
  const eyeR = makeEye(1);

  const brows: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.048, 0.112, 0.252),
      new THREE.Vector3(side * 0.098, 0.132, 0.246),
      new THREE.Vector3(side * 0.148, 0.106, 0.218),
    ]);
    const brow = new THREE.Mesh(new THREE.TubeGeometry(browCurve, 10, 0.013, 8, false), mats.hair);
    head.add(brow);
    brows.push(brow);
  }

  // Round Frames Glasses
  const glassesGroup = new THREE.Group();
  head.add(glassesGroup);
  for (const side of [-1, 1] as const) {
    const frame = addPart(new THREE.TorusGeometry(0.072, 0.007, 10, 24), mats.glassesFrame, [side * 0.098, 0.032, 0.282], [1, 1, 1], glassesGroup);
    frame.castShadow = false;
    const lens = addPart(new THREE.CircleGeometry(0.068, 22), mats.glassesLens, [side * 0.098, 0.032, 0.28], [1, 1, 1], glassesGroup);
    lens.castShadow = false;
    addSegment(glassesGroup, new THREE.Vector3(side * 0.17, 0.038, 0.275), new THREE.Vector3(side * 0.265, 0.03, 0.01), 0.006, 0.006, mats.glassesFrame);
  }
  addSegment(glassesGroup, new THREE.Vector3(-0.026, 0.038, 0.282), new THREE.Vector3(0.026, 0.038, 0.282), 0.006, 0.006, mats.glassesFrame);

  // Hair styles (cap + undercap curls, short wavy, curly, long)
  const capGroup = new THREE.Group();
  head.add(capGroup);
  addPart(new THREE.SphereGeometry(0.3, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.5), mats.cap, [0, 0.04, -0.005], [1.0, 1.08, 1.02], capGroup);
  const visor = addPart(new THREE.CylinderGeometry(0.28, 0.28, 0.032, 22, 1, false, -Math.PI * 0.36, Math.PI * 0.72), mats.capTrim, [0, 0.11, 0.14], [1, 1, 1.12], capGroup);
  visor.rotation.x = 0.12;
  // Cap button & curly locks peeking under rim
  addPart(sphereGeo, mats.capTrim, [0, 0.355, -0.005], [0.025, 0.018, 0.025], capGroup);
  for (const [x, y, z, s] of [
    [-0.14, 0.12, 0.21, 0.055],
    [-0.04, 0.13, 0.23, 0.058],
    [0.06, 0.125, 0.225, 0.055],
    [0.16, 0.1, 0.19, 0.05],
    [-0.22, -0.04, -0.14, 0.08],
    [0.22, -0.04, -0.14, 0.08],
    [0, -0.06, -0.24, 0.1],
  ] as const) {
    addPart(sphereGeo, mats.hair, [x, y, z], [s, s, s], capGroup);
  }

  const shortHair = new THREE.Group();
  head.add(shortHair);
  addPart(new THREE.SphereGeometry(0.295, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), mats.hair, [0, 0.04, -0.01], [1.0, 1.08, 1.02], shortHair);
  addPart(sphereGeo, mats.hairLight, [0.06, 0.21, 0.14], [0.14, 0.09, 0.13], shortHair);
  addPart(sphereGeo, mats.hair, [-0.21, -0.02, -0.03], [0.08, 0.15, 0.1], shortHair);
  addPart(sphereGeo, mats.hair, [0.21, -0.02, -0.03], [0.08, 0.15, 0.1], shortHair);

  const curlyHair = new THREE.Group();
  head.add(curlyHair);
  for (const [x, y, z, s] of [
    [-0.16, 0.17, 0.1, 0.1],
    [-0.05, 0.25, 0.08, 0.11],
    [0.07, 0.24, 0.08, 0.11],
    [0.17, 0.16, 0.1, 0.1],
    [-0.22, 0.06, -0.04, 0.105],
    [0.22, 0.06, -0.04, 0.105],
    [0, 0.22, -0.1, 0.14],
    [0, 0.06, -0.21, 0.13],
  ] as const) {
    addPart(sphereGeo, mats.hair, [x, y, z], [s, s, s], curlyHair);
  }

  const longHair = new THREE.Group();
  head.add(longHair);
  addPart(new THREE.SphereGeometry(0.298, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), mats.hair, [0, 0.04, -0.01], [1, 1.08, 1.02], longHair);
  addPart(sphereGeo, mats.hair, [-0.24, -0.12, -0.04], [0.11, 0.34, 0.13], longHair);
  addPart(sphereGeo, mats.hair, [0.24, -0.12, -0.04], [0.11, 0.34, 0.13], longHair);
  addPart(sphereGeo, mats.hair, [0, -0.16, -0.18], [0.25, 0.3, 0.14], longHair);

  const sweatDrop = addPart(sphereGeo, mats.sweat, [0.3, 0.14, 0.08], [0.032, 0.052, 0.032], head);

  // Studio Over-ear Headset + Curved Boom Mic
  const headsetGroup = new THREE.Group();
  head.add(headsetGroup);
  const bandCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.29, 0.02, -0.01),
    new THREE.Vector3(-0.26, 0.32, -0.01),
    new THREE.Vector3(0, 0.38, -0.01),
    new THREE.Vector3(0.26, 0.32, -0.01),
    new THREE.Vector3(0.29, 0.02, -0.01),
  ]);
  headsetGroup.add(new THREE.Mesh(new THREE.TubeGeometry(bandCurve, 22, 0.025, 10, false), mats.headsetBand));
  for (const side of [-1, 1] as const) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.072, 20), mats.headsetCup);
    cup.rotation.z = Math.PI / 2;
    cup.position.set(side * 0.305, -0.015, -0.01);
    cup.castShadow = !isMobile;
    headsetGroup.add(cup);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.008, 8, 20), mats.headsetAccent);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(side * 0.342, -0.015, -0.01);
    headsetGroup.add(ring);
  }
  const micCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.305, -0.065, 0.01),
    new THREE.Vector3(0.26, -0.13, 0.16),
    new THREE.Vector3(0.11, -0.135, 0.27),
  ]);
  headsetGroup.add(new THREE.Mesh(new THREE.TubeGeometry(micCurve, 14, 0.009, 8, false), mats.headsetBand));
  addPart(sphereGeo, mats.headsetCup, [0.11, -0.135, 0.275], [0.02, 0.016, 0.022], headsetGroup);

  // Arms + Smartwatch on Left Wrist (+X side when facing +Z) + Hand Coffee Mug
  addPart(sphereGeo, mats.shirt, [-0.41, 0.39, 0], [0.165, 0.155, 0.165]);
  addPart(sphereGeo, mats.shirt, [0.41, 0.39, 0], [0.165, 0.155, 0.165]);

  const upperArmGeo = new THREE.CylinderGeometry(0.105, 0.085, 0.42, 14);
  upperArmGeo.translate(0, -0.21, 0);
  const forearmGeo = new THREE.CylinderGeometry(0.084, 0.068, 0.38, 14);
  forearmGeo.translate(0, -0.19, 0);

  let handMug: THREE.Group | null = null;
  const makeArm = (side: -1 | 1): ArmRig => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.42, 0.4, 0.01);
    charRoot.add(shoulder);
    const upper = new THREE.Mesh(upperArmGeo, mats.shirt);
    upper.castShadow = !isMobile;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.4;
    shoulder.add(elbow);
    const forearm = new THREE.Mesh(forearmGeo, mats.skin);
    forearm.castShadow = !isMobile;
    elbow.add(forearm);
    // Shirt sleeve cuff
    addPart(new THREE.CylinderGeometry(0.11, 0.095, 0.16, 14), mats.shirt, [0, -0.05, 0], [1, 1, 1], elbow);
    // Stylized rounded hand
    addPart(sphereGeo, mats.skin, [0, -0.4, 0.02], [0.074, 0.058, 0.088], elbow);

    // Character's left wrist = +1 X when facing +Z
    if (side === 1) {
      addPart(new THREE.CylinderGeometry(0.072, 0.072, 0.045, 16), mats.watchBand, [0, -0.32, 0], [1, 1, 1], elbow);
      addPart(new RoundedBoxGeometry(0.082, 0.068, 0.095, 2, 0.012), mats.watchBody, [0.018, -0.32, 0.015], [1, 1, 1], elbow);
      addPart(new THREE.PlaneGeometry(0.05, 0.048), mats.watchScreen, [0.06, -0.32, 0.015], [1, 1, 1], elbow).rotation.y = Math.PI / 2;
    } else {
      handMug = new THREE.Group();
      handMug.position.set(-0.02, -0.41, 0.09);
      addPart(new THREE.CylinderGeometry(0.115, 0.1, 0.22, 18), mats.mug, [0, 0, 0], [1, 1, 1], handMug);
      addPart(new THREE.CircleGeometry(0.102, 16), mats.coffeeFill, [0, 0.108, 0], [1, 1, 1], handMug).rotation.x = -Math.PI / 2;
      addPart(new THREE.TorusGeometry(0.075, 0.02, 10, 16), mats.mug, [0.105, 0, 0], [1, 1, 1], handMug).rotation.z = Math.PI / 2;
      handMug.visible = false;
      elbow.add(handMug);
    }

    return { shoulder, elbow };
  };

  const armL = makeArm(-1);
  const armR = makeArm(1);

  // Jeans Legs + Sneakers
  const makeLeg = (side: -1 | 1): LegRig => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.2, -0.46, 0);
    charRoot.add(hip);
    addSegment(hip, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.22, 0.54), 0.135, 0.12, mats.pants);
    const knee = new THREE.Group();
    knee.position.set(0, -0.22, 0.54);
    hip.add(knee);
    addSegment(knee, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.94, 0.04), 0.12, 0.102, mats.pants);
    // Denim cuff
    addPart(new THREE.CylinderGeometry(0.116, 0.112, 0.07, 16), mats.pants, [0, -0.92, 0.04], [1, 1, 1], knee);
    // Chunky Pixar sneaker
    addPart(new RoundedBoxGeometry(0.28, 0.14, 0.44, 3, 0.045), mats.shoes, [0, -1.04, 0.14], [1, 1, 1], knee);
    addPart(new RoundedBoxGeometry(0.3, 0.055, 0.46, 2, 0.02), mats.shoeSole, [0, -1.12, 0.14], [1, 1, 1], knee);
    addPart(new RoundedBoxGeometry(0.14, 0.025, 0.16, 2, 0.008), mats.shoeSole, [0, -0.975, 0.2], [1, 1, 1], knee);
    return { hip, knee };
  };

  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  // Ergonomic High-Back Office Chair (inside stationPivot)
  const chairGroup = new THREE.Group();
  stationPivot.add(chairGroup);
  addPart(new RoundedBoxGeometry(1.16, 0.16, 1.05, 3, 0.06), mats.chair, [0, -0.62, -0.14], [1, 1, 1], chairGroup);
  addPart(new RoundedBoxGeometry(1.06, 1.38, 0.14, 3, 0.06), mats.chair, [0, 0.18, -0.58], [1, 1, 1], chairGroup);
  addPart(new RoundedBoxGeometry(0.62, 0.3, 0.11, 3, 0.05), mats.chairTrim, [0, 0.94, -0.56], [1, 1, 1], chairGroup);
  addPart(new THREE.CylinderGeometry(0.055, 0.055, 0.96, 14), mats.chairMetal, [0, -1.18, -0.18], [1, 1, 1], chairGroup);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const arm = new THREE.Group();
    arm.position.set(0, -1.66, -0.18);
    arm.rotation.y = a;
    addPart(new RoundedBoxGeometry(0.08, 0.045, 0.52, 2, 0.015), mats.chairMetal, [0, 0, 0.26], [1, 1, 1], arm);
    addPart(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 12), mats.chair, [0, -0.05, 0.48], [1, 1, 1], arm).rotation.z = Math.PI / 2;
    chairGroup.add(arm);
  }

  // Workstation Desk (inside stationPivot so angles turn the whole studio cohesively)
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

  // Mechanical Keyboard & Mouse Pad
  const keyboard = addPart(new RoundedBoxGeometry(1.16, 0.042, 0.38, 2, 0.012), mats.keyboard, [0, -0.13, 0.36], [1, 1, 1], deskGroup);
  keyboard.rotation.x = 0.06;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 9; c++) {
      addPart(new RoundedBoxGeometry(0.085, 0.018, 0.08, 1, 0.005), mats.key, [-0.44 + c * 0.11, -0.104 + r * 0.002, 0.24 + r * 0.1], [1, 1, 1], deskGroup);
    }
  }
  addPart(new RoundedBoxGeometry(0.42, 0.01, 0.44, 2, 0.004), mats.chair, [-0.82, -0.15, 0.4], [1, 1, 1], deskGroup);
  addPart(new RoundedBoxGeometry(0.16, 0.048, 0.24, 3, 0.022), mats.keyboard, [-0.82, -0.125, 0.4], [1, 1, 1], deskGroup);

  // Side-mounted Ultrawide Monitor on articulated arm (clear sightline of developer's face in Front View!)
  const monitorMount = new THREE.Group();
  monitorMount.position.set(-1.38, 0.54, 0.16);
  monitorMount.rotation.y = 0.56;
  deskGroup.add(monitorMount);
  addSegment(deskGroup, new THREE.Vector3(-1.55, -0.16, 0.12), new THREE.Vector3(-1.46, 0.42, 0.12), 0.045, 0.05, mats.deskEdge);
  addPart(new RoundedBoxGeometry(1.56, 0.94, 0.08, 3, 0.025), mats.monitorFrame, [0, 0, 0], [1, 1, 1], monitorMount);
  const monitorPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.8), monitorScreenMat);
  monitorPlane.position.z = 0.043;
  monitorMount.add(monitorPlane);

  // Open Sleek Laptop on Right Side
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

  // Articulated Pixar Desk Lamp with Real Warm Spot Light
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

  // Desk Mug + Rising Steam Wisps (hides when character picks up mug for Coffee Break)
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

  let customization = resolveCustomization();
  const blinker = new Blinker();
  let lastTimeSec = 0;
  let lastScreenPaint = -1;
  let armPose = -0.95;
  let rightCoffeeBlend = 0;
  let stationYaw = -STATION_ANGLES[customization.angle] * 1.25;
  let lookCurX = 0;
  let lookCurY = 0;

  const setCustomization = (options: Partial<PlayerCustomization>): void => {
    customization = resolveCustomization({ ...customization, ...options });
    mats.shirt.color.setHex(OUTFIT_COLORS[customization.outfit]);
    mats.shirtTrim.color.setHex(OUTFIT_TRIM_COLORS[customization.outfit]);
    mats.hair.color.setHex(HAIR_COLORS[customization.hairColor]);
    mats.hairLight.color.setHex(HAIR_LIGHT_COLORS[customization.hairColor]);
    mats.skin.color.setHex(SKIN_COLORS[customization.skinTone]);

    beardGroup.visible = customization.beard === 'stubble';
    glassesGroup.visible = customization.glasses === 'round';
    headsetGroup.visible = customization.headset === 'on';
    capGroup.visible = customization.hairStyle === 'cap';
    shortHair.visible = customization.hairStyle === 'short';
    curlyHair.visible = customization.hairStyle === 'curly';
    longHair.visible = customization.hairStyle === 'long';
  };

  setCustomization(customization);

  return {
    setCustomization,
    getCustomization: () => ({ ...customization }),
    update(
      timeSec: number,
      mood: PlayerMood,
      look = { x: 0, y: 0 },
      telemetry: PlayerTelemetry = {}
    ): void {
      const dt = Math.min(0.05, Math.max(0.001, timeSec - lastTimeSec));
      lastTimeSec = timeSec;

      const busy = mood === 'busy';
      const win = mood === 'win';
      const down = mood === 'down';
      const coffee = mood === 'coffee';

      // Smooth workstation angle turn
      const targetYaw = -STATION_ANGLES[customization.angle] * 1.25;
      stationYaw += (targetYaw - stationYaw) * (1 - Math.exp(-7 * dt));
      stationPivot.rotation.y = stationYaw;

      // Cursor gaze tracking
      const targetLookX = THREE.MathUtils.clamp(look.x, -1, 1);
      const targetLookY = THREE.MathUtils.clamp(look.y, -1, 1);
      lookCurX += (targetLookX - lookCurX) * (1 - Math.exp(-8 * dt));
      lookCurY += (targetLookY - lookCurY) * (1 - Math.exp(-8 * dt));

      // Blinking eyelids
      const blink = blinker.update(dt);
      const closeRad = blink * 0.95;
      eyeL.upperLid.rotation.x = -0.38 + closeRad;
      eyeR.upperLid.rotation.x = -0.38 + closeRad;
      eyeL.lowerLid.rotation.x = 0.28 - blink * 0.38;
      eyeR.lowerLid.rotation.x = 0.28 - blink * 0.38;

      eyeL.pupilGroup.position.x = lookCurX * 0.015;
      eyeL.pupilGroup.position.y = -lookCurY * 0.01;
      eyeR.pupilGroup.position.x = lookCurX * 0.015;
      eyeR.pupilGroup.position.y = -lookCurY * 0.01;

      // Expressive brows
      const browLift = win ? 0.025 : down ? -0.018 : coffee ? 0.014 : 0;
      for (const b of brows) {
        b.position.y += (browLift - b.position.y) * 0.14;
      }

      // Arms reaching onto desk keyboard (negative shoulder.x lifts forward toward +Z!)
      const targetArm = win ? -2.3 : busy ? -1.02 : -0.92;
      const speed = busy ? 15 : down ? 8 : 3.2;
      const amp = busy ? 0.09 : down ? 0.05 : 0.03;
      armPose += (targetArm - armPose) * 0.09;

      rightCoffeeBlend += ((coffee ? 1 : 0) - rightCoffeeBlend) * 0.08;
      if (handMug) handMug.visible = rightCoffeeBlend > 0.22;
      deskMug.visible = rightCoffeeBlend <= 0.22;

      const sipRaise = rightCoffeeBlend * 0.48;
      armL.shoulder.rotation.x =
        armPose - sipRaise + (win ? Math.sin(timeSec * 5) * 0.08 : Math.sin(timeSec * speed) * amp);
      armL.elbow.rotation.x = busy ? -0.46 + Math.sin(timeSec * 15) * 0.08 : -0.42 - rightCoffeeBlend * 0.85;
      armL.shoulder.rotation.z = rightCoffeeBlend * 0.15;

      armR.shoulder.rotation.x =
        armPose + (win ? Math.sin(timeSec * 5 + 1) * 0.08 : Math.sin(timeSec * speed + Math.PI) * amp);
      armR.elbow.rotation.x = busy ? -0.46 + Math.sin(timeSec * 15 + Math.PI) * 0.08 : -0.42;

      // Gentle breathing & head tracking
      torso.scale.y = 1 + Math.sin(timeSec * 1.8) * 0.014;
      const targetHeadPitch = down ? 0.34 : coffee ? -0.06 : lookCurY * 0.14;
      const targetHeadYaw = coffee ? -0.18 : lookCurX * 0.3 + Math.sin(timeSec * 0.45) * 0.04;
      head.rotation.x += (targetHeadPitch - head.rotation.x) * 0.1;
      head.rotation.y += (targetHeadYaw - head.rotation.y) * 0.1;

      legL.hip.rotation.x = busy ? 0.04 + Math.sin(timeSec * 2.2) * 0.02 : 0;
      legR.hip.rotation.x = busy ? 0.04 + Math.sin(timeSec * 2.2 + Math.PI) * 0.02 : 0;

      // Sweat bead when struggling or busy
      if (busy || down) {
        const dropPhase = (timeSec * 1.35) % 1;
        sweatDrop.position.y = 0.18 - dropPhase * 0.18;
        mats.sweat.opacity = Math.sin(dropPhase * Math.PI) * 0.85;
      } else {
        mats.sweat.opacity = 0;
      }

      // Coffee steam wisps
      steamWisps.forEach((wisp, idx) => {
        const phase = (timeSec * 0.45 + idx * 0.25) % 1;
        wisp.position.set(Math.sin(phase * 4 + idx) * 0.04, 0.16 + phase * 0.42, 0);
        wisp.scale.setScalar(0.65 + phase * 0.9);
        wisp.material.opacity = (1 - phase) * 0.26;
      });

      // Throttled live workstation screen texture refresh (~4 Hz)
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
