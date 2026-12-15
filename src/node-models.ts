import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { NodeTypeId } from './types.ts';

export interface NodeRig {
  root: THREE.Group;
  rimMat: THREE.MeshBasicMaterial;
  ledMats: THREE.MeshBasicMaterial[];
  spin: THREE.Object3D | null;
  spinSpeed: number;
  extras: Record<string, THREE.Object3D>;
  accentCss: string;
}

const ACCENTS: Record<NodeTypeId, string> = {
  client: '#818cf8',
  cdn: '#c084fc',
  rl: '#f472b6',
  lb: '#38bdf8',
  api: '#34d399',
  redis: '#fb7185',
  kafka: '#fbbf24',
  ch: '#2dd4bf',
  cb: '#fb923c',
  db: '#7dd3fc',
  rep: '#a5d8ff',
};

const YB = -0.35;

function rbox(w: number, h: number, d: number, r = 0.04, seg = 3): RoundedBoxGeometry {
  return new RoundedBoxGeometry(w, h, d, seg, Math.max(0.004, Math.min(r, w * 0.45, h * 0.45, d * 0.45)));
}

function metal(color: THREE.ColorRepresentation, opts: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    metalness: 0.82,
    roughness: 0.27,
    envMapIntensity: 0.95,
    ...opts,
  });
}

function satin(color: THREE.ColorRepresentation, opts: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    metalness: 0.42,
    roughness: 0.42,
    envMapIntensity: 0.72,
    ...opts,
  });
}

function led(color: THREE.ColorRepresentation, opts: Partial<THREE.MeshBasicMaterialParameters> = {}): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, toneMapped: false, fog: false, ...opts });
}

function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material | THREE.Material[],
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  parent.add(mesh);
  return mesh;
}

function addPlinth(root: THREE.Group, accent: string): THREE.MeshBasicMaterial {
  const rimMat = led(accent);
  const plinthMat = metal(0x0c1630, { metalness: 0.86, roughness: 0.3, envMapIntensity: 0.8 });
  addMesh(root, rbox(1.2, 0.075, 0.54, 0.035, 4), plinthMat, 0, -0.4, 0.02);

  const accentColor = new THREE.Color(accent);
  const inlayMat = new THREE.MeshStandardMaterial({
    color: accentColor.clone().multiplyScalar(0.22),
    emissive: accentColor,
    emissiveIntensity: 0.16,
    metalness: 0.65,
    roughness: 0.34,
    envMapIntensity: 0.7,
  });
  addMesh(root, rbox(1.12, 0.016, 0.46, 0.008, 2), inlayMat, 0, -0.359, 0.02);

  // Lit front/back rails frame every bay like a studio plinth.
  addMesh(root, new THREE.BoxGeometry(1.06, 0.022, 0.022), rimMat, 0, -0.376, 0.292);
  addMesh(root, new THREE.BoxGeometry(0.42, 0.014, 0.016), rimMat, 0, -0.376, -0.252);

  const under = led(accentColor.clone().multiplyScalar(0.62));
  under.transparent = true;
  under.opacity = 0.65;
  addMesh(root, new THREE.BoxGeometry(0.96, 0.012, 0.014), under, 0, -0.444, 0.262);
  return rimMat;
}

function addPortSuggestions(root: THREE.Group, mat: THREE.Material): void {
  // Tiny docking brackets at both plinth ends signal where wires plug in.
  for (const sx of [-1, 1]) {
    addMesh(root, rbox(0.07, 0.1, 0.2, 0.02, 2), mat, sx * 0.6, -0.36, 0.14);
  }
}

export function accentForType(type: NodeTypeId): string {
  return ACCENTS[type];
}

export function buildNodeHardware(type: NodeTypeId): NodeRig {
  const root = new THREE.Group();
  const accentCss = ACCENTS[type];
  const accent = new THREE.Color(accentCss);
  const rimMat = addPlinth(root, accentCss);
  const ledMats: THREE.MeshBasicMaterial[] = [];
  const extras: Record<string, THREE.Object3D> = {};
  let spin: THREE.Object3D | null = null;
  let spinSpeed = 0;

  const addLed = (mat: THREE.MeshBasicMaterial): THREE.MeshBasicMaterial => {
    ledMats.push(mat);
    return mat;
  };

  switch (type) {
    case 'client': {
      const bodies = [satin(0x5558e8, { metalness: 0.55, roughness: 0.32 }), satin(0x7480ff, { metalness: 0.55, roughness: 0.3 }), satin(0x4448c9, { metalness: 0.55, roughness: 0.34 })];
      const heads = satin(0xcbd5ff, { metalness: 0.25, roughness: 0.34 });
      const chestMat = addLed(led(0xa5b4fc));
      addPortSuggestions(root, metal(0x1b2650, { metalness: 0.7, roughness: 0.35 }));
      const defs: Array<[number, number, number, number, number]> = [
        [-0.3, 0.03, 0.92, 0, 0.08],
        [0.0, 0.15, 1.12, 1, -0.04],
        [0.3, 0.02, 0.98, 2, -0.06],
      ];
      for (const [x, z, s, bi, rotY] of defs) {
        const fig = new THREE.Group();
        fig.position.set(x, YB, z);
        fig.rotation.y = rotY;
        fig.scale.setScalar(s);
        addMesh(fig, new THREE.CapsuleGeometry(0.098, 0.16, 8, 18), bodies[bi], 0, 0.19, 0);
        addMesh(fig, new THREE.SphereGeometry(0.086, 22, 16), heads, 0, 0.45, 0);
        addMesh(fig, new THREE.BoxGeometry(0.06, 0.024, 0.02), chestMat, 0, 0.27, 0.096);
        root.add(fig);
      }
      break;
    }

    case 'cdn': {
      addPortSuggestions(root, metal(0x1d1846, { metalness: 0.7, roughness: 0.34 }));
      const baseMat = metal(0x4c35b8);
      addMesh(root, new THREE.CylinderGeometry(0.16, 0.2, 0.07, 32), baseMat, 0, YB + 0.035, 0.03);
      addMesh(root, new THREE.CylinderGeometry(0.035, 0.055, 0.14, 16), metal(0x8b7cf6), 0, YB + 0.13, 0.03);
      const baseLed = addLed(led(0xb794ff));
      addMesh(root, new THREE.TorusGeometry(0.165, 0.014, 8, 40), baseLed, 0, YB + 0.074, 0.03, Math.PI / 2);

      const orbit = new THREE.Group();
      orbit.position.set(0, YB + 0.45, 0.03);
      const globeMat = metal(0x4a31b8, { metalness: 0.62, roughness: 0.26, envMapIntensity: 1.1 });
      addMesh(orbit, new THREE.SphereGeometry(0.235, 30, 20), globeMat);
      // Holographic latitude + longitude bands
      const bandMat = led(0xd8b4fe, { transparent: true, opacity: 0.7 });
      addMesh(orbit, new THREE.TorusGeometry(0.238, 0.008, 6, 48), bandMat, 0, 0, 0, Math.PI / 2);
      addMesh(orbit, new THREE.TorusGeometry(0.238, 0.006, 6, 48), bandMat, 0, 0, 0, 0, Math.PI / 2);
      // Edge POP satellites
      const popMat = metal(0xf97316, { metalness: 0.65, roughness: 0.3, emissive: 0x7c2d12, emissiveIntensity: 0.3 });
      const popA = addMesh(orbit, new THREE.OctahedronGeometry(0.062, 0), popMat, 0.34, 0.04, 0.06);
      const popB = addMesh(orbit, new THREE.OctahedronGeometry(0.05, 0), popMat, -0.29, -0.07, -0.14);
      popA.rotation.set(0.4, 0.5, 0.2);
      popB.rotation.set(0.2, 0.8, 0.4);
      const orbitRing = addMesh(orbit, new THREE.TorusGeometry(0.34, 0.006, 6, 60), led(0xf59e0b, { transparent: true, opacity: 0.65 }), 0, 0, 0, Math.PI / 2 - 0.35, 0.25, 0);
      orbitRing.renderOrder = 1;
      root.add(orbit);
      spin = orbit;
      spinSpeed = 0.38;
      addLed(led(0xf59e0b, { transparent: true, opacity: 0.85 }));
      break;
    }

    case 'rl': {
      const bodyMat = metal(0xa8245f, { metalness: 0.78, roughness: 0.26, envMapIntensity: 1 });
      const trimMat = metal(0xe05a94, { metalness: 0.85, roughness: 0.22 });
      addPortSuggestions(root, metal(0x33112a, { metalness: 0.7, roughness: 0.35 }));
      addMesh(root, new THREE.CylinderGeometry(0.28, 0.3, 0.065, 40), bodyMat, 0, YB + 0.033, 0.03);
      // Lower funnel narrowing to the glowing waist
      addMesh(root, new THREE.CylinderGeometry(0.13, 0.23, 0.18, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0x9c2457, metalness: 0.8, roughness: 0.24, side: THREE.DoubleSide, envMapIntensity: 1 }), 0, YB + 0.16, 0.03);
      addMesh(root, new THREE.TorusGeometry(0.132, 0.026, 10, 40), trimMat, 0, YB + 0.255, 0.03, Math.PI / 2);
      // Glowing throughput core
      const coreMat = addLed(led(0xf9a8d4));
      addMesh(root, new THREE.CylinderGeometry(0.056, 0.056, 0.32, 24), coreMat, 0, YB + 0.42, 0.03);
      addMesh(root, new THREE.TorusGeometry(0.08, 0.022, 10, 36), trimMat, 0, YB + 0.43, 0.03, Math.PI / 2);
      // Upper funnel flaring out to the cap
      addMesh(root, new THREE.CylinderGeometry(0.23, 0.13, 0.2, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0x8f1f4c, metalness: 0.8, roughness: 0.24, side: THREE.DoubleSide, envMapIntensity: 1 }), 0, YB + 0.48, 0.03);
      addMesh(root, new THREE.CylinderGeometry(0.2, 0.25, 0.055, 40), trimMat, 0, YB + 0.605, 0.03);
      addMesh(root, new THREE.CylinderGeometry(0.08, 0.08, 0.03, 28), bodyMat, 0, YB + 0.64, 0.03);
      // Guide rods around the bottleneck
      for (const sx of [-0.265, 0.265]) {
        addMesh(root, new THREE.CylinderGeometry(0.014, 0.014, 0.56, 12), trimMat, sx, YB + 0.33, 0.03);
      }
      break;
    }

    case 'lb': {
      const steel = metal(0x1f6fa8, { metalness: 0.82, roughness: 0.25, envMapIntensity: 1.05 });
      const lightSteel = metal(0x7cc7f5, { metalness: 0.85, roughness: 0.2 });
      addPortSuggestions(root, metal(0x0d233c, { metalness: 0.7, roughness: 0.34 }));
      addMesh(root, new THREE.CylinderGeometry(0.15, 0.19, 0.07, 32), steel, 0, YB + 0.035, 0.03);
      addMesh(root, new THREE.CylinderGeometry(0.045, 0.07, 0.3, 20), lightSteel, 0, YB + 0.19, 0.03);
      const hub = addMesh(root, new THREE.IcosahedronGeometry(0.17, 1), new THREE.MeshStandardMaterial({ color: 0x2b8fd4, metalness: 0.78, roughness: 0.22, flatShading: true, envMapIntensity: 1.1 }), 0, YB + 0.49, 0.03);
      hub.rotation.set(0.35, 0.5, 0.1);
      const hubLed = addLed(led(0x7dd3fc));
      addMesh(root, new THREE.OctahedronGeometry(0.06, 0), hubLed, 0, YB + 0.49, 0.18);

      const outMat = addLed(led(0x34d399));
      const targets: Array<[number, number, number]> = [
        [-0.37, 0.12, 0.11],
        [0.0, 0.1, 0.2],
        [0.37, 0.12, 0.11],
      ];
      for (const [tx, ty, tz] of targets) {
        const start = new THREE.Vector3(0, YB + 0.45, 0.05);
        const end = new THREE.Vector3(tx, YB + ty, tz);
        const ctrl = new THREE.Vector3(tx * 0.42, YB + 0.46, tz + 0.14);
        const curve = new THREE.QuadraticBezierCurve3(start, ctrl, end);
        addMesh(root, new THREE.TubeGeometry(curve, 20, 0.032, 8, false), steel);
        addMesh(root, new THREE.SphereGeometry(0.086, 22, 16), outMat, tx, YB + ty, tz);
        addMesh(root, new THREE.TorusGeometry(0.088, 0.014, 8, 24), lightSteel, tx, YB + ty, tz, 0, 0.5, 0);
      }
      // Inbound pin
      addMesh(root, new THREE.CylinderGeometry(0.05, 0.05, 0.12, 20), lightSteel, 0, YB + 0.12, 0.2, Math.PI / 2);
      break;
    }

    case 'api': {
      const darkFrame = metal(0x0c3a36, { metalness: 0.75, roughness: 0.3, envMapIntensity: 1 });
      const bezel = satin(0x06121f, { metalness: 0.45, roughness: 0.5 });
      const cap = metal(0x93a9c7, { metalness: 0.88, roughness: 0.2 });
      addPortSuggestions(root, metal(0x071f1d, { metalness: 0.7, roughness: 0.34 }));
      addMesh(root, rbox(0.44, 0.62, 0.36, 0.05, 4), darkFrame, 0, YB + 0.31, 0.02);
      addMesh(root, rbox(0.385, 0.545, 0.03, 0.02, 2), bezel, 0, YB + 0.31, 0.205);
      addMesh(root, new THREE.BoxGeometry(0.025, 0.56, 0.37), metal(0x11524b, { metalness: 0.7, roughness: 0.3 }), 0.22, YB + 0.31, 0.02);

      const slotMat = satin(0x112437, { metalness: 0.5, roughness: 0.42 });
      const slotYs = [0.18, 0.065, -0.05, -0.165];
      for (const dy of slotYs) {
        addMesh(root, rbox(0.33, 0.082, 0.035, 0.018, 2), slotMat, 0, YB + 0.31 + dy, 0.224);
        const lm = addLed(led(0x34d399));
        addMesh(root, rbox(0.255, 0.03, 0.014, 0.008, 2), lm, -0.015, YB + 0.31 + dy, 0.247);
        addMesh(root, new THREE.SphereGeometry(0.012, 10, 8), led(0x9fb3d1), 0.135, YB + 0.31 + dy, 0.246);
      }

      addMesh(root, rbox(0.47, 0.052, 0.39, 0.025, 3), cap, 0, YB + 0.646, 0.02);
      addMesh(root, new THREE.CylinderGeometry(0.115, 0.115, 0.018, 30), bezel, -0.04, YB + 0.68, 0.02);
      addMesh(root, new THREE.CylinderGeometry(0.036, 0.036, 0.026, 20), cap, -0.04, YB + 0.693, 0.02);
      addMesh(root, new THREE.CylinderGeometry(0.009, 0.009, 0.07, 10), cap, 0.165, YB + 0.702, -0.08);
      addMesh(root, new THREE.SphereGeometry(0.018, 12, 10), addLed(led(0x34d399)), 0.165, YB + 0.745, -0.08);

      // Horizontal replicas behind the primary rack (shown as copies are added)
      const miniMat = metal(0x0a2f2c, { metalness: 0.75, roughness: 0.32 });
      const miniLed = led(0x1f9f80);
      for (const key of ['miniL', 'miniR'] as const) {
        const sx = key === 'miniL' ? -1 : 1;
        const mini = new THREE.Group();
        addMesh(mini, rbox(0.16, 0.38, 0.22, 0.03, 3), miniMat, 0, 0, 0);
        addMesh(mini, rbox(0.1, 0.022, 0.014, 0.006, 2), miniLed, 0, 0.08, 0.113);
        addMesh(mini, rbox(0.1, 0.022, 0.014, 0.006, 2), miniLed, 0, 0.0, 0.113);
        addMesh(mini, rbox(0.1, 0.022, 0.014, 0.006, 2), miniLed, 0, -0.08, 0.113);
        mini.position.set(sx * 0.37, YB + 0.19, -0.1);
        mini.visible = false;
        root.add(mini);
        extras[key] = mini;
      }
      break;
    }

    case 'redis': {
      const waferMat = metal(0xa52222, { metalness: 0.68, roughness: 0.27, envMapIntensity: 1.05 });
      const waferTop = metal(0xd94a3d, { metalness: 0.72, roughness: 0.24 });
      const trimMat = metal(0x7f1d1d, { metalness: 0.8, roughness: 0.3 });
      addPortSuggestions(root, metal(0x300b0b, { metalness: 0.7, roughness: 0.35 }));
      const seamMat = addLed(led(0xff8a5c));
      const topDot = addLed(led(0xffb38a));
      const ys = [0.078, 0.268, 0.458];
      ys.forEach((cy, i) => {
        addMesh(root, rbox(0.56, 0.15, 0.4, 0.052, 4), i === 2 ? waferTop : waferMat, 0, YB + cy, 0.02);
        if (i < 2) addMesh(root, rbox(0.4, 0.03, 0.3, 0.016, 2), seamMat, 0, YB + cy + 0.095, 0.02);
        // Vent slots on the front edge
        addMesh(root, rbox(0.24, 0.022, 0.018, 0.008, 2), trimMat, 0, YB + cy + 0.035, 0.222);
      });
      addMesh(root, rbox(0.44, 0.03, 0.3, 0.014, 3), trimMat, 0, YB + 0.548, 0.02);
      for (const dx of [-0.12, -0.04, 0.04, 0.12]) {
        addMesh(root, rbox(0.036, 0.036, 0.02, 0.012, 2), topDot, dx, YB + 0.52, 0.205);
      }
      addMesh(root, new THREE.CylinderGeometry(0.055, 0.055, 0.02, 24), trimMat, 0, YB + 0.565, 0.0);
      addMesh(root, new THREE.CylinderGeometry(0.028, 0.028, 0.026, 20), topDot, 0, YB + 0.572, 0.0);
      break;
    }

    case 'kafka': {
      const trayMat = metal(0x3b2a12, { metalness: 0.78, roughness: 0.3 });
      const slabMats = [
        metal(0xb8730f, { metalness: 0.7, roughness: 0.28 }),
        metal(0xd98a1a, { metalness: 0.72, roughness: 0.26 }),
        metal(0xa2630c, { metalness: 0.7, roughness: 0.3 }),
        metal(0xe09a2b, { metalness: 0.72, roughness: 0.25 }),
      ];
      const trimMat = metal(0x6b3f09, { metalness: 0.75, roughness: 0.3 });
      addPortSuggestions(root, metal(0x241809, { metalness: 0.7, roughness: 0.35 }));
      addMesh(root, rbox(0.84, 0.06, 0.38, 0.025, 3), trayMat, 0, YB + 0.03, 0.04);
      const rail = addLed(led(0xffc14d));
      addMesh(root, new THREE.BoxGeometry(0.7, 0.022, 0.022), rail, 0, YB + 0.066, 0.233);

      const xs = [-0.285, -0.095, 0.095, 0.285];
      const hs = [0.36, 0.44, 0.4, 0.47];
      xs.forEach((x, i) => {
        const h = hs[i];
        addMesh(root, rbox(0.13, h, 0.27, 0.038, 4), slabMats[i], x, YB + 0.06 + h / 2, 0.04);
        addMesh(root, new THREE.BoxGeometry(0.07, 0.03, 0.02), trimMat, x, YB + 0.06 + h - 0.07, 0.03);
        addMesh(root, new THREE.BoxGeometry(0.05, 0.05, 0.016), addLed(led(0xffd166)), x, YB + 0.06 + h - 0.13, 0.19);
      });
      addMesh(root, new THREE.BoxGeometry(0.84, 0.035, 0.06), trimMat, 0, YB + 0.035, 0.235);
      break;
    }

    case 'ch': {
      const ringMat = metal(0x0f8a80, { metalness: 0.8, roughness: 0.25, envMapIntensity: 1.05 });
      const lightRing = metal(0x7ff0e2, { metalness: 0.82, roughness: 0.22 });
      addPortSuggestions(root, metal(0x062c2c, { metalness: 0.7, roughness: 0.34 }));
      addMesh(root, new THREE.CylinderGeometry(0.15, 0.19, 0.065, 32), ringMat, 0, YB + 0.033, 0.03);
      addMesh(root, new THREE.CylinderGeometry(0.05, 0.08, 0.1, 20), lightRing, 0, YB + 0.105, 0.03);
      addMesh(root, new THREE.TorusGeometry(0.155, 0.014, 8, 40), addLed(led(0x5eead4)), 0, YB + 0.07, 0.03, Math.PI / 2);

      const orbit = new THREE.Group();
      orbit.position.set(0, YB + 0.47, 0.03);
      addMesh(orbit, new THREE.TorusGeometry(0.32, 0.052, 14, 56), ringMat);
      addMesh(orbit, new THREE.TorusGeometry(0.32, 0.018, 8, 56), lightRing, 0, 0, 0.03);
      // Virtual nodes on the ring
      const nodeLed = addLed(led(0x99f6e4));
      const nodeSteel = metal(0xe2e8f0, { metalness: 0.85, roughness: 0.2 });
      const count = 5;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + Math.PI / 2;
        const vx = Math.cos(a) * 0.32;
        const vy = Math.sin(a) * 0.32;
        addMesh(orbit, new THREE.SphereGeometry(0.06, 20, 16), i % 2 === 0 ? nodeLed : nodeSteel, vx, vy, 0.04);
      }
      // Hash key in the middle
      const keyMesh = addMesh(orbit, new THREE.BoxGeometry(0.15, 0.15, 0.15, 2, 2, 2), metal(0x134e4a, { metalness: 0.8, roughness: 0.22 }), 0, 0, 0.02);
      keyMesh.rotation.set(0.62, 0.62, 0);
      addMesh(orbit, new THREE.OctahedronGeometry(0.04, 0), addLed(led(0xa7f3eb)), 0, 0, 0.12);
      root.add(orbit);
      spin = orbit;
      spinSpeed = 0.5;
      break;
    }

    case 'cb': {
      const copper = metal(0xb45309, { metalness: 0.82, roughness: 0.26, envMapIntensity: 1.05 });
      const copperLight = metal(0xf0a04b, { metalness: 0.86, roughness: 0.22 });
      const ceramic = satin(0x1c2436, { metalness: 0.3, roughness: 0.5 });
      addPortSuggestions(root, metal(0x2b1606, { metalness: 0.7, roughness: 0.35 }));
      addMesh(root, rbox(0.82, 0.055, 0.32, 0.02, 3), metal(0x1a1f2d, { metalness: 0.72, roughness: 0.32 }), 0, YB + 0.028, 0.04);
      const arcMat = addLed(led(0xffb454));
      for (const sx of [-0.26, 0.26]) {
        addMesh(root, rbox(0.25, 0.47, 0.29, 0.05, 4), copper, sx, YB + 0.29, 0.04);
        addMesh(root, rbox(0.27, 0.055, 0.31, 0.022, 3), copperLight, sx, YB + 0.55, 0.04);
        addMesh(root, new THREE.CylinderGeometry(0.042, 0.042, 0.05, 20), copperLight, sx, YB + 0.23, 0.195, Math.PI / 2);
        addMesh(root, new THREE.CylinderGeometry(0.046, 0.046, 0.032, 24), ceramic, sx, YB + 0.33, 0.185, Math.PI / 2);
        addMesh(root, new THREE.BoxGeometry(0.15, 0.026, 0.016), led(0xffe2b8), sx, YB + 0.43, 0.187);
      }
      // Central insulator + glowing bridge blade (lifts visually when idle, glows by health)
      addMesh(root, new THREE.CylinderGeometry(0.05, 0.065, 0.2, 20), ceramic, 0.0, YB + 0.13, 0.08);
      addMesh(root, new THREE.TorusGeometry(0.062, 0.016, 8, 24), ceramic, 0.0, YB + 0.19, 0.08, Math.PI / 2);
      const blade = addMesh(root, rbox(0.34, 0.075, 0.1, 0.03, 3), arcMat, 0.02, YB + 0.42, 0.14, 0, 0, 0.16);
      blade.renderOrder = 2;
      addMesh(root, new THREE.SphereGeometry(0.05, 16, 12), arcMat, -0.02, YB + 0.31, 0.14);
      break;
    }

    case 'db': {
      const bodyMat = metal(0x27588f, { metalness: 0.82, roughness: 0.24, envMapIntensity: 1.08 });
      const topMat = metal(0x7db2e8, { metalness: 0.86, roughness: 0.2 });
      const trimMat = metal(0x16324f, { metalness: 0.82, roughness: 0.28 });
      addPortSuggestions(root, metal(0x0b1a2e, { metalness: 0.7, roughness: 0.34 }));
      const bandMat = addLed(led(0x7dd3fc));
      const coreMat = addLed(led(0xbae6fd));
      const makeStack = (x: number, z: number, r: number, h: number, ys: number[], mats: THREE.Material[], band: THREE.Material, cap: THREE.Material) => {
        ys.forEach(cy => {
          const geo = new THREE.CylinderGeometry(r, r, h, 44, 1, false);
          addMesh(root, geo, mats, x, YB + cy, z);
        });
        ys.slice(0, -1).forEach((cy, i) => {
          const ny = ys[i + 1];
          const gapY = (cy + ny) / 2;
          addMesh(root, new THREE.TorusGeometry(r + 0.004, 0.011, 8, 48), band, x, YB + gapY, z, Math.PI / 2);
        });
        const topY = ys[ys.length - 1] + h / 2;
        addMesh(root, new THREE.CylinderGeometry(r * 0.82, r * 0.82, 0.028, 40), cap, x, YB + topY + 0.014, z);
        return topY;
      };
      const topY = makeStack(0, 0.04, 0.255, 0.155, [0.078, 0.258, 0.438], [bodyMat, topMat, trimMat], bandMat, topMat);
      addMesh(root, new THREE.CylinderGeometry(0.075, 0.085, 0.03, 28), trimMat, 0, YB + topY + 0.04, 0.04);
      addMesh(root, new THREE.CylinderGeometry(0.045, 0.045, 0.034, 24), coreMat, 0, YB + topY + 0.048, 0.04);

      const rep = new THREE.Group();
      const repMats = [metal(0x4d7fb5, { metalness: 0.8, roughness: 0.26 }), metal(0xa5c8ee, { metalness: 0.84, roughness: 0.22 }), trimMat];
      [0.06, 0.2].forEach(cy => addMesh(rep, new THREE.CylinderGeometry(0.165, 0.165, 0.12, 36), repMats, 0, cy, 0));
      addMesh(rep, new THREE.TorusGeometry(0.168, 0.01, 8, 36), bandMat, 0, 0.13, 0, Math.PI / 2);
      addMesh(rep, new THREE.CylinderGeometry(0.115, 0.115, 0.025, 32), repMats[1], 0, 0.272, 0);
      rep.position.set(0.37, YB, -0.06);
      rep.visible = false;
      root.add(rep);
      extras.rep = rep;
      break;
    }

    case 'rep': {
      const bodyMat = metal(0x3f6ea3, { metalness: 0.82, roughness: 0.25, envMapIntensity: 1.05 });
      const topMat = metal(0x9cc4ee, { metalness: 0.86, roughness: 0.2 });
      const trimMat = metal(0x1b3757, { metalness: 0.8, roughness: 0.28 });
      addPortSuggestions(root, metal(0x0c1c30, { metalness: 0.7, roughness: 0.34 }));
      const bandMat = addLed(led(0xa5d8ff));
      const bridgeMat = addLed(led(0xbae6fd));
      const stacks: Array<[number, number, number]> = [
        [-0.21, 0.06, 1],
        [0.21, -0.02, 0.94],
      ];
      for (const [x, z, s] of stacks) {
        const r = 0.185 * s;
        const ys = [0.075, 0.235, 0.395];
        ys.forEach(cy => addMesh(root, new THREE.CylinderGeometry(r, r, 0.135 * s, 40), [bodyMat, topMat, trimMat], x, YB + cy * s, z));
        [0.155, 0.315].forEach(gy => addMesh(root, new THREE.TorusGeometry(r + 0.004, 0.01, 8, 40), bandMat, x, YB + gy * s, z, Math.PI / 2));
        addMesh(root, new THREE.CylinderGeometry(r * 0.82, r * 0.82, 0.026, 36), topMat, x, YB + 0.475 * s, z);
      }
      // Sync bridge between replicas
      addMesh(root, rbox(0.24, 0.05, 0.07, 0.02, 2), trimMat, 0, YB + 0.47, 0.05);
      addMesh(root, rbox(0.16, 0.026, 0.03, 0.012, 2), bridgeMat, 0, YB + 0.47, 0.092);
      addMesh(root, new THREE.BoxGeometry(0.13, 0.04, 0.05), bridgeMat, 0, YB + 0.585, 0.03);
      break;
    }
  }

  // Small dock feet under the rim glow
  addMesh(root, new THREE.BoxGeometry(0.1, 0.012, 0.1), metal(0x0a1224, { metalness: 0.8, roughness: 0.35 }), -0.48, -0.446, 0.22);
  addMesh(root, new THREE.BoxGeometry(0.1, 0.012, 0.1), metal(0x0a1224, { metalness: 0.8, roughness: 0.35 }), 0.48, -0.446, 0.22);

  return { root, rimMat, ledMats, spin, spinSpeed, extras, accentCss };
}
