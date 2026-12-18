import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SeatedCharacter } from './room-character.ts';
import { defaultTelemetry, type GameTelemetry } from './room-types.ts';
import {
  makeCityTexture,
  makeDeskWoodTexture,
  makeFabricTexture,
  makeFloorWoodTexture,
  makeGlowTexture,
  makeMousepadTexture,
  makePosterTexture,
  makeRugTexture,
  makeSlatWoodTexture,
  makeWallTexture,
} from './room-textures.ts';

/** Active display area of the monitor, in room meters. Screen faces +Z. */
export const SCREEN = {
  x: 0.04,
  y: 1.235,
  z: -0.585,
  w: 1.12,
  h: 0.63,
} as const;

const DESK_Y = 0.742;
const DESK_Z = -0.38;
const CHAR_Z = 0.38;
const CHAR_X = -0.2;

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const damp = (current: number, target: number, rate: number, dt: number): number =>
  current + (target - current) * (1 - Math.exp(-rate * dt));

function rounded(w: number, h: number, d: number, radius = 0.01, segments = 4): RoundedBoxGeometry {
  return new RoundedBoxGeometry(w, h, d, segments, Math.min(radius, Math.min(w, h, d) * 0.45));
}

interface KeyEntry {
  x: number;
  z: number;
  press: number;
  tap: number;
  tapDur: number;
}

interface FanRig {
  blades: THREE.Group;
  ring: THREE.MeshBasicMaterial;
  speed: number;
}

export class RoomScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly character: SeatedCharacter;

  private composer: EffectComposer | null = null;
  private width = 1280;
  private height = 800;
  private now = 0;
  private telemetry: GameTelemetry = defaultTelemetry();

  private readonly characterRoot: THREE.Group;
  private readonly monitorLight: THREE.PointLight;
  private readonly lampLight: THREE.SpotLight;
  private readonly pcLight: THREE.PointLight;
  private readonly biasSprite: THREE.Sprite;
  private readonly biasSprite2: THREE.Sprite;
  private readonly screenBarMat: THREE.MeshBasicMaterial;
  private readonly fans: FanRig[] = [];
  private readonly keyboardKeys: THREE.InstancedMesh | null;
  private readonly keyEntries: KeyEntry[] = [];
  private readonly keyboardGroup: THREE.Group;
  private mouseGroup!: THREE.Group;
  private readonly steamSprites: THREE.Sprite[] = [];
  private readonly dust: THREE.Points | null;
  private readonly dustBase: Float32Array;
  private readonly glowTex: THREE.CanvasTexture;
  private readonly tmpColor = new THREE.Color();
  private readonly tmpColor2 = new THREE.Color();
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpV2 = new THREE.Vector3();
  private readonly dummy = new THREE.Object3D();
  private flash = 0;
  private eventFlash = 0;
  private readonly screenCorners = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05070d);
    this.scene.fog = new THREE.FogExp2(0x05070d, 0.024);

    this.camera = new THREE.PerspectiveCamera(41, 16 / 10, 0.035, 20);
    this.camera.position.set(0.55, 1.6, 0.95);
    this.camera.lookAt(-0.1, 1.1, -0.5);

    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new RoomEnvironment(this.renderer);
      this.scene.environment = pmrem.fromScene(envScene, 0.04).texture;
      pmrem.dispose();
    } catch {
      // Reflection environment is a bonus; direct lighting still works.
    }

    this.glowTex = makeGlowTexture();

    // ---- Room shell, desk and wall -----------------------------------------
    this.buildRoomShell();
    this.buildWindow();
    this.buildShelfAndWallArt();
    this.buildDesk();
    this.buildChair();

    // ---- Desk gear ----------------------------------------------------------
    this.keyboardGroup = new THREE.Group();
    const keys = this.buildKeyboard();
    this.keyboardKeys = keys;
    this.buildMouse();
    this.buildMugAndStationery();
    this.buildDeskLamp();
    this.buildPcTower();
    this.buildMonitor();

    // ---- Player -------------------------------------------------------------
    this.character = new SeatedCharacter();
    this.characterRoot = this.character.root;
    this.characterRoot.position.set(CHAR_X, 0, CHAR_Z);
    this.scene.add(this.characterRoot);
    this.character.onTap = side => this.pressRandomKey(side);

    // ---- Lighting -----------------------------------------------------------
    const lights = this.buildLights();
    this.monitorLight = lights.monitorLight;
    this.lampLight = lights.lampLight;
    this.pcLight = lights.pcLight;
    this.biasSprite = lights.biasSprite;
    this.biasSprite2 = lights.biasSprite2;
    this.screenBarMat = lights.screenBarMat;

    // ---- Dust motes ---------------------------------------------------------
    const dustCount = 90;
    const dustGeo = new THREE.BufferGeometry();
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = -2.2 + Math.random() * 4.4;
      dustPos[i * 3 + 1] = 0.5 + Math.random() * 1.8;
      dustPos[i * 3 + 2] = -1.1 + Math.random() * 2.4;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    this.dustBase = dustPos.slice();
    const dustMat = new THREE.PointsMaterial({
      map: this.glowTex,
      color: 0xa8c8ff,
      size: 0.018,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.dust = new THREE.Points(dustGeo, dustMat);
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);

    this.initComposer();
    this.resize(canvas.clientWidth || 1280, canvas.clientHeight || 800);
  }

  // =========================================================================
  // Room shell
  // =========================================================================

  private buildRoomShell(): void {
    const floorTex = makeFloorWoodTexture();
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      color: 0xbfb4a8,
      roughness: 0.58,
      metalness: 0.06,
      envMapIntensity: 0.3,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 8), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, 0.6);
    floor.receiveShadow = true;
    this.scene.add(floor);

    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(2.95, 1.95),
      new THREE.MeshStandardMaterial({
        map: makeRugTexture(),
        roughness: 0.97,
        metalness: 0,
        envMapIntensity: 0.15,
      })
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(-0.04, 0.006, 0.66);
    rug.receiveShadow = true;
    this.scene.add(rug);

    const wallTex = makeWallTexture();
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      color: 0x1d2738,
      roughness: 0.95,
      metalness: 0.02,
      envMapIntensity: 0.15,
    });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(7.6, 3.3, 0.12), wallMat);
    backWall.position.set(0, 1.62, -1.36);
    backWall.receiveShadow = true;
    this.scene.add(backWall);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.3, 7.4), wallMat);
    leftWall.position.set(-3.35, 1.62, 0.9);
    leftWall.receiveShadow = true;
    this.scene.add(leftWall);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.3, 7.4), wallMat);
    rightWall.position.set(3.35, 1.62, 0.9);
    rightWall.receiveShadow = true;
    this.scene.add(rightWall);
    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(7.6, 7.4),
      new THREE.MeshStandardMaterial({ color: 0x0b101a, roughness: 0.98 })
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, 3.22, 0.9);
    this.scene.add(ceiling);

    // skirting boards
    const skirtingMat = new THREE.MeshStandardMaterial({ color: 0x0c111b, roughness: 0.7 });
    const skirting = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.09, 0.03), skirtingMat);
    skirting.position.set(0, 0.045, -1.29);
    this.scene.add(skirting);
    const skirtingL = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 7.4), skirtingMat);
    skirtingL.position.set(-3.29, 0.045, 0.9);
    this.scene.add(skirtingL);
    const skirtingR = skirtingL.clone();
    skirtingR.position.x = 3.29;
    this.scene.add(skirtingR);

    // acoustic walnut slat wall behind the monitor
    const slatTex = makeSlatWoodTexture();
    const slatMat = new THREE.MeshStandardMaterial({
      map: slatTex,
      roughness: 0.6,
      metalness: 0.05,
      envMapIntensity: 0.35,
    });
    const felt = new THREE.Mesh(
      new THREE.BoxGeometry(2.52, 2.92, 0.035),
      new THREE.MeshStandardMaterial({ color: 0x070a10, roughness: 0.95 })
    );
    felt.position.set(0.06, 1.52, -1.285);
    this.scene.add(felt);
    const slatGeo = rounded(0.042, 2.84, 0.032, 0.006, 2);
    const slatCount = 36;
    const slats = new THREE.InstancedMesh(slatGeo, slatMat, slatCount);
    const d = new THREE.Object3D();
    for (let i = 0; i < slatCount; i++) {
      const x = -1.16 + i * 0.069;
      d.position.set(x, 1.52, -1.255);
      d.rotation.set(0, 0, 0);
      d.updateMatrix();
      slats.setMatrixAt(i, d.matrix);
    }
    slats.instanceMatrix.needsUpdate = true;
    slats.castShadow = true;
    slats.receiveShadow = true;
    this.scene.add(slats);
    const slatTrim = new THREE.Mesh(new THREE.BoxGeometry(2.56, 0.045, 0.055), skirtingMat);
    slatTrim.position.set(0.06, 0.02, -1.26);
    this.scene.add(slatTrim);
    const slatTop = new THREE.Mesh(new THREE.BoxGeometry(2.56, 0.03, 0.06), slatMat);
    slatTop.position.set(0.06, 2.96, -1.26);
    this.scene.add(slatTop);

    // soft ceiling cove light strip
    const cove = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 0.022, 0.03),
      new THREE.MeshBasicMaterial({ color: 0xffc48c, toneMapped: false })
    );
    cove.position.set(0.2, 3.12, -1.2);
    this.scene.add(cove);
    const coveGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0xffb57c,
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      })
    );
    coveGlow.position.set(0.2, 3.05, -1.2);
    coveGlow.scale.set(4.8, 0.5, 1);
    this.scene.add(coveGlow);
  }

  private buildWindow(): void {
    const cx = -2.12;
    const cy = 1.72;
    const w = 1.58;
    const h = 1.74;
    const z = -1.312;
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x11151d, roughness: 0.42, metalness: 0.6, envMapIntensity: 0.5 });

    const view = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: makeCityTexture(), toneMapped: true })
    );
    view.position.set(cx, cy, z);
    this.scene.add(view);

    const bars: Array<[number, number, number, number]> = [
      [w + 0.1, 0.055, 0, h / 2],
      [w + 0.1, 0.055, 0, -h / 2],
      [0.055, h, -w / 2, 0],
      [0.055, h, w / 2, 0],
      [0.03, h, 0, 0],
      [w, 0.03, 0, 0.15],
    ];
    for (const [bw, bh, ox, oy] of bars) {
      const bar = new THREE.Mesh(rounded(bw, bh, 0.06, 0.012, 3), frameMat);
      bar.position.set(cx + ox, cy + oy, z + 0.02);
      bar.castShadow = true;
      this.scene.add(bar);
    }
    const sill = new THREE.Mesh(rounded(w + 0.22, 0.05, 0.18, 0.012, 3), frameMat);
    sill.position.set(cx, cy - h / 2 - 0.06, z + 0.05);
    sill.castShadow = true;
    this.scene.add(sill);

    // sheer curtains, gently folded
    const curtainMat = new THREE.MeshPhysicalMaterial({
      color: 0xd8d2c6,
      roughness: 0.9,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      envMapIntensity: 0.2,
    });
    for (const side of [-1, 1] as const) {
      const geo = new THREE.PlaneGeometry(0.42, h + 0.5, 10, 1);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        pos.setZ(i, Math.sin((x / 0.42) * Math.PI * 4) * 0.022);
      }
      geo.computeVertexNormals();
      const curtain = new THREE.Mesh(geo, curtainMat);
      curtain.position.set(cx + side * (w / 2 + 0.17), cy + 0.08, z + 0.08);
      this.scene.add(curtain);
    }
    // curtain rail
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, w + 0.9, 10), frameMat);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(cx, cy + h / 2 + 0.19, z + 0.09);
    this.scene.add(rail);

    // cool spill from the window
    const spill = new THREE.SpotLight(0x6f8fd8, 9, 5.5, 0.72, 0.9, 1.6);
    spill.position.set(cx, cy, z + 0.1);
    spill.target.position.set(-0.5, 0.9, 0.9);
    this.scene.add(spill, spill.target);
  }

  private buildShelfAndWallArt(): void {
    const oakTex = makeSlatWoodTexture();
    const oakMat = new THREE.MeshStandardMaterial({ map: oakTex, roughness: 0.58, metalness: 0.03, envMapIntensity: 0.3 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x12161e, roughness: 0.4, metalness: 0.7, envMapIntensity: 0.5 });

    // shelf
    const shelf = new THREE.Mesh(rounded(1.15, 0.038, 0.25, 0.012, 3), oakMat);
    shelf.position.set(1.62, 2.02, -1.215);
    shelf.castShadow = true;
    shelf.receiveShadow = true;
    this.scene.add(shelf);
    for (const side of [-1, 1] as const) {
      const bracket = new THREE.Mesh(rounded(0.025, 0.15, 0.16, 0.006, 2), metalMat);
      bracket.position.set(1.62 + side * 0.48, 1.93, -1.27);
      this.scene.add(bracket);
    }

    // books
    const bookCols = [0x3b5b63, 0x8a4b35, 0xd8cbb6, 0x2d3b5c, 0x6f5a42, 0x41656a];
    let bx = 1.15;
    for (let i = 0; i < 8; i++) {
      const bw = 0.028 + Math.random() * 0.026;
      const bh = 0.16 + Math.random() * 0.1;
      const bd = 0.16 + Math.random() * 0.04;
      const book = new THREE.Mesh(
        rounded(bw, bh, bd, 0.004, 2),
        new THREE.MeshStandardMaterial({ color: bookCols[i % bookCols.length], roughness: 0.82, envMapIntensity: 0.25 })
      );
      book.position.set(bx, 2.04 + bh / 2, -1.23);
      book.rotation.z = i === 7 ? -0.18 : 0;
      book.castShadow = true;
      this.scene.add(book);
      bx += bw + 0.008;
      if (i === 4) bx += 0.06;
    }
    // small plant on the shelf
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.043, 0.085, 18),
      new THREE.MeshStandardMaterial({ color: 0xb97052, roughness: 0.8, envMapIntensity: 0.3 })
    );
    pot.position.set(2.0, 2.08, -1.22);
    pot.castShadow = true;
    this.scene.add(pot);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x4a7a55, roughness: 0.72, envMapIntensity: 0.3, side: THREE.DoubleSide });
    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), leafMat);
      leaf.scale.set(0.7, 1.7, 0.3);
      leaf.position.set(2.0 + Math.cos(ang) * 0.032, 2.17 + Math.sin(i * 2) * 0.02, -1.22 + Math.sin(ang) * 0.03);
      leaf.rotation.set(Math.cos(ang) * 0.5, ang, Math.sin(ang) * 0.5);
      this.scene.add(leaf);
    }

    // framed print on the back wall
    const posterW = 0.52;
    const posterH = 0.7;
    const px = 2.55;
    const py = 1.63;
    const pz = -1.292;
    const frame = new THREE.Mesh(rounded(posterW + 0.055, posterH + 0.055, 0.035, 0.008, 3), metalMat);
    frame.position.set(px, py, pz - 0.01);
    frame.castShadow = true;
    this.scene.add(frame);
    const print = new THREE.Mesh(
      new THREE.PlaneGeometry(posterW, posterH),
      new THREE.MeshStandardMaterial({ map: makePosterTexture(), roughness: 0.6, envMapIntensity: 0.2 })
    );
    print.position.set(px, py, pz + 0.012);
    this.scene.add(print);
  }

  private buildDesk(): void {
    const deskTex = makeDeskWoodTexture();
    const deskMat = new THREE.MeshPhysicalMaterial({
      map: deskTex,
      roughness: 0.46,
      metalness: 0.04,
      clearcoat: 0.18,
      clearcoatRoughness: 0.5,
      envMapIntensity: 0.4,
    });
    const top = new THREE.Mesh(rounded(2.18, 0.045, 0.86, 0.012, 4), deskMat);
    top.position.set(0, DESK_Y - 0.0225, DESK_Z);
    top.castShadow = true;
    top.receiveShadow = true;
    this.scene.add(top);

    const legMat = new THREE.MeshStandardMaterial({ color: 0x171a20, roughness: 0.36, metalness: 0.72, envMapIntensity: 0.55 });
    for (const side of [-1, 1] as const) {
      const post = new THREE.Mesh(rounded(0.052, DESK_Y - 0.05, 0.052, 0.008, 3), legMat);
      post.position.set(side * 0.92, (DESK_Y - 0.05) / 2, DESK_Z);
      post.castShadow = true;
      this.scene.add(post);
      const foot = new THREE.Mesh(rounded(0.052, 0.036, 0.72, 0.01, 3), legMat);
      foot.position.set(side * 0.92, 0.022, DESK_Z);
      foot.castShadow = true;
      this.scene.add(foot);
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.034, 0.014, 14),
        new THREE.MeshStandardMaterial({ color: 0x9c7b4b, roughness: 0.45, metalness: 0.6 })
      );
      pad.position.set(side * 0.92, 0.008, DESK_Z + 0.28);
      this.scene.add(pad);
    }
    const stretcher = new THREE.Mesh(rounded(1.9, 0.038, 0.05, 0.008, 3), legMat);
    stretcher.position.set(0, 0.14, DESK_Z - 0.24);
    this.scene.add(stretcher);

    // cable tray
    const tray = new THREE.Mesh(
      rounded(1.25, 0.045, 0.13, 0.01, 3),
      new THREE.MeshStandardMaterial({ color: 0x0d1118, roughness: 0.55, metalness: 0.3 })
    );
    tray.position.set(0, DESK_Y - 0.075, DESK_Z - 0.34);
    this.scene.add(tray);

    // desk mat
    const matTex = makeMousepadTexture();
    const deskMatMesh = new THREE.Mesh(
      rounded(0.94, 0.006, 0.36, 0.003, 2),
      new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.94, envMapIntensity: 0.15 })
    );
    deskMatMesh.position.set(0.04, DESK_Y + 0.004, -0.13);
    deskMatMesh.receiveShadow = true;
    this.scene.add(deskMatMesh);
  }

  private buildChair(): void {
    const fabric = makeFabricTexture(17);
    fabric.wrapS = fabric.wrapT = THREE.RepeatWrapping;
    fabric.repeat.set(2, 2);
    const creamMat = new THREE.MeshPhysicalMaterial({
      color: 0xe8dfd1,
      map: fabric,
      roughness: 0.86,
      sheen: 1,
      sheenColor: new THREE.Color(0xfff4e4),
      sheenRoughness: 0.7,
      envMapIntensity: 0.3,
    });
    const oakMat = new THREE.MeshStandardMaterial({
      map: makeSlatWoodTexture(),
      color: 0xc9a374,
      roughness: 0.55,
      metalness: 0.03,
      envMapIntensity: 0.3,
    });

    const chair = new THREE.Group();
    chair.position.set(CHAR_X, 0, 0.43);
    this.scene.add(chair);

    const seat = new THREE.Mesh(rounded(0.47, 0.085, 0.45, 0.04, 5), creamMat);
    seat.position.set(0, 0.475, 0);
    seat.rotation.x = 0.035;
    seat.castShadow = true;
    seat.receiveShadow = true;
    chair.add(seat);

    const back = new THREE.Mesh(rounded(0.45, 0.34, 0.065, 0.032, 5), creamMat);
    back.position.set(0, 0.71, 0.215);
    back.rotation.x = 0.1;
    back.castShadow = true;
    back.receiveShadow = true;
    chair.add(back);

    // oak frame around the upholstered back
    for (const side of [-1, 1] as const) {
      const stile = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.4, 10), oakMat);
      stile.position.set(side * 0.228, 0.66, 0.225);
      stile.rotation.x = 0.1;
      stile.castShadow = true;
      chair.add(stile);
    }
    const topRail = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.47, 10), oakMat);
    topRail.rotation.z = Math.PI / 2;
    topRail.position.set(0, 0.87, 0.235);
    topRail.castShadow = true;
    chair.add(topRail);

    // splayed oak legs
    const legTops: Array<[number, number, number]> = [
      [-0.18, 0.445, -0.15],
      [0.18, 0.445, -0.15],
      [-0.18, 0.445, 0.15],
      [0.18, 0.445, 0.15],
    ];
    const legBottoms: Array<[number, number, number]> = [
      [-0.25, 0.018, -0.22],
      [0.25, 0.018, -0.22],
      [-0.25, 0.018, 0.22],
      [0.25, 0.018, 0.22],
    ];
    const tmp = new THREE.Vector3();
    for (let i = 0; i < 4; i++) {
      const a = new THREE.Vector3(...legTops[i]);
      const b = new THREE.Vector3(...legBottoms[i]);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.021, 1, 12, 3), oakMat);
      tmp.copy(b).sub(a);
      const len = tmp.length();
      leg.position.copy(a).addScaledVector(tmp, 0.5);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tmp.normalize());
      leg.scale.set(1, len, 1);
      leg.castShadow = true;
      chair.add(leg);
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.02, 0.016, 10),
        new THREE.MeshStandardMaterial({ color: 0xb08a52, roughness: 0.35, metalness: 0.65 })
      );
      cap.position.set(b.x, 0.01, b.z);
      chair.add(cap);
    }
    const stretcherA = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.44, 8), oakMat);
    stretcherA.rotation.z = Math.PI / 2;
    stretcherA.position.set(0, 0.19, -0.2);
    chair.add(stretcherA);
    const stretcherB = stretcherA.clone();
    stretcherB.position.z = 0.2;
    chair.add(stretcherB);

    // contact shadow under the chair
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.9),
      new THREE.MeshBasicMaterial({
        map: this.glowTex,
        color: 0x000000,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(CHAR_X, 0.012, 0.42);
    this.scene.add(shadow);
  }

  // =========================================================================
  // Desk gear
  // =========================================================================

  private buildKeyboard(): THREE.InstancedMesh {
    const group = this.keyboardGroup;
    group.position.set(-0.195, DESK_Y + 0.009, -0.1);
    group.rotation.x = 0.015;
    this.scene.add(group);

    const caseMesh = new THREE.Mesh(
      rounded(0.405, 0.02, 0.145, 0.007, 3),
      new THREE.MeshStandardMaterial({ color: 0x1a1e26, roughness: 0.45, metalness: 0.35, envMapIntensity: 0.5 })
    );
    caseMesh.position.y = 0.01;
    caseMesh.castShadow = true;
    caseMesh.receiveShadow = true;
    group.add(caseMesh);
    const plate = new THREE.Mesh(
      rounded(0.394, 0.005, 0.134, 0.002, 2),
      new THREE.MeshStandardMaterial({ color: 0x2b313d, roughness: 0.36, metalness: 0.5, envMapIntensity: 0.65 })
    );
    plate.position.y = 0.0205;
    group.add(plate);

    const keyGeo = rounded(0.0208, 0.0108, 0.0198, 0.0036, 2);
    const keyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.5,
      metalness: 0.16,
      envMapIntensity: 0.55,
      vertexColors: false,
    });
    const entries: Array<{ x: number; z: number }> = [];
    const pitchX = 0.0249;
    const pitchZ = 0.0233;
    const startX = -0.1618;
    const startZ = -0.0466;
    const keyY = 0.0268;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 14; col++) {
        entries.push({ x: startX + col * pitchX, z: startZ + row * pitchZ });
      }
    }
    // bottom row with a wide space bar
    for (let col = 0; col < 14; col++) {
      if (col >= 4 && col <= 9) continue;
      entries.push({ x: startX + col * pitchX, z: startZ + 4 * pitchZ });
    }
    const mesh = new THREE.InstancedMesh(keyGeo, keyMat, entries.length);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const colors = [0x2c313c, 0x2e3440, 0x292e38, 0x303641];
    entries.forEach((e, i) => {
      this.keyEntries.push({ x: e.x, z: e.z, press: 0, tap: 99, tapDur: 0.1 });
      mesh.setColorAt(i, new THREE.Color(colors[i % colors.length]));
      this.dummy.position.set(e.x, keyY, e.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
    });
    // warm accent Esc key and cool Enter key
    mesh.setColorAt(0, new THREE.Color(0xc26844));
    mesh.setColorAt(13, new THREE.Color(0xc7b9a3));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);

    // space bar
    const space = new THREE.Mesh(
      rounded(0.148, 0.0108, 0.0198, 0.0036, 2),
      new THREE.MeshStandardMaterial({ color: 0x2b303b, roughness: 0.5, metalness: 0.16, envMapIntensity: 0.55 })
    );
    space.position.set(startX + 6.5 * pitchX, keyY, startZ + 4 * pitchZ);
    space.castShadow = true;
    group.add(space);

    // RGB underglow between keys
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.37, 0.11),
      new THREE.MeshBasicMaterial({
        color: 0x5ecbff,
        transparent: true,
        opacity: 0.3,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.0215;
    group.add(glow);

    // cable to the monitor stand
    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.195, DESK_Y + 0.022, -0.175),
      new THREE.Vector3(-0.08, DESK_Y + 0.014, -0.28),
      new THREE.Vector3(0.0, DESK_Y + 0.01, -0.42),
      new THREE.Vector3(0.04, DESK_Y + 0.008, -0.55),
    ]);
    const cable = new THREE.Mesh(
      new THREE.TubeGeometry(cableCurve, 24, 0.0038, 5),
      new THREE.MeshStandardMaterial({ color: 0x07080b, roughness: 0.6 })
    );
    this.scene.add(cable);

    return mesh;
  }

  private pressRandomKey(side: 'L' | 'R'): void {
    if (!this.keyboardKeys || this.keyEntries.length === 0) return;
    const half = side === 'L' ? [0, Math.floor(this.keyEntries.length / 2)] : [Math.floor(this.keyEntries.length / 2), this.keyEntries.length];
    const idx = half[0] + Math.floor(Math.random() * (half[1] - half[0]));
    const entry = this.keyEntries[idx];
    entry.tap = 0;
    entry.tapDur = 0.11 + Math.random() * 0.04;
  }

  private buildMouse(): void {
    const group = new THREE.Group();
    group.position.set(0.175, DESK_Y + 0.007, -0.115);
    this.scene.add(group);
    this.mouseGroup = group;

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x191d25, roughness: 0.4, metalness: 0.28, envMapIntensity: 0.55 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.055, 24, 18), bodyMat);
    body.scale.set(0.68, 0.5, 1.16);
    body.position.y = 0.026;
    body.castShadow = true;
    group.add(body);
    const buttonSeam = new THREE.Mesh(
      new THREE.BoxGeometry(0.0025, 0.002, 0.055),
      new THREE.MeshBasicMaterial({ color: 0x05070a })
    );
    buttonSeam.position.set(0, 0.052, -0.018);
    group.add(buttonSeam);
    const wheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.006, 14),
      new THREE.MeshStandardMaterial({ color: 0x333a46, roughness: 0.35, metalness: 0.3 })
    );
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(0, 0.051, 0.008);
    group.add(wheel);
    const wheelLed = new THREE.Mesh(
      new THREE.TorusGeometry(0.012, 0.0018, 6, 20),
      new THREE.MeshBasicMaterial({ color: 0x66d9ff, toneMapped: false })
    );
    wheelLed.rotation.y = Math.PI / 2;
    wheelLed.position.set(0, 0.051, 0.008);
    group.add(wheelLed);
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.1, 0.2),
      new THREE.MeshBasicMaterial({
        color: 0x5ecbff,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.004;
    group.add(glow);

    const mouseCable = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.175, DESK_Y + 0.016, -0.18),
      new THREE.Vector3(0.15, DESK_Y + 0.012, -0.28),
      new THREE.Vector3(0.1, DESK_Y + 0.008, -0.34),
    ]);
    const cable = new THREE.Mesh(
      new THREE.TubeGeometry(mouseCable, 18, 0.003, 5),
      new THREE.MeshStandardMaterial({ color: 0x07080b, roughness: 0.6 })
    );
    this.scene.add(cable);
  }

  private buildMugAndStationery(): void {
    // notebook
    const notebook = new THREE.Mesh(
      rounded(0.235, 0.016, 0.16, 0.006, 3),
      new THREE.MeshStandardMaterial({ color: 0x23262c, roughness: 0.82, envMapIntensity: 0.2 })
    );
    notebook.position.set(-0.47, DESK_Y + 0.012, -0.17);
    notebook.rotation.y = 0.14;
    notebook.castShadow = true;
    notebook.receiveShadow = true;
    this.scene.add(notebook);
    const pages = new THREE.Mesh(
      rounded(0.225, 0.012, 0.15, 0.004, 2),
      new THREE.MeshStandardMaterial({ color: 0xd9d1c0, roughness: 0.9 })
    );
    pages.position.copy(notebook.position);
    pages.position.y += 0.004;
    pages.rotation.copy(notebook.rotation);
    this.scene.add(pages);
    const pen = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0042, 0.0034, 0.135, 8),
      new THREE.MeshStandardMaterial({ color: 0xc9a06a, roughness: 0.28, metalness: 0.75, envMapIntensity: 0.7 })
    );
    pen.rotation.set(Math.PI / 2, 0, 0.5);
    pen.position.set(-0.45, DESK_Y + 0.026, -0.17);
    pen.castShadow = true;
    this.scene.add(pen);

    // sticky notes
    const noteCols = [0xf0d79b, 0xeaa9a0, 0x9fd8cf];
    for (let i = 0; i < 3; i++) {
      const note = new THREE.Mesh(
        new THREE.PlaneGeometry(0.062, 0.062),
        new THREE.MeshStandardMaterial({ color: noteCols[i], roughness: 0.9, side: THREE.DoubleSide })
      );
      note.rotation.x = -Math.PI / 2;
      note.rotation.z = -0.15 + i * 0.18;
      note.position.set(-0.62 + i * 0.028, DESK_Y + 0.005, -0.34 + i * 0.02);
      this.scene.add(note);
    }

    // mug
    const mug = new THREE.Group();
    mug.position.set(0.57, DESK_Y + 0.004, -0.36);
    this.scene.add(mug);
    const mugMat = new THREE.MeshPhysicalMaterial({
      color: 0xd8cfc0,
      roughness: 0.32,
      clearcoat: 0.4,
      clearcoatRoughness: 0.3,
      envMapIntensity: 0.55,
    });
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.038, 0.1, 26, 1, true), mugMat);
    cup.position.y = 0.05;
    cup.castShadow = true;
    mug.add(cup);
    const cupBottom = new THREE.Mesh(new THREE.CircleGeometry(0.038, 24), mugMat);
    cupBottom.rotation.x = -Math.PI / 2;
    cupBottom.position.y = 0.001;
    mug.add(cupBottom);
    const coffee = new THREE.Mesh(
      new THREE.CircleGeometry(0.039, 24),
      new THREE.MeshStandardMaterial({ color: 0x24140c, roughness: 0.35 })
    );
    coffee.rotation.x = -Math.PI / 2;
    coffee.position.y = 0.085;
    mug.add(coffee);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.0075, 8, 22, Math.PI * 1.35), mugMat);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(0.047, 0.055, 0);
    mug.add(handle);
    const mugMark = new THREE.Mesh(
      new THREE.CircleGeometry(0.019, 20),
      new THREE.MeshStandardMaterial({ color: 0xb25b3f, roughness: 0.7 })
    );
    mugMark.position.set(-0.004, 0.055, 0.0405);
    mugMark.scale.set(1, 1, 1);
    mug.add(mugMark);

    // steam
    for (let i = 0; i < 4; i++) {
      const steam = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: 0xfff2e2,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        })
      );
      steam.position.set(0.57 + (i - 1.5) * 0.012, DESK_Y + 0.12, -0.36);
      steam.scale.set(0.05, 0.05, 1);
      this.scene.add(steam);
      this.steamSprites.push(steam);
    }
  }

  private buildDeskLamp(): void {
    const lamp = new THREE.Group();
    this.scene.add(lamp);
    const metal = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.32, metalness: 0.7, envMapIntensity: 0.6 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.026, 28), metal);
    base.position.set(-0.98, DESK_Y + 0.013, -0.06);
    base.castShadow = true;
    lamp.add(base);
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.98, DESK_Y + 0.025, -0.06),
      new THREE.Vector3(-1.0, 1.03, -0.06),
      new THREE.Vector3(-0.97, 1.24, -0.1),
      new THREE.Vector3(-0.88, 1.17, -0.1),
    ]);
    const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 28, 0.011, 8), metal);
    arm.castShadow = true;
    lamp.add(arm);
    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(0.095, 0.15, 28, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x22262c,
        roughness: 0.42,
        metalness: 0.55,
        side: THREE.DoubleSide,
        envMapIntensity: 0.5,
      })
    );
    shade.position.set(-0.87, 1.16, -0.11);
    shade.rotation.set(0.32, 0, 0.24);
    shade.castShadow = true;
    lamp.add(shade);
    const shadeInner = new THREE.Mesh(
      new THREE.ConeGeometry(0.088, 0.14, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffd6a2, side: THREE.BackSide, toneMapped: false })
    );
    shadeInner.position.copy(shade.position);
    shadeInner.rotation.copy(shade.rotation);
    lamp.add(shadeInner);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.026, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff0d2, toneMapped: false })
    );
    bulb.position.set(-0.885, 1.115, -0.115);
    lamp.add(bulb);
    const bulbGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0xffbb78,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
    );
    bulbGlow.position.copy(bulb.position);
    bulbGlow.scale.set(0.42, 0.42, 1);
    lamp.add(bulbGlow);
  }

  private buildPcTower(): void {
    const tower = new THREE.Group();
    tower.position.set(0.845, DESK_Y + 0.012, -0.47);
    this.scene.add(tower);
    const caseMat = new THREE.MeshStandardMaterial({ color: 0x10131a, roughness: 0.42, metalness: 0.55, envMapIntensity: 0.55 });
    const body = new THREE.Mesh(rounded(0.215, 0.46, 0.44, 0.018, 4), caseMat);
    body.position.y = 0.23;
    body.castShadow = true;
    body.receiveShadow = true;
    tower.add(body);
    const topVent = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.006, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x06080c, roughness: 0.8 })
    );
    topVent.position.set(0, 0.463, -0.03);
    tower.add(topVent);
    const glass = new THREE.Mesh(
      rounded(0.004, 0.4, 0.38, 0.002, 2),
      new THREE.MeshPhysicalMaterial({
        color: 0x0c1420,
        roughness: 0.12,
        metalness: 0.2,
        transparent: true,
        opacity: 0.55,
        envMapIntensity: 0.8,
      })
    );
    glass.position.set(-0.108, 0.235, 0);
    tower.add(glass);
    const stripMat = new THREE.MeshBasicMaterial({ color: 0x66d9ff, toneMapped: false });
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.42, 0.008), stripMat);
    strip.position.set(-0.11, 0.24, 0.215);
    tower.add(strip);
    const power = new THREE.Mesh(
      new THREE.CircleGeometry(0.011, 18),
      new THREE.MeshBasicMaterial({ color: 0x9ce9ff, toneMapped: false })
    );
    power.position.set(0.055, 0.44, 0.221);
    tower.add(power);

    // three illuminated fans on the front face
    const frontZ = 0.222;
    for (let i = 0; i < 3; i++) {
      const y = 0.12 + i * 0.135;
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x66d9ff, toneMapped: false });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.0055, 8, 30), ringMat);
      ring.position.set(0, y, frontZ + 0.002);
      tower.add(ring);
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.02, 0.012, 16),
        new THREE.MeshStandardMaterial({ color: 0x181d26, roughness: 0.4, metalness: 0.4 })
      );
      hub.rotation.x = Math.PI / 2;
      hub.position.set(0, y, frontZ + 0.001);
      tower.add(hub);
      const blades = new THREE.Group();
      blades.position.set(0, y, frontZ);
      const bladeMat = new THREE.MeshStandardMaterial({
        color: 0x1c2330,
        roughness: 0.4,
        metalness: 0.2,
        transparent: true,
        opacity: 0.88,
      });
      for (let b = 0; b < 7; b++) {
        const blade = new THREE.Mesh(rounded(0.04, 0.004, 0.014, 0.002, 2), bladeMat);
        blade.position.set(Math.cos((b / 7) * Math.PI * 2) * 0.028, Math.sin((b / 7) * Math.PI * 2) * 0.028, 0);
        blade.rotation.z = (b / 7) * Math.PI * 2;
        blades.add(blade);
      }
      tower.add(blades);
      const innerGlow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: 0x66d9ff,
          transparent: true,
          opacity: 0.25,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        })
      );
      innerGlow.position.set(0, y, frontZ + 0.01);
      innerGlow.scale.set(0.17, 0.17, 1);
      tower.add(innerGlow);
      this.fans.push({ blades, ring: ringMat, speed: 2.2 + i * 0.35 });
    }

    // power / display cables behind the tower
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x06070a, roughness: 0.65 });
    const c1 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.845, DESK_Y + 0.05, -0.69),
      new THREE.Vector3(0.98, DESK_Y - 0.02, -0.78),
      new THREE.Vector3(1.05, 0.3, -0.82),
      new THREE.Vector3(1.08, 0.02, -0.72),
    ]);
    const cable = new THREE.Mesh(new THREE.TubeGeometry(c1, 24, 0.006, 6), cableMat);
    this.scene.add(cable);

    // soft glow spill on the desk and wall
    const spill = new THREE.PointLight(0x6b8cff, 1.4, 1.1, 2);
    spill.position.set(0.8, DESK_Y + 0.25, -0.24);
    this.scene.add(spill);
  }

  private buildMonitor(): void {
    const monitor = new THREE.Group();
    this.scene.add(monitor);
    const shellMat = new THREE.MeshStandardMaterial({
      color: 0x0c0f15,
      roughness: 0.34,
      metalness: 0.5,
      envMapIntensity: 0.6,
    });
    const shell = new THREE.Mesh(rounded(SCREEN.w + 0.062, SCREEN.h + 0.062, 0.038, 0.015, 4), shellMat);
    shell.position.set(SCREEN.x, SCREEN.y, SCREEN.z - 0.021);
    shell.castShadow = true;
    shell.receiveShadow = true;
    monitor.add(shell);

    // black display backing (the live game is a DOM layer projected onto this quad)
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(SCREEN.w, SCREEN.h),
      new THREE.MeshBasicMaterial({ color: 0x010206 })
    );
    screen.position.set(SCREEN.x, SCREEN.y, SCREEN.z - 0.001);
    monitor.add(screen);

    // bezel lip
    const lip = new THREE.Mesh(
      rounded(SCREEN.w + 0.006, SCREEN.h + 0.006, 0.004, 0.002, 2),
      new THREE.MeshStandardMaterial({ color: 0x020306, roughness: 0.24, metalness: 0.6 })
    );
    lip.position.set(SCREEN.x, SCREEN.y, SCREEN.z + 0.002);
    monitor.add(lip);

    const led = new THREE.Mesh(
      new THREE.CircleGeometry(0.006, 14),
      new THREE.MeshBasicMaterial({ color: 0x9fe8ff, toneMapped: false })
    );
    led.position.set(SCREEN.x + SCREEN.w / 2 - 0.032, SCREEN.y - SCREEN.h / 2 - 0.022, SCREEN.z + 0.004);
    monitor.add(led);

    // stand
    const standMat = new THREE.MeshStandardMaterial({ color: 0x11141b, roughness: 0.38, metalness: 0.6, envMapIntensity: 0.55 });
    const neck = new THREE.Mesh(rounded(0.08, 0.17, 0.055, 0.012, 3), standMat);
    neck.position.set(SCREEN.x, 0.825, -0.665);
    neck.castShadow = true;
    monitor.add(neck);
    const base = new THREE.Mesh(rounded(0.38, 0.022, 0.23, 0.01, 3), standMat);
    base.position.set(SCREEN.x, DESK_Y + 0.012, -0.64);
    base.castShadow = true;
    base.receiveShadow = true;
    monitor.add(base);

    // small chin label
    const chin = new THREE.Mesh(
      new THREE.PlaneGeometry(0.16, 0.018),
      new THREE.MeshBasicMaterial({ color: 0x273244 })
    );
    chin.position.set(SCREEN.x - 0.02, SCREEN.y - SCREEN.h / 2 - 0.022, SCREEN.z + 0.004);
    monitor.add(chin);

    // under-monitor shadow
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.6, 0.3),
      new THREE.MeshBasicMaterial({ map: this.glowTex, color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(SCREEN.x, DESK_Y + 0.003, -0.63);
    monitor.add(shadow);
  }

  // =========================================================================
  // Lights & FX
  // =========================================================================

  private buildLights(): {
    monitorLight: THREE.PointLight;
    lampLight: THREE.SpotLight;
    pcLight: THREE.PointLight;
    biasSprite: THREE.Sprite;
    biasSprite2: THREE.Sprite;
    screenBarMat: THREE.MeshBasicMaterial;
  } {
    this.scene.add(new THREE.HemisphereLight(0x53678f, 0x19110c, 0.55));

    const key = new THREE.DirectionalLight(0xbfd4ff, 1.15);
    key.position.set(1.7, 2.9, 2.3);
    key.target.position.set(-0.1, 0.85, -0.2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 0.4;
    key.shadow.camera.far = 8;
    key.shadow.camera.left = -2.5;
    key.shadow.camera.right = 2.5;
    key.shadow.camera.top = 2.4;
    key.shadow.camera.bottom = -1.4;
    key.shadow.bias = -0.00035;
    key.shadow.normalBias = 0.022;
    this.scene.add(key, key.target);

    const warmFill = new THREE.DirectionalLight(0xffb27c, 0.38);
    warmFill.position.set(-2.2, 1.6, 1.1);
    warmFill.target.position.set(0, 0.9, -0.2);
    this.scene.add(warmFill, warmFill.target);

    const coolFill = new THREE.DirectionalLight(0x6d8dd6, 0.42);
    coolFill.position.set(-2.4, 1.8, -0.6);
    coolFill.target.position.set(0, 1.0, 0.2);
    this.scene.add(coolFill, coolFill.target);

    const rim = new THREE.SpotLight(0x9cc4ff, 16, 5, 0.58, 0.85, 1.7);
    rim.position.set(-1.15, 2.15, 1.9);
    rim.target.position.set(-0.02, 1.02, 0.15);
    this.scene.add(rim, rim.target);

    const lampLight = new THREE.SpotLight(0xffb46a, 22, 4.5, 0.68, 0.8, 1.7);
    lampLight.position.set(-0.885, 1.11, -0.115);
    lampLight.target.position.set(-0.4, DESK_Y, -0.12);
    lampLight.castShadow = false;
    this.scene.add(lampLight, lampLight.target);

    const monitorLight = new THREE.PointLight(0x7fb6ff, 3.1, 3.6, 2);
    monitorLight.position.set(SCREEN.x, SCREEN.y - 0.08, SCREEN.z + 0.48);
    this.scene.add(monitorLight);

    const pcLight = new THREE.PointLight(0x7288ff, 1.25, 1.3, 2);
    pcLight.position.set(0.83, 1.0, -0.24);
    this.scene.add(pcLight);

    // ambient bias glow on the slat wall behind the monitor
    const biasSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0x5d8bff,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      })
    );
    biasSprite.position.set(SCREEN.x, SCREEN.y + 0.02, -1.23);
    biasSprite.scale.set(2.55, 1.95, 1);
    this.scene.add(biasSprite);
    const biasSprite2 = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0x9a6bff,
        transparent: true,
        opacity: 0.18,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      })
    );
    biasSprite2.position.set(0.72, 1.5, -1.22);
    biasSprite2.scale.set(1.4, 1.5, 1);
    this.scene.add(biasSprite2);

    // thin status LED on the monitor chin
    const screenBarMat = new THREE.MeshBasicMaterial({ color: 0x7fdcff, toneMapped: false });
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.004), screenBarMat);
    bar.position.set(SCREEN.x - 0.18, SCREEN.y - SCREEN.h / 2 - 0.022, SCREEN.z + 0.004);
    this.scene.add(bar);

    return { monitorLight, lampLight, pcLight, biasSprite, biasSprite2, screenBarMat };
  }

  private initComposer(): void {
    try {
      const pr = this.renderer.getPixelRatio();
      const target = new THREE.WebGLRenderTarget(
        Math.max(2, Math.floor(this.width * pr)),
        Math.max(2, Math.floor(this.height * pr)),
        { type: THREE.HalfFloatType, samples: 4 }
      );
      const composer = new EffectComposer(this.renderer, target);
      composer.addPass(new RenderPass(this.scene, this.camera));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(this.width, this.height), 0.3, 0.55, 0.84));
      composer.addPass(new OutputPass());
      this.composer = composer;
    } catch {
      this.composer = null;
    }
  }

  // =========================================================================
  // Public API
  // =========================================================================

  resize(w: number, h: number): void {
    const width = Math.max(320, Math.floor(w));
    const height = Math.max(240, Math.floor(h));
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.composer?.setSize(width, height);
  }

  setCameraPose(pos: THREE.Vector3, target: THREE.Vector3, fov: number): void {
    this.camera.position.copy(pos);
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld();
  }

  getCameraPose(): { position: THREE.Vector3; target: THREE.Vector3; fov: number } {
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    return {
      position: this.camera.position.clone(),
      target: this.camera.position.clone().addScaledVector(dir, 2),
      fov: this.camera.fov,
    };
  }

  /** Project the active monitor display area to client-space CSS pixels. */
  getScreenQuad(): Array<{ x: number; y: number }> {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const hw = SCREEN.w / 2;
    const hh = SCREEN.h / 2;
    const corners = [
      [SCREEN.x - hw, SCREEN.y + hh],
      [SCREEN.x + hw, SCREEN.y + hh],
      [SCREEN.x + hw, SCREEN.y - hh],
      [SCREEN.x - hw, SCREEN.y - hh],
    ];
    corners.forEach(([x, y], i) => {
      this.screenCorners[i].set(x, y, SCREEN.z + 0.003);
      this.screenCorners[i].project(this.camera);
    });
    return this.screenCorners.map(v => ({
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
    }));
  }

  /** CSS pixel position of a world point (debug + framing checks). */
  worldToClient(p: THREE.Vector3): { x: number; y: number } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.tmpV2.copy(p).project(this.camera);
    return {
      x: rect.left + (this.tmpV2.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-this.tmpV2.y * 0.5 + 0.5) * rect.height,
    };
  }

  getHeadWorld(): THREE.Vector3 {
    return this.characterRoot.localToWorld(new THREE.Vector3(0, 1.19, 0.29));
  }

  setTelemetry(t: GameTelemetry): void {
    this.telemetry = t;
  }

  trigger(name: string): void {
    this.character.trigger(name);
    if (name === 'win') this.eventFlash = 1;
    else if (name === 'crash' || name === 'lose') this.eventFlash = -1;
    else this.flash = 1;
  }

  setCharacterVisible(v: boolean): void {
    this.characterRoot.visible = v;
  }

  update(nowMs: number, dt: number): void {
    this.now = nowMs / 1000;
    const t = this.now;
    const tel = this.telemetry;

    this.character.update(dt, t, {
      run: tel.run,
      rps: tel.rps,
      succ: tel.succ,
      pointerX: tel.pointerX,
      pointerY: tel.pointerY,
      pointerActive: nowMs - tel.pointerAt < 900,
      focus: false,
    });

    // keyboard tap animation
    if (this.keyboardKeys) {
      let any = false;
      for (let i = 0; i < this.keyEntries.length; i++) {
        const k = this.keyEntries[i];
        if (k.tap < k.tapDur) {
          k.tap += dt;
          const p = Math.sin(clamp(k.tap / k.tapDur, 0, 1) * Math.PI);
          this.dummy.position.set(k.x, 0.0268 - p * 0.0042, k.z);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.set(1, 1, 1);
          this.dummy.updateMatrix();
          this.keyboardKeys.setMatrixAt(i, this.dummy.matrix);
          any = true;
        }
      }
      if (any) this.keyboardKeys.instanceMatrix.needsUpdate = true;
    }

    // mouse drift with pointer
    const pointerRecent = nowMs - tel.pointerAt < 900;
    const targetMouseX = 0.175 + (pointerRecent ? tel.pointerX * 0.012 : 0);
    const targetMouseZ = -0.115 + (pointerRecent ? -tel.pointerY * 0.006 : 0);
    this.mouseGroup.position.x = damp(this.mouseGroup.position.x, targetMouseX, 5, dt);
    this.mouseGroup.position.z = damp(this.mouseGroup.position.z, targetMouseZ, 5, dt);

    // PC fan spin + RGB
    for (let i = 0; i < this.fans.length; i++) {
      const f = this.fans[i];
      f.blades.rotation.z -= dt * f.speed;
      const hue = (t * 0.035 + i * 0.12) % 1;
      this.tmpColor.setHSL(hue, 0.72, 0.58);
      f.ring.color.lerp(this.tmpColor, 1 - Math.exp(-dt * 1.6));
    }

    // monitor mood color
    let mood: THREE.Color;
    if (this.eventFlash < 0) mood = this.tmpColor.setHex(0xff5d6e);
    else if (this.eventFlash > 0) mood = this.tmpColor.setHex(0x67f0c2);
    else if (!tel.connected) mood = this.tmpColor.setHex(0x7d9cff);
    else if (!tel.run) mood = this.tmpColor.setHex(0x93a9ff);
    else if (tel.succ < 0.9) mood = this.tmpColor.setHex(0xff7b5c);
    else if (tel.succ < 0.97) mood = this.tmpColor.setHex(0xffc46b);
    else mood = this.tmpColor.setHex(0x6fd8ff);
    this.eventFlash = damp(this.eventFlash, 0, 2.2, dt);
    this.flash = Math.max(0, this.flash - dt * 2.2);

    this.monitorLight.color.lerp(mood, 1 - Math.exp(-dt * 2.4));
    const intensityBoost = (tel.run ? 1.05 : 0.8) + Math.max(0, this.eventFlash) * 1.6 + Math.max(0, -this.eventFlash) * 0.6;
    this.monitorLight.intensity = damp(this.monitorLight.intensity, 2.7 * intensityBoost, 3, dt);
    this.biasSprite.material.color.lerp(mood, 1 - Math.exp(-dt * 1.6));
    this.biasSprite.material.opacity = 0.27 + Math.max(0, this.eventFlash) * 0.2 + (tel.run ? 0.05 : 0);
    this.tmpColor2.setHex(0x9a6bff);
    this.biasSprite2.material.color.lerp(this.tmpColor2, 1 - Math.exp(-dt * 1.2));
    this.biasSprite2.material.opacity = 0.13 + 0.05 * Math.sin(t * 0.8);
    this.screenBarMat.color.lerp(mood, 1 - Math.exp(-dt * 3));
    this.lampLight.intensity = 21 + Math.sin(t * 8.3) * 0.12 + Math.sin(t * 23.1) * 0.05;

    // steam
    for (let i = 0; i < this.steamSprites.length; i++) {
      const s = this.steamSprites[i];
      const phase = (t * 0.22 + i * 0.25) % 1;
      s.position.y = DESK_Y + 0.105 + phase * 0.17;
      s.position.x = 0.57 + Math.sin(phase * 6.2 + i * 1.4) * 0.018 + (i - 1.5) * 0.006;
      const sc = 0.035 + phase * 0.075;
      s.scale.set(sc, sc, 1);
      (s.material as THREE.SpriteMaterial).opacity = Math.sin(phase * Math.PI) * 0.11;
    }

    // dust motes
    if (this.dust) {
      const pos = this.dust.geometry.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < arr.length / 3; i++) {
        const b = i * 3;
        arr[b] = this.dustBase[b] + Math.sin(t * 0.11 + i * 1.7) * 0.09;
        arr[b + 1] = this.dustBase[b + 1] + Math.sin(t * 0.07 + i * 2.3) * 0.05;
        arr[b + 2] = this.dustBase[b + 2] + Math.cos(t * 0.09 + i * 1.3) * 0.06;
      }
      pos.needsUpdate = true;
    }
  }

  render(nowMs: number, dt: number): void {
    this.update(nowMs, dt);
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
