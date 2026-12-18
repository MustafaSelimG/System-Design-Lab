import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { makeFabricTexture, makeHairTexture, makeHoodiePatchTexture } from './room-textures.ts';

export interface CharacterInput {
  run: boolean;
  rps: number;
  succ: number;
  pointerX: number;
  pointerY: number;
  pointerActive: boolean;
  focus: boolean;
}

interface ArmRig {
  side: -1 | 1;
  shoulder: THREE.Mesh;
  upper: THREE.Mesh;
  elbow: THREE.Mesh;
  fore: THREE.Mesh;
  cuff: THREE.Mesh;
  hand: THREE.Group;
  fingers: THREE.Group[];
  restBends: number[];
  fingerTap: number[];
}

interface HandState {
  nextTap: number;
  tapT: number;
  tapDur: number;
  tapFinger: number;
  strength: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const TORSO_LEAN = -0.17;
const HIP_Y = 0.58;
const UPPER_LEN = 0.3;
const FORE_LEN = 0.285;
const WRIST_L = new THREE.Vector3(-0.095, 0.845, -0.4);
const WRIST_R_KEYS = new THREE.Vector3(0.155, 0.845, -0.42);
const WRIST_R_MOUSE = new THREE.Vector3(0.385, 0.85, -0.43);
const CELEB_TARGET = new THREE.Vector3(0.29, 1.34, -0.16);

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

function orientSegment(obj: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, tmp: THREE.Vector3): void {
  tmp.copy(b).sub(a);
  const len = Math.max(0.0001, tmp.length());
  obj.position.copy(a).addScaledVector(tmp, 0.5);
  obj.quaternion.setFromUnitVectors(UP, tmp.multiplyScalar(1 / len));
  obj.scale.set(1, len, 1);
}

function solveTwoBone(
  shoulder: THREE.Vector3,
  target: THREE.Vector3,
  l1: number,
  l2: number,
  poleDir: THREE.Vector3,
  outElbow: THREE.Vector3,
  tmpDir: THREE.Vector3,
  tmpProj: THREE.Vector3
): void {
  tmpDir.copy(target).sub(shoulder);
  const raw = tmpDir.length();
  const d = clamp(raw, Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.012);
  tmpDir.multiplyScalar(1 / Math.max(0.0001, raw));
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  tmpProj.copy(poleDir).addScaledVector(tmpDir, -poleDir.dot(tmpDir));
  if (tmpProj.lengthSq() < 1e-5) tmpProj.set(0, -1, 0);
  tmpProj.normalize();
  outElbow.copy(shoulder).addScaledVector(tmpDir, a).addScaledVector(tmpProj, h);
}

export class SeatedCharacter {
  readonly root = new THREE.Group();
  /** Optional callback fired whenever a finger taps a key ("L" or "R"). */
  onTap: ((side: 'L' | 'R') => void) | null = null;

  private readonly torsoPivot = new THREE.Group();
  private readonly neckPivot = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly arms: ArmRig[] = [];
  private readonly handStates: [HandState, HandState] = [
    { nextTap: 0, tapT: 9, tapDur: 0.12, tapFinger: 0, strength: 1 },
    { nextTap: 0.05, tapT: 9, tapDur: 0.12, tapFinger: 1, strength: 1 },
  ];
  private readonly ledMats: THREE.MeshBasicMaterial[] = [];
  private readonly hairTips: THREE.Mesh[] = [];

  // animation state
  private lean = TORSO_LEAN;
  private leanVel = 0;
  private lookYaw = 0;
  private lookPitch = 0;
  private mouseBlend = 0;
  private celebrate = 0;
  private crash = 0;
  private nod = 0;
  private time = 0;
  private rngState = 1337;
  private lastScratch = 0;

  // temporaries
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpC = new THREE.Vector3();
  private readonly tmpD = new THREE.Vector3();
  private readonly tmpE = new THREE.Vector3();
  private readonly shoulderL = new THREE.Vector3();
  private readonly shoulderR = new THREE.Vector3();
  private readonly elbow = new THREE.Vector3();
  private readonly wrist = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();

  constructor() {
    this.root.name = 'seatedPlayer';
    this.buildBody();
    this.buildHead();
    this.buildArms();
    this.root.traverse(o => {
      if ((o as THREE.Mesh).isMesh) {
        const m = o as THREE.Mesh;
        if (m.material && !(m.material as THREE.MeshBasicMaterial).transparent) {
          m.castShadow = true;
          m.receiveShadow = true;
        }
      }
    });
  }

  private rand(): number {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  private buildBody(): void {
    const fabric = makeFabricTexture(7);
    fabric.wrapS = fabric.wrapT = THREE.RepeatWrapping;
    fabric.repeat.set(2, 2);
    const hoodieMat = new THREE.MeshPhysicalMaterial({
      color: 0x8f3d2b,
      roughness: 0.9,
      sheen: 1,
      sheenColor: new THREE.Color(0xffb890),
      sheenRoughness: 0.62,
      map: fabric,
      envMapIntensity: 0.35,
    });
    const hoodieDarkMat = new THREE.MeshPhysicalMaterial({
      color: 0x65291b,
      roughness: 0.94,
      sheen: 0.8,
      sheenColor: new THREE.Color(0xff9d7a),
      sheenRoughness: 0.7,
      map: fabric,
      envMapIntensity: 0.3,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: 0x1c222f,
      roughness: 0.88,
      map: fabric,
      envMapIntensity: 0.3,
    });
    const skinMat = new THREE.MeshPhysicalMaterial({
      color: 0xb98268,
      roughness: 0.55,
      sheen: 0.35,
      sheenColor: new THREE.Color(0xffcbb2),
      sheenRoughness: 0.5,
      envMapIntensity: 0.45,
    });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0xe8e1d3, roughness: 0.72, envMapIntensity: 0.4 });
    const soleMat = new THREE.MeshStandardMaterial({ color: 0xcfc7b8, roughness: 0.8 });

    // ---- Seated legs (static) ------------------------------------------------
    const legs = new THREE.Group();
    for (const side of [-1, 1] as const) {
      const hip = new THREE.Vector3(side * 0.095, 0.545, 0.0);
      const knee = new THREE.Vector3(side * 0.105, 0.525, -0.34);
      const ankle = new THREE.Vector3(side * 0.105, 0.11, -0.3);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 1, 18, 4), pantsMat);
      orientSegment(thigh, hip, knee, this.tmpA);
      legs.add(thigh);
      const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.068, 18, 14), pantsMat);
      kneeCap.position.copy(knee);
      legs.add(kneeCap);
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.062, 1, 16, 4), pantsMat);
      orientSegment(shin, knee, ankle, this.tmpA);
      legs.add(shin);
      const shoe = new THREE.Mesh(new RoundedBoxGeometry(0.094, 0.078, 0.238, 4, 0.032), shoeMat);
      shoe.position.set(ankle.x, 0.058, -0.355);
      legs.add(shoe);
      const sole = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.028, 0.246, 3, 0.012), soleMat);
      sole.position.set(ankle.x, 0.022, -0.357);
      legs.add(sole);
      // sock cuff
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.053, 0.055, 14), new THREE.MeshStandardMaterial({ color: 0xd8cfbf, roughness: 0.85 }));
      cuff.position.set(ankle.x, 0.135, -0.302);
      legs.add(cuff);
    }
    // pelvis
    const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.16, 26, 18), pantsMat);
    pelvis.scale.set(1.08, 0.62, 0.92);
    pelvis.position.set(0, 0.555, 0.03);
    legs.add(pelvis);
    this.root.add(legs);

    // ---- Torso ----------------------------------------------------------------
    this.torsoPivot.position.set(0, HIP_Y, 0);
    this.torsoPivot.rotation.x = TORSO_LEAN;
    this.root.add(this.torsoPivot);

    const profile: Array<[number, number]> = [
      [0.02, -0.055],
      [0.115, -0.05],
      [0.148, -0.02],
      [0.158, 0.03],
      [0.148, 0.095],
      [0.141, 0.155],
      [0.152, 0.225],
      [0.17, 0.3],
      [0.177, 0.355],
      [0.158, 0.402],
      [0.118, 0.435],
      [0.08, 0.455],
      [0.05, 0.468],
      [0.016, 0.475],
    ];
    const torsoGeo = new THREE.LatheGeometry(
      profile.map(([r, y]) => new THREE.Vector2(r, y)),
      30
    );
    torsoGeo.scale(1, 1, 0.74);
    const torso = new THREE.Mesh(torsoGeo, hoodieMat);
    this.torsoPivot.add(torso);

    // ribbed hem
    const hem = new THREE.Mesh(new THREE.TorusGeometry(0.148, 0.017, 10, 34), hoodieDarkMat);
    hem.rotation.x = Math.PI / 2;
    hem.scale.set(1, 1, 0.74);
    hem.position.set(0, 0.022, 0);
    this.torsoPivot.add(hem);

    // folded hood resting on the upper back
    const hood = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.085, 0.06, 5, 0.03), hoodieMat);
    hood.position.set(0, 0.405, 0.105);
    hood.rotation.x = -0.22;
    this.torsoPivot.add(hood);
    const hoodFold = new THREE.Mesh(new RoundedBoxGeometry(0.17, 0.04, 0.045, 4, 0.018), hoodieDarkMat);
    hoodFold.position.set(0, 0.446, 0.09);
    hoodFold.rotation.x = -0.34;
    this.torsoPivot.add(hoodFold);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.022, 10, 28), hoodieDarkMat);
    collar.rotation.x = Math.PI / 2;
    collar.scale.set(1, 1, 0.92);
    collar.position.set(0, 0.462, 0.008);
    this.torsoPivot.add(collar);

    // embroidered back patch
    const patchMat = new THREE.MeshStandardMaterial({
      map: makeHoodiePatchTexture(),
      transparent: true,
      roughness: 0.85,
      metalness: 0,
      envMapIntensity: 0.2,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(0.092, 0.046), patchMat);
    patch.position.set(0, 0.305, 0.1275);
    patch.castShadow = false;
    this.torsoPivot.add(patch);

    // side seam suggestion
    for (const side of [-1, 1] as const) {
      const seamCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.127, 0.06, 0.075),
        new THREE.Vector3(side * 0.15, 0.16, 0.065),
        new THREE.Vector3(side * 0.168, 0.28, 0.052),
        new THREE.Vector3(side * 0.152, 0.38, 0.04),
      ]);
      const seam = new THREE.Mesh(new THREE.TubeGeometry(seamCurve, 16, 0.0035, 5), hoodieDarkMat);
      this.torsoPivot.add(seam);
    }

    // neck base
    this.neckPivot.position.set(0, 0.452, 0.0);
    this.torsoPivot.add(this.neckPivot);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.056, 0.105, 18), skinMat);
    neck.position.set(0, 0.045, -0.006);
    this.neckPivot.add(neck);
  }

  private buildHead(): void {
    const skinMat = new THREE.MeshPhysicalMaterial({
      color: 0xb98268,
      roughness: 0.54,
      sheen: 0.32,
      sheenColor: new THREE.Color(0xffcbb2),
      sheenRoughness: 0.5,
      envMapIntensity: 0.45,
    });
    const hairTex = makeHairTexture();
    hairTex.colorSpace = THREE.NoColorSpace;
    const hairMat = new THREE.MeshPhysicalMaterial({
      color: 0x2a1c17,
      roughness: 0.58,
      clearcoat: 0.16,
      clearcoatRoughness: 0.55,
      envMapIntensity: 0.5,
      bumpMap: hairTex,
      bumpScale: 0.006,
      side: THREE.DoubleSide,
    });
    const hpMat = new THREE.MeshStandardMaterial({ color: 0x15171e, roughness: 0.36, metalness: 0.35, envMapIntensity: 0.7 });
    const hpSoftMat = new THREE.MeshStandardMaterial({ color: 0x0f1116, roughness: 0.82, metalness: 0.02, envMapIntensity: 0.25 });
    const hpAccentMat = new THREE.MeshStandardMaterial({ color: 0xd9c8b3, roughness: 0.38, metalness: 0.25, envMapIntensity: 0.6 });

    this.neckPivot.add(this.headGroup);
    this.headGroup.position.set(0, 0.172, -0.012);

    // skull
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.103, 30, 24), skinMat);
    skull.scale.set(0.9, 1.07, 0.97);
    skull.position.set(0, 0, -0.002);
    this.headGroup.add(skull);

    // jaw / face mass (protrudes through the hair opening in front)
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.092, 26, 20), skinMat);
    face.scale.set(0.8, 0.98, 0.72);
    face.position.set(0, -0.024, -0.05);
    this.headGroup.add(face);
    const nose = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.018, 4, 8), skinMat);
    nose.position.set(0, -0.022, -0.114);
    nose.rotation.x = -0.25;
    this.headGroup.add(nose);
    // subtle ears (mostly under the cups)
    for (const side of [-1, 1] as const) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), skinMat);
      ear.scale.set(0.45, 1, 0.75);
      ear.position.set(side * 0.09, -0.012, 0.0);
      this.headGroup.add(ear);
    }

    // hair helmet (covers crown, back and sides)
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.113, 34, 26), hairMat);
    hairCap.scale.set(0.96, 1.0, 0.96);
    hairCap.position.set(0, 0.012, 0.014);
    this.headGroup.add(hairCap);

    // bangs sweeping across the forehead from a side part
    const bangCurves = [
      [
        new THREE.Vector3(-0.025, 0.104, -0.062),
        new THREE.Vector3(-0.062, 0.072, -0.09),
        new THREE.Vector3(-0.088, 0.02, -0.074),
      ],
      [
        new THREE.Vector3(-0.02, 0.104, -0.062),
        new THREE.Vector3(0.03, 0.085, -0.094),
        new THREE.Vector3(0.074, 0.045, -0.078),
        new THREE.Vector3(0.092, 0.0, -0.05),
      ],
      [
        new THREE.Vector3(0.0, 0.108, -0.052),
        new THREE.Vector3(0.055, 0.09, -0.078),
        new THREE.Vector3(0.096, 0.025, -0.044),
      ],
    ];
    for (const pts of bangCurves) {
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.019, 8, false),
        hairMat
      );
      this.headGroup.add(tube);
    }

    // shoulder-length hair: a smooth lathe shell that wraps the back and sides
    // of the head, leaving the face open at the front
    const hairProfile: Array<[number, number]> = [
      [0.012, 0.132],
      [0.052, 0.124],
      [0.086, 0.101],
      [0.109, 0.068],
      [0.124, 0.02],
      [0.133, -0.03],
      [0.138, -0.08],
      [0.14, -0.12],
      [0.132, -0.155],
      [0.118, -0.172],
    ];
    const shellGeo = new THREE.LatheGeometry(
      hairProfile.map(([r, y]) => new THREE.Vector2(r, y)),
      48,
      Math.PI * 1.16,
      Math.PI * 1.68
    );
    shellGeo.translate(0, 0, 0.01);
    // scallop the shell into soft locks and give the hem a loose wave
    const shellPos = shellGeo.attributes.position;
    for (let i = 0; i < shellPos.count; i++) {
      const x = shellPos.getX(i);
      const y = shellPos.getY(i);
      const z = shellPos.getZ(i);
      const ang = Math.atan2(x, z);
      const ridge = clamp((0.02 - y) / 0.09, 0, 1);
      const radial = 1 + 0.042 * Math.sin(ang * 9 + 0.45) * ridge;
      const t = clamp((-y - 0.09) / 0.08, 0, 1);
      const wave = Math.sin(ang * 7 + 0.7) * 0.02 + Math.sin(ang * 3.1 + 1.9) * 0.009;
      shellPos.setX(i, x * radial);
      shellPos.setZ(i, z * radial);
      shellPos.setY(i, y + wave * t);
    }
    shellGeo.computeVertexNormals();
    const curtain = new THREE.Mesh(shellGeo, hairMat);
    this.headGroup.add(curtain);

    // face-framing side locks
    for (const side of [-1, 1] as const) {
      const pts = [
        new THREE.Vector3(side * 0.084, 0.045, -0.026),
        new THREE.Vector3(side * 0.106, -0.03, -0.008),
        new THREE.Vector3(side * 0.108, -0.12, 0.012),
        new THREE.Vector3(side * 0.094, -0.185, 0.02),
      ];
      const lock = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.0115, 6, false),
        hairMat
      );
      this.headGroup.add(lock);
      const lockTip = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 8, 6), hairMat);
      lockTip.position.copy(pts[pts.length - 1]);
      this.headGroup.add(lockTip);
    }

    // ---- Headphones -----------------------------------------------------------
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.136, 0.011, 10, 48, Math.PI), hpMat);
    band.position.set(0, 0.006, 0.014);
    this.headGroup.add(band);
    const bandPad = new THREE.Mesh(new RoundedBoxGeometry(0.09, 0.026, 0.052, 4, 0.012), hpSoftMat);
    bandPad.position.set(0, 0.138, 0.014);
    this.headGroup.add(bandPad);
    const bandAccentL = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.011, 0.018), hpAccentMat);
    bandAccentL.position.set(-0.065, 0.116, 0.014);
    bandAccentL.rotation.z = 0.52;
    this.headGroup.add(bandAccentL);
    const bandAccentR = bandAccentL.clone();
    bandAccentR.position.x = 0.065;
    bandAccentR.rotation.z = -0.52;
    this.headGroup.add(bandAccentR);

    for (const side of [-1, 1] as const) {
      const cup = new THREE.Group();
      cup.position.set(side * 0.133, -0.012, 0.006);
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.032, 28), hpMat);
      shell.rotation.z = Math.PI / 2;
      cup.add(shell);
      const outerDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.042, 0.007, 28), hpSoftMat);
      outerDisc.rotation.z = Math.PI / 2;
      outerDisc.position.x = side * 0.018;
      cup.add(outerDisc);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x7fdcff, toneMapped: false });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0036, 8, 32), ringMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.x = side * 0.022;
      cup.add(ring);
      this.ledMats.push(ringMat);
      const centerDot = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.009, 16), hpAccentMat);
      centerDot.rotation.z = Math.PI / 2;
      centerDot.position.x = side * 0.023;
      cup.add(centerDot);
      const yoke = new THREE.Mesh(new RoundedBoxGeometry(0.02, 0.08, 0.026, 3, 0.009), hpMat);
      yoke.position.set(side * 0.004, 0.056, 0);
      yoke.rotation.z = side * 0.22;
      cup.add(yoke);
      const cushion = new THREE.Mesh(new THREE.TorusGeometry(0.041, 0.014, 10, 26), hpSoftMat);
      cushion.rotation.y = Math.PI / 2;
      cushion.position.x = -side * 0.016;
      cup.add(cushion);
      this.headGroup.add(cup);
    }
  }

  private buildArms(): void {
    const fabric = makeFabricTexture(7);
    fabric.wrapS = fabric.wrapT = THREE.RepeatWrapping;
    fabric.repeat.set(2, 2);
    const hoodieMat = new THREE.MeshPhysicalMaterial({
      color: 0x8f3d2b,
      roughness: 0.9,
      sheen: 1,
      sheenColor: new THREE.Color(0xffb890),
      sheenRoughness: 0.62,
      map: fabric,
      envMapIntensity: 0.35,
    });
    const hoodieDarkMat = new THREE.MeshPhysicalMaterial({
      color: 0x65291b,
      roughness: 0.94,
      sheen: 0.8,
      sheenColor: new THREE.Color(0xff9d7a),
      sheenRoughness: 0.7,
      map: fabric,
      envMapIntensity: 0.3,
    });
    const skinMat = new THREE.MeshPhysicalMaterial({
      color: 0xb98268,
      roughness: 0.55,
      sheen: 0.3,
      sheenColor: new THREE.Color(0xffcbb2),
      sheenRoughness: 0.5,
      envMapIntensity: 0.45,
    });

    for (const side of [-1, 1] as const) {
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.056, 20, 16), hoodieMat);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.054, 1, 20, 5), hoodieMat);
      const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.046, 18, 14), hoodieMat);
      const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.045, 1, 20, 5), hoodieMat);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.037, 1, 18, 2), hoodieDarkMat);
      this.root.add(shoulder, upper, elbow, fore, cuff);

      const hand = new THREE.Group();
      const palm = new THREE.Mesh(new RoundedBoxGeometry(0.076, 0.03, 0.088, 4, 0.014), skinMat);
      palm.position.set(0, -0.002, -0.046);
      hand.add(palm);
      const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), skinMat);
      knuckle.position.set(side * -0.036, -0.004, -0.035);
      knuckle.scale.set(1, 0.75, 1.4);
      hand.add(knuckle);
      // fingers
      const fingers: THREE.Group[] = [];
      const fx = [-0.028, -0.0095, 0.0095, 0.028];
      fx.forEach((x, idx) => {
        const fg = new THREE.Group();
        fg.position.set(x, -0.004, -0.084);
        const len = idx === 0 ? 0.036 : idx === 3 ? 0.044 : 0.048;
        const seg = new THREE.Mesh(new THREE.CapsuleGeometry(0.0082, len - 0.016, 4, 8), skinMat);
        seg.rotation.x = Math.PI / 2;
        seg.position.z = -len / 2;
        fg.add(seg);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.0082, 8, 6), skinMat);
        tip.position.z = -len;
        fg.add(tip);
        hand.add(fg);
        fingers.push(fg);
      });
      // thumb
      const thumbGroup = new THREE.Group();
      thumbGroup.position.set(side * -0.038, -0.006, -0.034);
      thumbGroup.rotation.y = side * -0.62;
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0095, 0.03, 4, 8), skinMat);
      thumb.rotation.x = Math.PI / 2;
      thumb.position.z = -0.022;
      thumbGroup.add(thumb);
      hand.add(thumbGroup);
      hand.traverse(o => {
        if ((o as THREE.Mesh).isMesh) {
          (o as THREE.Mesh).castShadow = true;
          (o as THREE.Mesh).receiveShadow = true;
        }
      });
      this.root.add(hand);

      this.arms.push({
        side,
        shoulder,
        upper,
        elbow,
        fore,
        cuff,
        hand,
        fingers,
        restBends: [-0.16, -0.22, -0.24, -0.2],
        fingerTap: [0, 0, 0, 0],
      });
    }
  }

  trigger(name: string): void {
    if (name === 'win') {
      this.celebrate = 1.9;
      this.nod = Math.max(this.nod, 0.6);
    } else if (name === 'crash' || name === 'lose') {
      this.crash = name === 'crash' ? 1.9 : 1.1;
    } else if (name === 'place' || name === 'link') {
      this.nod = 0.45;
    }
  }

  update(dt: number, nowSec: number, st: CharacterInput): void {
    this.time = nowSec;
    this.celebrate = Math.max(0, this.celebrate - dt);
    this.crash = Math.max(0, this.crash - dt);
    this.nod = Math.max(0, this.nod - dt * 1.7);

    const celebratePulse = this.celebrate > 0 ? Math.sin(clamp(this.celebrate / 1.9, 0, 1) * Math.PI) : 0;
    const crashPulse = this.crash > 0 ? Math.sin(clamp(this.crash / 1.9, 0, 1) * Math.PI) : 0;

    // ---- posture -------------------------------------------------------------
    const baseLean = TORSO_LEAN + (st.run ? -0.036 : 0.018) + (st.focus ? -0.035 : 0);
    const leanTarget = baseLean - 0.17 * crashPulse + 0.15 * celebratePulse;
    this.lean = lerp(this.lean, leanTarget, 1 - Math.exp(-dt * 7));
    const breathe = Math.sin(nowSec * 1.45) * 0.5 + Math.sin(nowSec * 0.63 + 1.2) * 0.5;
    this.torsoPivot.rotation.x = this.lean;
    this.torsoPivot.rotation.z = Math.sin(nowSec * 0.42) * 0.012 + st.pointerX * -0.02;
    this.torsoPivot.position.y = HIP_Y + 0.0028 * breathe - 0.004 * crashPulse;
    // subtle extra forward/back drift on the chest
    this.torsoPivot.position.z = -0.004 * celebratePulse + 0.006 * crashPulse;

    // ---- head look -----------------------------------------------------------
    const lookYawT = st.pointerActive
      ? -st.pointerX * 0.13
      : Math.sin(nowSec * 0.33) * 0.035 + (st.run ? 0 : Math.sin(nowSec * 0.7) * 0.03);
    const lookPitchT = -0.025 - (st.pointerActive ? st.pointerY * 0.05 : 0) + 0.1 * celebratePulse - 0.24 * crashPulse;
    const lk = 1 - Math.exp(-dt * 6.5);
    this.lookYaw = lerp(this.lookYaw, lookYawT, lk);
    this.lookPitch = lerp(this.lookPitch, lookPitchT, lk);
    const counter = -(this.lean - TORSO_LEAN) * 0.62;
    this.neckPivot.rotation.y = this.lookYaw;
    this.headGroup.rotation.x = this.lookPitch + counter + Math.sin(nowSec * 0.8) * 0.008 + this.nod * 0.06;
    this.headGroup.rotation.y = Math.sin(nowSec * 0.37 + 0.6) * 0.015 + this.lookYaw * 0.22;
    this.neckPivot.rotation.x = counter * 0.3;

    // headphones LED breath
    const ledPulse = 0.75 + 0.2 * Math.sin(nowSec * 1.8) + 0.18 * celebratePulse;
    for (const m of this.ledMats) {
      m.color.setRGB(0.05 + 0.16 * ledPulse, 0.38 + 0.34 * ledPulse, 0.52 + 0.4 * ledPulse);
    }

    // ---- hands / typing ------------------------------------------------------
    const typingEnergy = st.run
      ? clamp(0.5 + Math.log10(Math.max(1, st.rps) / 400) * 0.2, 0.42, 1)
      : 0.2;
    const pointerMoving = st.pointerActive && !st.focus;
    const mouseTarget = pointerMoving && celebratePulse < 0.1 && crashPulse < 0.1 ? 1 : 0;
    this.mouseBlend = lerp(this.mouseBlend, mouseTarget, 1 - Math.exp(-dt * 7));

    const shoulderY = 0.395;
    const shoulderZ = -0.01;
    const cosL = Math.cos(this.lean);
    const sinL = Math.sin(this.lean);
    const shY = HIP_Y + shoulderY * cosL - shoulderZ * sinL + 0.002 * breathe;
    const shZ = shoulderY * sinL + shoulderZ * cosL;
    this.shoulderL.set(-0.19, shY, shZ);
    this.shoulderR.set(0.19, shY, shZ);

    for (let ai = 0; ai < 2; ai++) {
      const arm = this.arms[ai];
      const isRight = arm.side === 1;
      const hs = this.handStates[ai];
      const sideKey: 'L' | 'R' = isRight ? 'R' : 'L';

      // tap scheduling
      const canType = crashPulse < 0.25 && celebratePulse < 0.2;
      if (nowSec >= hs.nextTap && canType) {
        hs.tapT = 0;
        hs.tapDur = 0.095 + this.rand() * 0.05;
        hs.tapFinger = Math.floor(this.rand() * 4);
        hs.strength = 0.65 + this.rand() * 0.35;
        const baseInt = st.run ? 0.105 - typingEnergy * 0.04 : 0.62;
        hs.nextTap = nowSec + baseInt * (0.65 + this.rand() * 0.75);
        this.onTap?.(sideKey);
      }
      hs.tapT += dt;
      const tp = clamp(hs.tapT / hs.tapDur, 0, 1);
      const pulse = hs.tapT < hs.tapDur ? Math.sin(tp * Math.PI) * hs.strength : 0;

      // wrist target
      this.wrist.copy(isRight ? WRIST_R_KEYS : WRIST_L);
      const bob = Math.sin(nowSec * 2.1 + ai * 1.7) * 0.003;
      this.wrist.y += 0.012 * pulse + bob;
      this.wrist.z += 0.004 * pulse;
      if (isRight) {
        this.wrist.lerp(WRIST_R_MOUSE, smooth(this.mouseBlend));
        // subtle mouse slide with the pointer
        this.wrist.x += st.pointerX * 0.012 * this.mouseBlend;
        this.wrist.z += -st.pointerY * 0.008 * this.mouseBlend;
      }
      // celebration / crash overrides
      if (isRight && celebratePulse > 0.001) {
        const pump = Math.sin(nowSec * 10) * 0.025 * celebratePulse;
        this.tmpA.copy(CELEB_TARGET);
        this.tmpA.y += pump;
        this.wrist.lerp(this.tmpA, celebratePulse);
      }
      if (crashPulse > 0.001) {
        this.tmpA.copy(this.wrist);
        this.tmpA.y -= 0.03 * crashPulse;
        this.wrist.copy(this.tmpA);
      }

      // two-bone IK
      const shoulder = isRight ? this.shoulderR : this.shoulderL;
      this.pole.set(arm.side * 0.85, -0.72, 0.32);
      if (isRight && celebratePulse > 0.2) {
        this.pole.set(0.85, -0.25, 0.3);
      }
      solveTwoBone(shoulder, this.wrist, UPPER_LEN, FORE_LEN, this.pole, this.elbow, this.tmpA, this.tmpB);

      // orient sleeves
      arm.shoulder.position.copy(shoulder);
      orientSegment(arm.upper, shoulder, this.elbow, this.tmpB);
      arm.elbow.position.copy(this.elbow);
      this.tmpC.copy(this.wrist).sub(this.elbow);
      const foreLen = Math.max(0.02, this.tmpC.length());
      this.tmpC.multiplyScalar(1 / foreLen);
      this.tmpD.copy(this.wrist).addScaledVector(this.tmpC, -0.012);
      orientSegment(arm.fore, this.elbow, this.tmpD, this.tmpB);
      // ribbed cuff near the wrist
      this.tmpE.copy(this.wrist).addScaledVector(this.tmpC, -0.036);
      this.tmpD.copy(this.wrist).addScaledVector(this.tmpC, -0.008);
      orientSegment(arm.cuff, this.tmpE, this.tmpD, this.tmpB);

      // hand pose
      arm.hand.position.copy(this.wrist);
      let handTilt = -0.52 + 0.05 * pulse + bob * 8;
      let handYaw = arm.side * -0.1;
      if (isRight) {
        handTilt = lerp(handTilt, -0.16, smooth(this.mouseBlend));
        handYaw = lerp(handYaw, -0.05, smooth(this.mouseBlend));
      }
      if (isRight && celebratePulse > 0.001) {
        handTilt = lerp(handTilt, -1.25, celebratePulse);
        handYaw = lerp(handYaw, -0.35, celebratePulse);
      }
      arm.hand.rotation.set(handTilt, handYaw, arm.side * 0.04);

      // fingers
      for (let fi = 0; fi < 4; fi++) {
        const targetTap = hs.tapFinger === fi ? pulse : 0;
        arm.fingerTap[fi] = lerp(arm.fingerTap[fi], targetTap, 1 - Math.exp(-dt * 26));
        const bend = arm.restBends[fi] - arm.fingerTap[fi] * 0.42 + Math.sin(nowSec * 1.7 + fi) * 0.025;
        arm.fingers[fi].rotation.x = bend;
      }
    }
  }
}
