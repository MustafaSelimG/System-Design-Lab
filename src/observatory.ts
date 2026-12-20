import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { LN, LN_DETAIL, LX, LY, TY, UN } from './constants.ts';
import { NODE_BRAND, drawLogoContained, getLogoImage, onLogosLoaded, renderNodeSvg } from './logos.ts';
import { accentForType, buildNodeHardware, type NodeRig } from './node-models.ts';
import { scalingTag } from './scaling.ts';
import { clamp, type Game } from './sim.ts';
import type { NodeTypeId, SimEdge, SimNode } from './types.ts';
import {
  PACKET_LIMIT,
  PACKET_TRAIL_GAP,
  PACKET_TRAIL_SEGMENTS,
  type RingEffect,
  type VfxSystem,
} from './vfx.ts';

const COL_SPAN = 160;
const COL_WORLD = 2.2;
export const WORLD_SCALE_Y = 80;
export const WORLD_SCALE_X = COL_SPAN / COL_WORLD;
export const wx = (bx: number): number => (bx - 480) / WORLD_SCALE_X;
export const wy = (by: number): number => (270 - by) / WORLD_SCALE_Y;

export type StageViewMode = 'depth' | 'front';

export interface DraftWire {
  from: SimNode;
  boardX: number;
  boardY: number;
  snapNode: SimNode | null;
  fromPort?: 'in' | 'out';
}

export interface StageRenderInput {
  selectedNode: SimNode | null;
  selectedEdge: SimEdge | null;
  draft: DraftWire | null;
  linkFrom: SimNode | null;
}

export interface HoverState {
  node: SimNode | null;
  edge: SimEdge | null;
  port: { node: SimNode; side: 'in' | 'out' } | null;
}

export type Tone = 'idle' | 'fine' | 'busy' | 'over' | 'selected';

const PORT_DX = 0.69;
const PORT_DY = -0.11;
const ATTACH_DX = 0.74;
const NODE_Z = 0.16;
const NODE_SCALE = 1.24;
const PORT_WX = PORT_DX * NODE_SCALE;
const PORT_WY = PORT_DY * NODE_SCALE;
const ATTACH_WX = ATTACH_DX * NODE_SCALE;
const NODE_FRONT_Z = NODE_Z + 0.2 * NODE_SCALE;
const LABEL_Y = 0.64;
const LABEL_DROP = 0.64;
const NODE_BODY_W = 1.16;
const NODE_BODY_H = 0.9;
const LAYER_W = 1.94;
const LAYER_H = 6.2;
const LAYER_Y = -0.35;
const LAYER_Z = -0.85;
const LAYER_ACCENTS = ['#818cf8', '#38bdf8', '#22d3ee', '#34d399', '#fbbf24', '#f472b6'];
const LAYER_NAMES = LN.map(name => name.toUpperCase());
const TONE_HEX: Record<Tone, number> = {
  idle: 0x5b6c94,
  fine: 0x34d399,
  busy: 0xfbbf24,
  over: 0xfb7185,
  selected: 0x7dd3fc,
};
const TONE_CSS: Record<Tone, string> = {
  idle: '#5b6c94',
  fine: '#34d399',
  busy: '#fbbf24',
  over: '#fb7185',
  selected: '#7dd3fc',
};
const NODE_SHORT: Partial<Record<NodeTypeId, string>> = {
  ch: 'Shard Router',
  cb: 'Circuit Breaker',
  lb: 'Load Balancer',
  rl: 'Rate Limiter',
  rep: 'Read Replica',
  api: 'API Service',
  redis: 'Redis Cache',
};

const FONT_DISP = '"Space Grotesk", "Plus Jakarta Sans", system-ui, sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';

function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  const num = parseInt(full, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function fmtRpsShort(v: number): string {
  if (!Number.isFinite(v)) return '∞';
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(v >= 10_000_000 ? 0 : 1)}M`;
  if (v >= 1000) {
    const k = v / 1000;
    return `${k >= 100 ? Math.round(k) : k.toFixed(k % 1 === 0 ? 0 : 1)}k`;
  }
  return `${Math.round(v)}`;
}

function healthTone(u: number, active: boolean): Tone {
  if (!active) return 'idle';
  return u > 0.95 ? 'over' : u > 0.7 ? 'busy' : 'fine';
}

function loadColorCss(u: number, active: boolean): string {
  const tone = healthTone(u, active);
  return tone === 'fine' ? '#34d399' : tone === 'busy' ? '#fbbf24' : tone === 'over' ? '#fb7185' : '#7c8db5';
}

function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  start: number,
  weight: string,
  family: string,
  min = 22
): number {
  let size = start;
  ctx.font = `${weight} ${size}px ${family}`;
  while (ctx.measureText(text).width > maxW && size > min) {
    size -= 2;
    ctx.font = `${weight} ${size}px ${family}`;
  }
  return size;
}

interface LayerVisual {
  cx: number;
  accent: THREE.Color;
  glass: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  edges: THREE.LineSegments<THREE.EdgesGeometry, THREE.LineBasicMaterial>;
  topBar: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  bottomBar: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  blueprint: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  bpCanvas: HTMLCanvasElement;
  bpTex: THREE.CanvasTexture;
  scan: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  padRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  padFill: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  chip: HTMLDivElement;
  chipState: HTMLSpanElement;
  open: boolean | null;
  bpKey: string;
  phase: number;
  activity: number;
}

interface NodeVisual {
  group: THREE.Group;
  hit: THREE.Mesh;
  rig: NodeRig;
  glow: THREE.Sprite;
  shadow: THREE.Sprite;
  selRing: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  portIn: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  portOut: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  portMatIn: THREE.MeshBasicMaterial;
  portMatOut: THREE.MeshBasicMaterial;
  haloIn: THREE.Sprite;
  haloOut: THREE.Sprite;
  label: HTMLDivElement;
  labelName: HTMLSpanElement;
  labelSub: HTMLSpanElement;
  labelDot: HTMLSpanElement;
  labelBar: HTMLElement;
  labelSig: string;
  sig: string;
  zBase: number;
  lift: number;
  spinAngle: number;
}

interface EdgeVisual {
  curve: THREE.CubicBezierCurve3;
  geoKey: string;
  core: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  halo: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  arrowA: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>;
  arrowB: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>;
  arrowMat: THREE.MeshBasicMaterial;
  badge: HTMLButtonElement;
  badgeText: HTMLSpanElement;
  badgeTone: string;
  badgeLabel: string;
  color: string;
  projected: Array<{ x: number; y: number }>;
}

const TUBE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const TUBE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uActive;
  uniform float uSpeed;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float x = vUv.x;
    float wave = 0.5 + 0.5 * sin(x * 26.0 - uTime * uSpeed);
    float wave2 = 0.5 + 0.5 * sin(x * 9.0 - uTime * uSpeed * 0.55 + 2.1);
    float energy = wave * wave2;
    vec3 col = mix(uColor * 0.9, uColor * (1.12 + 0.68 * smoothstep(0.22, 0.95, energy)), uActive);
    float alpha = uOpacity * mix(0.92, 0.74 + 0.45 * smoothstep(0.2, 0.9, energy), uActive);
    gl_FragColor = vec4(col, alpha);
  }
`;

const SKY_VERT = /* glsl */ `
  varying vec3 vPos;
  void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec3 vPos;
  void main() {
    vec3 d = normalize(vPos);
    float h = d.y * 0.5 + 0.5;
    vec3 bottom = vec3(0.006, 0.010, 0.030);
    vec3 mid = vec3(0.011, 0.026, 0.074);
    vec3 top = vec3(0.006, 0.012, 0.036);
    vec3 col = mix(bottom, mid, smoothstep(0.12, 0.55, h));
    col = mix(col, top, smoothstep(0.55, 1.0, h));
    float w1 = sin(d.x * 3.1 + uTime * 0.05) * 0.5 + 0.5;
    float w2 = sin(d.x * 5.3 - d.y * 2.2 - uTime * 0.075) * 0.5 + 0.5;
    float band = exp(-pow((h - 0.58) * 5.4, 2.0));
    col += vec3(0.022, 0.10, 0.19) * band * (0.32 + 0.48 * w1);
    float band2 = exp(-pow((h - 0.46) * 7.4, 2.0));
    col += vec3(0.12, 0.05, 0.20) * band2 * (0.22 + 0.34 * w2);
    col += vec3(0.018, 0.048, 0.10) * exp(-pow((h - 0.42) * 9.0, 2.0));
    gl_FragColor = vec4(col, 1.0);
  }
`;

export class ObservatoryScene {
  readonly root: HTMLElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly hover: HoverState = { node: null, edge: null, port: null };
  readonly isMobile: boolean;

  zoom = 1;
  viewMode: StageViewMode = 'depth';

  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private width = 800;
  private height = 600;
  private baseDist = 18;
  private zoomCur = 1;
  private panX = 0;
  private panY = 0;
  private panCurX = 0;
  private panCurY = 0;
  private yawCur = 0.17;
  private pitchCur = 0.085;
  private pointerNX = 0;
  private pointerNY = 0;
  private shakeT = 0;
  private lastTime = 0;

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly boardPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private readonly hitVec = new THREE.Vector3();
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpV2 = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();
  private readonly dummy = new THREE.Object3D();
  private readonly UP = new THREE.Vector3(0, 1, 0);

  private readonly glowTex: THREE.CanvasTexture;
  private readonly shadowTex: THREE.CanvasTexture;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly auroraSprites: Array<{ sprite: THREE.Sprite; baseY: number; phase: number }> = [];
  private readonly layers: LayerVisual[] = [];
  private readonly nodeMap = new Map<SimNode, NodeVisual>();
  private readonly edgeMap = new Map<SimEdge, EdgeVisual>();
  private readonly pickBodies: THREE.Mesh[] = [];
  private readonly ringPool: Array<THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>> = [];

  private readonly labelsEl: HTMLDivElement;
  private readonly draftTipEl: HTMLDivElement;
  private readonly packetMesh: THREE.InstancedMesh;
  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly draftDots: THREE.InstancedMesh;
  private readonly draftArrow: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>;
  private readonly snapRing: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  private readonly coneGeo: THREE.ConeGeometry;
  private readonly edgeTime = { value: 0 };

  private currentGame: Game | null = null;
  private readonly disposeLogos: () => void;

  constructor(container: HTMLElement) {
    this.root = container;
    this.isMobile = window.matchMedia('(pointer:coarse)').matches || window.innerWidth < 760;
    this.root.classList.add('observatory');

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x040814);
    this.scene.fog = new THREE.FogExp2(0x040814, 0.012);

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 140);
    this.camera.position.set(0, 1.4, 18);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: false,
    });
    this.renderer.setPixelRatio(Math.min(this.isMobile ? 1.5 : 2, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const canvas = this.renderer.domElement;
    canvas.classList.add('observatory-canvas');
    container.appendChild(canvas);

    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new RoomEnvironment(this.renderer);
      this.scene.environment = pmrem.fromScene(envScene, 0.04).texture;
      pmrem.dispose();
    } catch {
      // Studio reflections are an enhancement; lighting fallback still works.
    }

    this.labelsEl = document.createElement('div');
    this.labelsEl.className = 'stage-labels';
    container.appendChild(this.labelsEl);

    this.draftTipEl = document.createElement('div');
    this.draftTipEl.className = 'draft-tip';
    this.draftTipEl.style.display = 'none';
    this.labelsEl.appendChild(this.draftTipEl);

    this.glowTex = this.makeGlowTexture();
    this.shadowTex = this.makeShadowTexture();
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });

    this.coneGeo = new THREE.ConeGeometry(0.145, 0.38, 8);

    this.buildEnvironment();
    this.buildLayers();
    // Repaint blueprint sheets once the real brand logos finish decoding.
    this.disposeLogos = onLogosLoaded(() => {
      for (const lv of this.layers) lv.bpKey = '';
    });

    this.packetMesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: this.glowTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      }),
      PACKET_LIMIT * PACKET_TRAIL_SEGMENTS
    );
    this.packetMesh.frustumCulled = false;
    this.packetMesh.renderOrder = 6;
    this.scene.add(this.packetMesh);

    this.sparkMesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: this.glowTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      }),
      320
    );
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.renderOrder = 7;
    this.scene.add(this.sparkMesh);
    this.initInstancedColors(this.packetMesh, PACKET_LIMIT * PACKET_TRAIL_SEGMENTS);
    this.initInstancedColors(this.sparkMesh, 320);

    this.draftDots = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: this.glowTex,
        color: 0x9fe2ff,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      }),
      24
    );
    this.draftDots.frustumCulled = false;
    this.draftDots.renderOrder = 8;
    this.draftDots.visible = false;
    this.scene.add(this.draftDots);

    this.draftArrow = new THREE.Mesh(
      this.coneGeo,
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, toneMapped: false, fog: false })
    );
    this.draftArrow.visible = false;
    this.scene.add(this.draftArrow);

    this.snapRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.64, 0.03, 8, 48),
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      })
    );
    this.snapRing.visible = false;
    this.scene.add(this.snapRing);

    for (let i = 0; i < 10; i++) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.84, 1.0, 48),
        new THREE.MeshBasicMaterial({
          color: 0x7dd3fc,
          transparent: true,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
          fog: false,
        })
      );
      ring.visible = false;
      ring.renderOrder = 5;
      this.scene.add(ring);
      this.ringPool.push(ring);
    }

    this.resizeToContainer();
    this.initComposer();
    this.fitToViewport();
    this.updateCamera(0, 0);

    if (typeof document !== 'undefined' && 'fonts' in document) {
      document.fonts.ready.then(() => {
        for (const vis of this.nodeMap.values()) vis.sig = '';
        for (const lv of this.layers) lv.bpKey = '';
      });
    }
  }

  private initInstancedColors(mesh: THREE.InstancedMesh, count: number): void {
    const black = new THREE.Color(0x000000);
    for (let i = 0; i < count; i++) {
      mesh.setColorAt(i, black);
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  private makeGlowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.22, 'rgba(255,255,255,0.72)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.2)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private makeShadowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)');
    gr.addColorStop(0.45, 'rgba(255,255,255,0.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // ---- Environment ---------------------------------------------------------

  private buildEnvironment(): void {
    const sky = new THREE.Mesh(new THREE.SphereGeometry(60, 24, 16), this.skyMat);
    sky.frustumCulled = false;
    this.scene.add(sky);

    this.scene.add(new THREE.HemisphereLight(0x8ec5ff, 0x080d1e, 0.6));
    const key = new THREE.DirectionalLight(0xe6efff, 1.75);
    key.position.set(-4, 6, 8);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x4cc9ff, 1.05);
    rim.position.set(5, 2, -4);
    this.scene.add(rim);
    const violet = new THREE.DirectionalLight(0x9a7bff, 0.55);
    violet.position.set(-6, -1, 4);
    this.scene.add(violet);
    const under = new THREE.DirectionalLight(0x2f6bff, 0.45);
    under.position.set(1, -5, 5);
    this.scene.add(under);

    // Bounded starfield & stage backdrop behind the 6-layer arena
    const starCount = this.isMobile ? 90 : 160;
    const starGeo = new THREE.BufferGeometry();
    const pos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 16;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 8.5 + 0.2;
      pos[i * 3 + 2] = -1.6 - Math.random() * 4.5;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.scene.add(
      new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({
          color: 0x9ecbff,
          size: 0.055,
          transparent: true,
          opacity: 0.38,
          depthWrite: false,
          fog: false,
          sizeAttenuation: true,
        })
      )
    );

    const stageW = 14.8;
    const stageH = 7.4;
    const backdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(stageW, stageH),
      new THREE.MeshBasicMaterial({
        color: 0x07122a,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      })
    );
    backdrop.position.set(0, LAYER_Y, LAYER_Z - 0.55);
    backdrop.renderOrder = -6;
    this.scene.add(backdrop);

    const backdropFrame = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(stageW, stageH, 0.02)),
      new THREE.LineBasicMaterial({ color: 0x26457d, transparent: true, opacity: 0.42 })
    );
    backdropFrame.position.set(0, LAYER_Y, LAYER_Z - 0.54);
    this.scene.add(backdropFrame);

    // Bounded aurora glow contained within the layer arena
    const auroraDefs: Array<{ c: number; x: number; y: number; z: number; s: number; o: number }> = [
      { c: 0x2f7fff, x: -4.2, y: 1.4, z: -2.2, s: 7.5, o: 0.055 },
      { c: 0x19d3ff, x: 4.0, y: 0.8, z: -2.4, s: 7.8, o: 0.045 },
      { c: 0x8b5cf6, x: 0.0, y: -0.6, z: -2.6, s: 8.5, o: 0.045 },
    ];
    for (const d of auroraDefs) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: d.c,
          transparent: true,
          opacity: d.o,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        })
      );
      sp.position.set(d.x, d.y, d.z);
      sp.scale.set(d.s, d.s * 0.65, 1);
      sp.renderOrder = -8;
      this.scene.add(sp);
      this.auroraSprites.push({ sprite: sp, baseY: d.y, phase: Math.random() * 6.28 });
    }

    // Bounded stage deck & quiet obsidian outer floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 54),
      new THREE.MeshStandardMaterial({ color: 0x03050c, roughness: 0.72, metalness: 0.25, envMapIntensity: 0.15 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -3.45, -1);
    this.scene.add(floor);

    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(stageW, 0.12, 4.4),
      new THREE.MeshStandardMaterial({ color: 0x071126, roughness: 0.45, metalness: 0.5, envMapIntensity: 0.4 })
    );
    deck.position.set(0, -3.4, 0.35);
    this.scene.add(deck);

    const deckFrame = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(stageW, 0.12, 4.4)),
      new THREE.LineBasicMaterial({ color: 0x26457d, transparent: true, opacity: 0.55 })
    );
    deckFrame.position.copy(deck.position);
    this.scene.add(deckFrame);

    const grid = new THREE.GridHelper(14.6, 18, 0x1e3b76, 0x0d1f44);
    grid.position.set(0, -3.33, 0.35);
    grid.scale.set(1, 1, 4.2 / 14.6);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.42;
    this.scene.add(grid);
  }

  private buildLayers(): void {
    const unlockKeys = Object.keys(UN) as Array<Exclude<NodeTypeId, 'client'>>;
    for (let i = 0; i < 6; i++) {
      const cx = wx(LX[i]);
      const accent = new THREE.Color(LAYER_ACCENTS[i]);
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0x0b1a3c,
        emissive: accent.clone().multiplyScalar(0.22),
        emissiveIntensity: 0.6,
        roughness: 0.36,
        metalness: 0.28,
        envMapIntensity: 0.3,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      });
      const glass = new THREE.Mesh(new THREE.BoxGeometry(LAYER_W, LAYER_H, 0.16), glassMat);
      glass.position.set(cx, LAYER_Y, LAYER_Z);
      glass.renderOrder = -3;
      this.scene.add(glass);

      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(LAYER_W, LAYER_H, 0.16)),
        new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: 0.38, fog: false })
      );
      edges.position.copy(glass.position);
      this.scene.add(edges);

      const barMat = () =>
        new THREE.MeshBasicMaterial({
          color: accent,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
          fog: false,
        });
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(LAYER_W, 0.026, 0.2), barMat());
      topBar.position.set(cx, LAYER_Y + LAYER_H / 2, LAYER_Z);
      this.scene.add(topBar);
      const bottomBar = new THREE.Mesh(new THREE.BoxGeometry(LAYER_W, 0.026, 0.2), barMat());
      bottomBar.position.set(cx, LAYER_Y - LAYER_H / 2, LAYER_Z);
      this.scene.add(bottomBar);

      const bpCanvas = document.createElement('canvas');
      bpCanvas.width = 512;
      bpCanvas.height = 1792;
      const bpTex = new THREE.CanvasTexture(bpCanvas);
      bpTex.colorSpace = THREE.SRGBColorSpace;
      bpTex.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
      const blueprint = new THREE.Mesh(
        new THREE.PlaneGeometry(1.88, 6.14),
        new THREE.MeshBasicMaterial({
          map: bpTex,
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
          toneMapped: false,
          fog: false,
        })
      );
      blueprint.position.set(cx, LAYER_Y, LAYER_Z + 0.086);
      blueprint.renderOrder = -2;
      this.scene.add(blueprint);

      const scan = new THREE.Mesh(
        new THREE.PlaneGeometry(1.88, 0.035),
        new THREE.MeshBasicMaterial({
          color: accent,
          transparent: true,
          opacity: 0.4,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
          fog: false,
        })
      );
      scan.position.set(cx, LAYER_Y, LAYER_Z + 0.11);
      this.scene.add(scan);

      const padRing = new THREE.Mesh(
        new THREE.RingGeometry(0.66, 0.8, 48),
        new THREE.MeshBasicMaterial({
          color: accent,
          transparent: true,
          opacity: 0.4,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
          fog: false,
        })
      );
      padRing.rotation.x = -Math.PI / 2;
      padRing.position.set(cx, -3.4, LAYER_Z + 0.7);
      this.scene.add(padRing);

      const padFill = new THREE.Mesh(
        new THREE.CircleGeometry(0.66, 40),
        new THREE.MeshBasicMaterial({
          color: accent,
          transparent: true,
          opacity: 0.08,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
          fog: false,
        })
      );
      padFill.rotation.x = -Math.PI / 2;
      padFill.position.set(cx, -3.4, LAYER_Z + 0.7);
      this.scene.add(padFill);

      // DOM layer chip
      const chip = document.createElement('div');
      chip.className = 'layer-chip';
      chip.style.setProperty('--lc', LAYER_ACCENTS[i]);
      chip.innerHTML = `<span class="lc-idx">${String(i + 1).padStart(2, '0')}</span><span class="lc-name">${LAYER_NAMES[i]}</span><span class="lc-state"></span>`;
      chip.title = `${LN[i]}: ${LN_DETAIL[i]}`;
      this.labelsEl.appendChild(chip);
      const chipState = chip.querySelector<HTMLSpanElement>('.lc-state')!;

      this.layers.push({
        cx,
        accent,
        glass,
        edges,
        topBar,
        bottomBar,
        blueprint,
        bpCanvas,
        bpTex,
        scan,
        padRing,
        padFill,
        chip,
        chipState,
        open: null,
        bpKey: '',
        phase: i * 0.57,
        activity: 0,
      });
      void unlockKeys;
    }
  }

  private paintBlueprint(lv: LayerVisual, index: number, open: boolean, game: Game): void {
    const ctx = lv.bpCanvas.getContext('2d');
    if (!ctx) return;
    const S = 2;
    const W = lv.bpCanvas.width / S;
    const H = lv.bpCanvas.height / S;
    const accent = LAYER_ACCENTS[index];
    ctx.save();
    ctx.setTransform(S, 0, 0, S, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // Soft accent wash at the top of the sheet
    const wash = ctx.createLinearGradient(0, 0, 0, H * 0.55);
    wash.addColorStop(0, hexToRgba(accent, open ? 0.14 : 0.035));
    wash.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, W, H);

    // Faint technical grid
    ctx.lineWidth = 1;
    ctx.strokeStyle = open ? 'rgba(140, 175, 240, 0.075)' : 'rgba(120, 135, 170, 0.04)';
    for (let gy = 32; gy < H; gy += 32) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(W, gy);
      ctx.stroke();
    }
    for (let gx = 32; gx < W; gx += 32) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, H);
      ctx.stroke();
    }

    // Corner ticks
    ctx.strokeStyle = open ? hexToRgba(accent, 0.5) : 'rgba(120, 135, 170, 0.2)';
    ctx.lineWidth = 2;
    const tk = 16;
    for (const [cx, cy, sx, sy] of [
      [10, 10, 1, 1],
      [W - 10, 10, -1, 1],
      [10, H - 10, 1, -1],
      [W - 10, H - 10, -1, -1],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * tk, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + sy * tk);
      ctx.stroke();
    }

    // Ghost numeral
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `800 96px ${FONT_DISP}`;
    ctx.fillStyle = open ? hexToRgba(accent, 0.32) : 'rgba(120, 135, 170, 0.16)';
    ctx.fillText(String(index + 1).padStart(2, '0'), 20, 30);
    ctx.font = `700 18px ${FONT_MONO}`;
    ctx.fillStyle = open ? hexToRgba(accent, 0.88) : 'rgba(186, 200, 232, 0.72)';
    ctx.fillText(open ? 'LAYER · ONLINE' : 'LAYER · LOCKED', 24, 134);

    // Role summary: names the distinct roles grouped into this column (so a cache is never confused with a broker)
    ctx.font = `600 11.5px ${FONT_MONO}`;
    ctx.fillStyle = open ? 'rgba(214, 226, 250, 0.82)' : 'rgba(150, 164, 196, 0.55)';
    const detailMaxW = W - 48;
    let detailLine = '';
    let detailY = 168;
    for (const part of (LN_DETAIL[index] ?? '').toUpperCase().split(' · ')) {
      const next = detailLine ? `${detailLine} · ${part}` : part;
      if (ctx.measureText(next).width > detailMaxW && detailLine) {
        ctx.fillText(detailLine, 24, detailY);
        detailY += 17;
        detailLine = part;
      } else {
        detailLine = next;
      }
    }
    if (detailLine) ctx.fillText(detailLine, 24, detailY);

    // Type list in this layer
    const types = (Object.keys(TY) as NodeTypeId[])
      .filter(t => LY[t] === index)
      .sort((a, b) => (a === 'client' ? -1 : b === 'client' ? 1 : (UN[a as Exclude<NodeTypeId, 'client'>] ?? 0) - (UN[b as Exclude<NodeTypeId, 'client'>] ?? 0)));
    const rowH = 44;
    const gap = 10;
    let y = H - 30 - types.length * (rowH + gap);

    ctx.font = `700 17px ${FONT_MONO}`;
    ctx.fillStyle = open ? 'rgba(178, 205, 246, 0.52)' : 'rgba(130, 142, 170, 0.32)';
    ctx.fillText('COMPONENTS', 24, y - 32);
    ctx.strokeStyle = open ? hexToRgba(accent, 0.28) : 'rgba(120, 135, 170, 0.15)';
    ctx.beginPath();
    ctx.moveTo(24, y - 8);
    ctx.lineTo(W - 24, y - 8);
    ctx.stroke();

    for (const t of types) {
      const def = TY[t];
      const brand = NODE_BRAND[t];
      const on = open && (t === 'client' || game.unlocked(t as Exclude<NodeTypeId, 'client'>));
      ctx.beginPath();
      ctx.roundRect(18, y, W - 36, rowH, 12);
      ctx.fillStyle = on ? hexToRgba(def.c, 0.2) : 'rgba(110, 125, 160, 0.07)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = on ? hexToRgba(def.c, 0.58) : 'rgba(120, 135, 170, 0.16)';
      ctx.stroke();

      // Real app logo tile
      const tile = 36;
      const tx = 22;
      const ty = y + 4;
      ctx.beginPath();
      ctx.roundRect(tx, ty, tile, tile, 11);
      ctx.fillStyle = on ? 'rgba(6, 12, 27, 0.94)' : 'rgba(8, 14, 30, 0.55)';
      ctx.fill();
      if (on) {
        const glow = ctx.createRadialGradient(tx + tile / 2, ty + tile / 2, 2, tx + tile / 2, ty + tile / 2, tile * 0.62);
        glow.addColorStop(0, hexToRgba(brand.accent, 0.24));
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = glow;
        ctx.fill();
      }
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = on ? hexToRgba(brand.accent, 0.82) : 'rgba(120, 135, 170, 0.22)';
      ctx.stroke();

      const img = getLogoImage(brand.file);
      if (img) {
        ctx.save();
        if (!on) ctx.globalAlpha = 0.36;
        drawLogoContained(ctx, img, tx + 6, ty + 6, tile - 12, tile - 12);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(tx + tile / 2, ty + tile / 2, 8, 0, Math.PI * 2);
        ctx.fillStyle = on ? brand.accent : 'rgba(130, 142, 170, 0.5)';
        ctx.fill();
      }

      const label = NODE_SHORT[t] ?? def.n;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.font = `600 16.5px ${FONT_DISP}`;
      ctx.fillStyle = on ? '#eef4ff' : 'rgba(192, 204, 228, 0.78)';
      ctx.fillText(label, 68, y + 21, W - (on ? 92 : 132));
      ctx.font = `700 10px ${FONT_MONO}`;
      ctx.fillStyle = on ? hexToRgba(brand.accent, 0.95) : 'rgba(170, 184, 214, 0.72)';
      ctx.fillText(brand.label.toUpperCase(), 68, y + 35, W - (on ? 92 : 132));
      if (!on) {
        ctx.textAlign = 'right';
        ctx.font = `700 11px ${FONT_MONO}`;
        ctx.fillStyle = 'rgba(186, 200, 232, 0.72)';
        ctx.fillText('LOCK', W - 26, y + 25);
      }
      ctx.textBaseline = 'top';
      y += rowH + gap;
    }
    ctx.restore();
    lv.bpTex.needsUpdate = true;
  }

  // ---- Camera, fit & projection --------------------------------------------

  private resizeToContainer(): void {
    const w = Math.max(240, this.root.clientWidth || 800);
    const h = Math.max(200, this.root.clientHeight || 600);
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.composer?.setSize(w, h);
    this.baseDist = this.computeBaseDistance();
  }

  private computeBaseDistance(): number {
    const w = this.width;
    const h = this.height;
    const padX = w < 700 ? 8 : 16;
    const padTop = 78;
    const padBottom = 86;
    const usableW = Math.max(140, w - padX * 2);
    const usableH = Math.max(140, h - padTop - padBottom);
    const halfFov = (this.camera.fov * Math.PI) / 360;
    const tan = Math.tan(halfFov);
    const worldW = 12.5;
    const worldH = 6.5;
    const dW = (worldW * h) / (2 * tan * usableW);
    const dH = (worldH * h) / (2 * tan * usableH);
    return Math.max(dW, dH) * 1.02;
  }

  private initComposer(): void {
    if (this.isMobile) return;
    try {
      const pr = this.renderer.getPixelRatio();
      const target = new THREE.WebGLRenderTarget(
        Math.max(2, Math.floor(this.width * pr)),
        Math.max(2, Math.floor(this.height * pr)),
        { type: THREE.HalfFloatType, samples: 4 }
      );
      const composer = new EffectComposer(this.renderer, target);
      composer.addPass(new RenderPass(this.scene, this.camera));
      const bloom = new UnrealBloomPass(new THREE.Vector2(this.width, this.height), 0.22, 0.45, 0.92);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      this.composer = composer;
      this.bloom = bloom;
    } catch {
      // Fall back to direct rendering when post-processing is unavailable.
    }
  }

  setViewMode(mode: StageViewMode): void {
    this.viewMode = mode;
    this.root.dataset.view = mode;
  }

  fitToViewport(_game?: Game): void {
    this.resizeToContainer();
    this.baseDist = this.computeBaseDistance();
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
  }

  zoomAt(clientX: number, clientY: number, factor: number): void {
    const before = this.screenToBoard(clientX, clientY);
    const p0x = wx(before.x);
    const p0y = wy(before.y);
    const next = clamp(this.zoom * factor, 0.62, 2.4);
    if (next === this.zoom) return;
    const ratio = this.zoom / next;
    this.panX = clamp(p0x - (p0x - this.panX) * ratio, -5.2, 5.2);
    this.panY = clamp(p0y - (p0y - this.panY) * ratio, -3.6, 3.6);
    this.zoom = next;
  }

  zoomByCenter(factor: number): void {
    const rect = this.root.getBoundingClientRect();
    this.zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
  }

  panBy(dx: number, dy: number): void {
    const worldPerPx = (2 * (this.baseDist / Math.max(0.2, this.zoom)) * Math.tan((this.camera.fov * Math.PI) / 360)) / Math.max(1, this.height);
    this.panX = clamp(this.panX - dx * worldPerPx, -5.2, 5.2);
    this.panY = clamp(this.panY + dy * worldPerPx, -3.6, 3.6);
  }

  setPointer(clientX: number, clientY: number): void {
    const rect = this.root.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNX = clamp(((clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    this.pointerNY = clamp(((clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
  }

  clearPointer(): void {
    this.pointerNX = 0;
    this.pointerNY = 0;
  }

  shake(): void {
    this.shakeT = 1;
  }

  private updateCamera(dt: number, now: number): void {
    const k = 1 - Math.exp(-Math.max(0.001, dt) * 10);
    this.zoomCur += (this.zoom - this.zoomCur) * k;
    this.panCurX += (this.panX - this.panCurX) * k;
    this.panCurY += (this.panY - this.panCurY) * k;

    const depth = this.viewMode === 'depth';
    const yawTarget = (depth ? 0.17 : 0.0) + this.pointerNX * (depth ? 0.026 : 0.012);
    const pitchTarget = (depth ? 0.085 : 0.0) - this.pointerNY * (depth ? 0.022 : 0.01);
    this.yawCur += (yawTarget - this.yawCur) * k;
    this.pitchCur += (pitchTarget - this.pitchCur) * k;

    const dist = this.baseDist / Math.max(0.2, this.zoomCur);
    const focus = this.tmpV.set(this.panCurX, this.panCurY + 0.04, 0);
    const cosP = Math.cos(this.pitchCur);
    let shx = 0;
    let shy = 0;
    if (this.shakeT > 0) {
      this.shakeT = Math.max(0, this.shakeT - dt * 2.6);
      const amp = this.shakeT * 0.16;
      shx = Math.sin(now * 0.055) * amp;
      shy = Math.cos(now * 0.07) * amp;
    }
    this.camera.position.set(
      focus.x + Math.sin(this.yawCur) * cosP * dist + shx,
      focus.y + Math.sin(this.pitchCur) * dist + shy,
      focus.z + Math.cos(this.yawCur) * cosP * dist
    );
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(focus);
    this.camera.updateMatrixWorld();
    this.camera.updateProjectionMatrix();
  }

  screenToBoard(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    this.ndc.set(((clientX - rect.left) / w) * 2 - 1, -((clientY - rect.top) / h) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    this.raycaster.ray.intersectPlane(this.boardPlane, this.hitVec);
    return { x: this.hitVec.x * WORLD_SCALE_X + 480, y: 270 - this.hitVec.y * WORLD_SCALE_Y };
  }

  boardToClient(x: number, y: number, z = 0.3): { x: number; y: number } {
    const rect = this.root.getBoundingClientRect();
    this.tmpV2.set(wx(x), wy(y), z).project(this.camera);
    return {
      x: rect.left + (this.tmpV2.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-this.tmpV2.y * 0.5 + 0.5) * rect.height,
    };
  }

  private projectWorld(x: number, y: number, z: number, rect: DOMRect): { x: number; y: number } {
    this.tmpV2.set(x, y, z).project(this.camera);
    return {
      x: (this.tmpV2.x * 0.5 + 0.5) * rect.width,
      y: (-this.tmpV2.y * 0.5 + 0.5) * rect.height,
    };
  }

  getWireMidpointClient(edge: SimEdge): { x: number; y: number } {
    let vis = this.edgeMap.get(edge);
    if (!vis) {
      const p = this.makeEdgeCurve(edge.a, edge.b, 0);
      vis = { curve: p } as EdgeVisual;
    }
    const p = vis.curve.getPoint(0.5);
    const rect = this.root.getBoundingClientRect();
    this.tmpV2.copy(p).project(this.camera);
    return {
      x: rect.left + (this.tmpV2.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-this.tmpV2.y * 0.5 + 0.5) * rect.height,
    };
  }

  // ---- Picking ---------------------------------------------------------------

  pickPort(clientX: number, clientY: number, game: Game): { node: SimNode; side: 'in' | 'out' } | null {
    const rect = this.root.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    let best: { node: SimNode; side: 'in' | 'out' } | null = null;
    let bestD = this.isMobile ? 36 : 26;
    for (const node of game.N) {
      const vis = this.nodeMap.get(node);
      for (const side of ['in', 'out'] as const) {
        let wx0 = wx(node.x) + (side === 'out' ? PORT_DX : -PORT_DX);
        let wy0 = wy(node.y) + PORT_DY;
        let wz0 = NODE_Z + 0.2;
        if (vis) {
          (side === 'out' ? vis.portOut : vis.portIn).getWorldPosition(this.tmpV);
          wx0 = this.tmpV.x;
          wy0 = this.tmpV.y;
          wz0 = this.tmpV.z;
        }
        const p = this.projectWorld(wx0, wy0, wz0, rect);
        const d = Math.hypot(p.x - px, p.y - py);
        if (d < bestD) {
          bestD = d;
          best = { node, side };
        }
      }
    }
    return best;
  }

  pickNode(clientX: number, clientY: number): SimNode | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickBodies, false);
    for (const hit of hits) {
      const node = hit.object.userData.node as SimNode | undefined;
      if (node) return node;
    }
    return null;
  }

  pickEdge(clientX: number, clientY: number): SimEdge | null {
    const rect = this.root.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    let best: SimEdge | null = null;
    let bestD = 15;
    for (const [edge, vis] of this.edgeMap) {
      const pts = vis.projected;
      for (let i = 0; i < pts.length - 1; i++) {
        const d = distToSegment(px, py, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
        if (d < bestD) {
          bestD = d;
          best = edge;
        }
      }
    }
    return best;
  }

  hoverAt(clientX: number, clientY: number, game: Game): 'port' | 'node' | 'edge' | null {
    const port = this.pickPort(clientX, clientY, game);
    if (port) {
      this.hover.node = port.node;
      this.hover.edge = null;
      this.hover.port = port;
      return 'port';
    }
    const node = this.pickNode(clientX, clientY);
    if (node) {
      this.hover.node = node;
      this.hover.edge = null;
      this.hover.port = null;
      return 'node';
    }
    const edge = this.pickEdge(clientX, clientY);
    if (edge) {
      this.hover.node = null;
      this.hover.edge = edge;
      this.hover.port = null;
      return 'edge';
    }
    this.hover.node = null;
    this.hover.edge = null;
    this.hover.port = null;
    return null;
  }

  clearHover(): void {
    this.hover.node = null;
    this.hover.edge = null;
    this.hover.port = null;
  }

  // ---- Node cards ------------------------------------------------------------

  private createNodeVisual(node: SimNode): NodeVisual {
    const rig = buildNodeHardware(node.t);

    const group = new THREE.Group();
    group.add(rig.root);

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: new THREE.Color(rig.accentCss),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.24,
        fog: false,
      })
    );
    glow.scale.set(2.5, 1.5, 1);
    glow.position.set(0, -0.08, -0.34);
    group.add(glow);

    const shadow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.shadowTex,
        color: 0x000000,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        fog: false,
      })
    );
    shadow.scale.set(1.95, 1.35, 1);
    shadow.position.set(0, -0.02, -0.3);
    group.add(shadow);

    const selRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.76, 0.022, 8, 64),
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      })
    );
    selRing.position.set(0, -0.02, -0.24);
    selRing.scale.set(1.04, 0.8, 1);
    group.add(selRing);

    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(NODE_BODY_W, NODE_BODY_H, 0.62),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hit.position.set(0, -0.04, 0.1);
    hit.userData.node = node;
    group.add(hit);
    this.pickBodies.push(hit);

    const portGeo = new THREE.SphereGeometry(0.068, 16, 12);
    const makePort = (side: 'in' | 'out') => {
      const mat = new THREE.MeshBasicMaterial({
        color: side === 'out' ? 0x9fe2ff : 0xe2ecff,
        toneMapped: false,
        fog: false,
      });
      const mesh = new THREE.Mesh(portGeo, mat);
      mesh.position.set(side === 'out' ? PORT_DX : -PORT_DX, PORT_DY, 0.2);
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: side === 'out' ? 0x6fd8ff : 0xc4d8ff,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          opacity: 0.32,
          fog: false,
        })
      );
      halo.position.set(mesh.position.x, PORT_DY, 0.23);
      halo.scale.set(0.42, 0.42, 1);
      return { mesh, mat, halo };
    };
    const pIn = makePort('in');
    const pOut = makePort('out');
    group.add(pIn.mesh, pOut.mesh, pIn.halo, pOut.halo);

    this.scene.add(group);

    // Crisp DOM nameplate (crisp at any DPR, unlike texture text)
    const label = document.createElement('div');
    label.className = 'node-label';
    label.dataset.node = String(node.id);
    label.style.setProperty('--nc', NODE_BRAND[node.t].accent);
    label.innerHTML = `<span class="nl-icon">${renderNodeSvg(node.t)}</span><span class="nl-body"><span class="nl-name"></span><span class="nl-sub"></span></span><span class="nl-dot"></span><i class="nl-bar"></i>`;
    this.labelsEl.appendChild(label);
    const labelName = label.querySelector<HTMLSpanElement>('.nl-name')!;
    const labelSub = label.querySelector<HTMLSpanElement>('.nl-sub')!;
    const labelDot = label.querySelector<HTMLSpanElement>('.nl-dot')!;
    const labelBar = label.querySelector<HTMLElement>('.nl-bar')!;

    const vis: NodeVisual = {
      group,
      hit,
      rig,
      glow,
      shadow,
      selRing,
      portIn: pIn.mesh,
      portOut: pOut.mesh,
      portMatIn: pIn.mat,
      portMatOut: pOut.mat,
      haloIn: pIn.halo,
      haloOut: pOut.halo,
      label,
      labelName,
      labelSub,
      labelDot,
      labelBar,
      labelSig: '',
      sig: '',
      zBase: (node.id % 5) * 0.012,
      lift: 0,
      spinAngle: node.id * 0.7,
    };
    this.nodeMap.set(node, vis);
    return vis;
  }

  private disposeNodeVisual(vis: NodeVisual): void {
    this.scene.remove(vis.group);
    vis.group.traverse(obj => {
      if ((obj as THREE.Sprite).isSprite) return;
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach(m => m.dispose());
      else mat?.dispose();
    });
    (vis.glow.material as THREE.Material).dispose();
    (vis.shadow.material as THREE.Material).dispose();
    vis.selRing.geometry.dispose();
    vis.selRing.material.dispose();
    (vis.haloIn.material as THREE.Material).dispose();
    (vis.haloOut.material as THREE.Material).dispose();
    vis.label.remove();
    const i = this.pickBodies.indexOf(vis.hit);
    if (i >= 0) this.pickBodies.splice(i, 1);
  }

  private syncNodes(
    now: number,
    dt: number,
    game: Game,
    input: StageRenderInput,
    active: boolean,
    rect: DOMRect
  ): void {
    const alive = new Set(game.N);
    for (const [node, vis] of this.nodeMap) {
      if (!alive.has(node)) {
        this.disposeNodeVisual(vis);
        this.nodeMap.delete(node);
      }
    }

    const cFine = new THREE.Color(0x34d399);
    const cBusy = new THREE.Color(0xffc857);
    const cOver = new THREE.Color(0xff6584);
    const cTemp = new THREE.Color();

    for (const node of game.N) {
      const vis = this.nodeMap.get(node) ?? this.createNodeVisual(node);
      const rig = vis.rig;
      const isSelected = node === input.selectedNode;
      const isSnap = input.draft?.snapNode === node;
      const isLinkFrom = input.linkFrom === node;
      const isHover = this.hover.node === node && !isSelected && !isSnap;

      // ---- Telemetry + nameplate text ----
      const def = TY[node.t];
      const cap = game.capOf(node);
      let tone: Tone = 'idle';
      let subText = '';
      let fill = 0;
      let starting = false;

      if (node.t === 'client') {
        if (active) {
          tone = game.succ >= 0.97 ? 'fine' : game.succ >= 0.75 ? 'busy' : 'over';
          subText = `${fmtRpsShort(game.RR)}/s · ${Math.round(game.succ * 100)}%`;
          fill = clamp(game.succ, 0, 1);
        } else if (game.run) {
          starting = true;
          subText = 'ramping traffic…';
        } else {
          subText = 'traffic source';
        }
      } else {
        const tag = scalingTag(node);
        const prefix = tag ? `${tag} · ` : '';
        if (active && node.L > 0) {
          tone = healthTone(node.u, true);
          subText = `${prefix}${Math.round(clamp(node.u, 0, 9.99) * 100)}% · ${fmtRpsShort(node.L)}/s`;
          fill = clamp(node.u, 0, 1);
        } else {
          subText = `${prefix}${Number.isFinite(cap) ? fmtRpsShort(cap) + '/s cap' : 'unlimited'}`;
        }
        if (node.t === 'kafka' && node.q > 50) {
          subText = `queue ${fmtRpsShort(node.q)} · ${Math.round(clamp(node.u, 0, 9.99) * 100)}%`;
          if (tone === 'idle') tone = 'busy';
          fill = clamp(node.u, 0, 1);
        }
      }
      const dotTone = starting ? 'busy' : tone;
      const labelSig = `${subText}|${dotTone}|${isSelected ? 1 : 0}${isSnap ? 1 : 0}${isLinkFrom ? 1 : 0}${isHover ? 1 : 0}|${fill.toFixed(2)}`;
      if (vis.labelSig !== labelSig) {
        vis.labelSig = labelSig;
        vis.labelName.textContent = def.n;
        vis.labelSub.textContent = subText;
        vis.label.dataset.tone = dotTone;
        vis.labelBar.dataset.tone = dotTone;
        vis.labelBar.style.width = `${Math.round(fill * 100)}%`;
        vis.label.classList.toggle('selected', isSelected);
        vis.label.classList.toggle('snap', isSnap);
        vis.label.classList.toggle('linkfrom', isLinkFrom);
        vis.label.classList.toggle('hover', isHover);
      }

      // ---- Model state (copies, tones, spin) ----
      const extraSig =
        node.t === 'api'
          ? Math.min(2, Math.max(0, node.k - 1 + (node.big ? 1 : 0)))
          : node.t === 'db' && (node.k > 1 || node.big)
            ? 1
            : 0;
      if (vis.sig !== String(extraSig)) {
        vis.sig = String(extraSig);
        if (rig.extras.miniL) rig.extras.miniL.visible = extraSig >= 1;
        if (rig.extras.miniR) rig.extras.miniR.visible = extraSig >= 2;
        if (rig.extras.rep) rig.extras.rep.visible = extraSig >= 1;
      }

      const baseLed = cTemp.set(rig.accentCss);
      let ledColor: THREE.Color;
      if (dotTone === 'over') {
        ledColor = cOver.clone().multiplyScalar(0.86 + 0.22 * Math.sin(now / 120 + node.id));
      } else if (tone === 'busy' || starting) {
        ledColor = baseLed.clone().lerp(cBusy, 0.5).multiplyScalar(0.92 + 0.08 * Math.sin(now / 260 + node.id));
      } else if (tone === 'fine') {
        ledColor = baseLed.clone().lerp(cFine, 0.25).multiplyScalar(0.98 + 0.07 * Math.sin(now / 520 + node.id * 1.4));
      } else {
        ledColor = baseLed.clone().multiplyScalar(0.42);
      }
      for (const lm of rig.ledMats) lm.color.copy(ledColor);

      if (rig.spin) {
        vis.spinAngle += dt * rig.spinSpeed * (active ? 1.55 : 0.7);
        rig.spin.rotation.y = vis.spinAngle;
      }

      // ---- Transform, hover lift, birth spring ----
      const age = clamp((now - node.born) / 460, 0, 1);
      const spring = age < 1 ? 1 + 2.7 * Math.pow(age - 1, 3) + 1.7 * Math.pow(age - 1, 2) : 1;
      const targetScale = NODE_SCALE * spring * (isSelected ? 1.06 : isSnap ? 1.08 : isHover ? 1.028 : 1);
      const cur = vis.group.scale.x;
      const nextScale = cur + (targetScale - cur) * (1 - Math.exp(-dt * 14));
      vis.group.scale.setScalar(Math.max(0.05, nextScale));

      const targetLift = isSelected ? 0.07 : isSnap ? 0.055 : isLinkFrom ? 0.045 : isHover ? 0.035 : 0;
      vis.lift += (targetLift - vis.lift) * (1 - Math.exp(-dt * 12));
      const bob = Math.sin(now / 1250 + node.id * 1.7) * 0.014;
      const overKick = tone === 'over' && active ? Math.sin(now / 95) * 0.014 : 0;
      vis.group.position.set(wx(node.x), wy(node.y), NODE_Z + vis.zBase + vis.lift + bob + overKick);

      // ---- Rim, glow, ports ----
      const rimHex = isSelected
        ? '#7dd3fc'
        : isSnap
          ? '#34d399'
          : isLinkFrom
            ? '#fb923c'
            : tone === 'over' && active
              ? '#fb7185'
              : isHover
                ? '#e8f2ff'
                : rig.accentCss;
      vis.rig.rimMat.color.set(rimHex);

      const glowColor = tone === 'over' && active ? '#fb7185' : isSelected ? '#38bdf8' : isSnap ? '#34d399' : isLinkFrom ? '#fb923c' : rig.accentCss;
      vis.glow.material.color.set(glowColor);
      vis.glow.material.opacity = isSelected ? 0.4 : isSnap ? 0.46 : tone === 'over' && active ? 0.34 + 0.16 * Math.sin(now / 120) : isHover ? 0.34 : 0.22;
      const gs = isSelected || isSnap ? 3.2 : 2.9;
      vis.glow.scale.set(gs * 0.86, gs * 0.54, 1);

      const ringColor = isSelected ? '#7dd3fc' : isSnap ? '#34d399' : isLinkFrom ? '#fb923c' : '#b8dcff';
      vis.selRing.material.color.set(ringColor);
      const ringBase = isSelected ? 0.55 + 0.1 * Math.sin(now / 260) : isSnap ? 0.64 : isLinkFrom ? 0.46 : isHover ? 0.28 : 0;
      vis.selRing.material.opacity = ringBase;
      const ringPulse = 1 + (isSelected || isSnap ? 0.02 * Math.sin(now / 280) : 0);
      vis.selRing.scale.set(1.04 * ringPulse, 0.8 * ringPulse, 1);

      const portHover = this.hover.port;
      const isLinkMode = Boolean(input.linkFrom) || Boolean(input.draft);
      const inActive = portHover?.node === node && portHover.side === 'in';
      const outActive = portHover?.node === node && portHover.side === 'out';
      const basePortScale = isLinkMode ? 1.22 : 1;
      const inS = inActive ? 1.9 : basePortScale;
      const outS = outActive ? 1.9 : basePortScale;
      vis.portIn.scale.setScalar(vis.portIn.scale.x + (inS - vis.portIn.scale.x) * 0.25);
      vis.portOut.scale.setScalar(vis.portOut.scale.x + (outS - vis.portOut.scale.x) * 0.25);
      const haloPulse = 1 + 0.14 * Math.sin(now / 420 + node.id);
      const inHaloS = (inActive ? 0.85 : 0.42) * haloPulse * (isLinkMode ? 1.2 : 1);
      const outHaloS = (outActive ? 0.85 : 0.42) * haloPulse * (isLinkMode ? 1.2 : 1);
      vis.haloIn.scale.set(inHaloS, inHaloS, 1);
      vis.haloOut.scale.set(outHaloS, outHaloS, 1);
      vis.haloIn.material.opacity = inActive ? 0.85 : isLinkMode ? 0.5 : 0.28;
      vis.haloOut.material.opacity = outActive ? 0.85 : isLinkMode ? 0.5 : 0.28;
      const activePortHex = tone === 'over' ? 0xff8fa3 : tone === 'busy' ? 0xffd166 : 0x7df0c4;
      vis.portMatIn.color.setHex(inActive ? 0xffffff : isLinkMode ? 0xbfe8ff : 0xcfe0ff);
      vis.portMatOut.color.setHex(outActive ? 0xffffff : isLinkMode ? 0x8fe6ff : active ? activePortHex : 0x9fe2ff);

      // ---- Nameplate anchoring ----
      const nx = wx(node.x);
      const ny = wy(node.y);
      let anchor = this.projectWorld(nx, ny + LABEL_Y, 0.55, rect);
      // Tuck the nameplate under the model when another node sits close above in the same column.
      const stackedAbove = game.N.some(
        o => o !== node && Math.abs(o.x - node.x) < 40 && o.y < node.y && node.y - o.y < 122
      );
      let below = stackedAbove;
      if (!below && anchor.y < 118) below = true;
      if (below) anchor = this.projectWorld(nx, ny - LABEL_DROP, 0.55, rect);
      vis.label.classList.toggle('below', below);
      vis.label.style.left = `${clamp(anchor.x, 72, Math.max(72, rect.width - 72)).toFixed(1)}px`;
      vis.label.style.top = `${anchor.y.toFixed(1)}px`;
    }
  }


  // ---- Edges & wires -----------------------------------------------------------

  private makeEdgeCurve(a: SimNode, b: SimNode, zLift: number): THREE.CubicBezierCurve3 {
    const ax = wx(a.x);
    const ay = wy(a.y) + PORT_WY;
    const bx = wx(b.x);
    const by = wy(b.y) + PORT_WY;
    const dir = bx >= ax ? 1 : -1;
    const startX = ax + dir * ATTACH_WX;
    const endX = bx - dir * ATTACH_WX;
    const dx = (endX - startX) * dir;
    const dy = by - ay;
    const z0 = NODE_FRONT_Z;
    const zc = -0.18 - zLift * 0.3;
    let c1x: number;
    let c1y: number;
    let c2x: number;
    let c2y: number;
    if (dx < 0.85) {
      // Adjacent columns: hug the narrow gap with a vertical S-curve.
      const gapX = (startX + endX) / 2;
      const arch = Math.abs(dy) < 0.28 ? 0.36 : 0;
      c1x = gapX + dir * 0.045;
      c1y = ay + dy * 0.4 + arch;
      c2x = gapX - dir * 0.045;
      c2y = by - dy * 0.4 + arch;
    } else {
      const span = (endX - startX) * 0.4;
      c1x = startX + span;
      c1y = ay;
      c2x = endX - span;
      c2y = by;
    }
    return new THREE.CubicBezierCurve3(
      new THREE.Vector3(startX, ay, z0),
      new THREE.Vector3(c1x, c1y, zc),
      new THREE.Vector3(c2x, c2y, zc),
      new THREE.Vector3(endX, by, z0)
    );
  }


  private createEdgeVisual(): EdgeVisual {
    const coreMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x5b6c94) },
        uTime: this.edgeTime,
        uActive: { value: 0 },
        uSpeed: { value: 7 },
        uOpacity: { value: 0.8 },
      },
      vertexShader: TUBE_VERT,
      fragmentShader: TUBE_FRAG,
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    const core = new THREE.Mesh(new THREE.BufferGeometry(), coreMat);
    core.frustumCulled = false;
    core.renderOrder = 3;

    const halo = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({
        color: 0x5b6c94,
        transparent: true,
        opacity: 0.08,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      })
    );
    halo.frustumCulled = false;
    halo.renderOrder = 2;

    const arrowMat = new THREE.MeshBasicMaterial({
      color: 0x6f82ad,
      transparent: true,
      opacity: 0.8,
      toneMapped: false,
      fog: false,
    });
    const arrowA = new THREE.Mesh(this.coneGeo, arrowMat);
    const arrowB = new THREE.Mesh(this.coneGeo, arrowMat);
    arrowA.renderOrder = 4;
    arrowB.renderOrder = 4;

    const badge = document.createElement('button');
    badge.type = 'button';
    badge.className = 'wire-badge';
    badge.tabIndex = -1;
    badge.innerHTML = '<span class="wb-arrow">→</span><span class="wb-text"></span>';
    const badgeText = badge.querySelector<HTMLSpanElement>('.wb-text')!;

    this.scene.add(core, halo, arrowA, arrowB);
    return {
      curve: new THREE.CubicBezierCurve3(new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()),
      geoKey: '',
      core,
      halo,
      arrowA,
      arrowB,
      arrowMat,
      badge,
      badgeText,
      badgeTone: '',
      badgeLabel: '',
      color: '',
      projected: [],
    };
  }

  private syncEdges(
    now: number,
    game: Game,
    input: StageRenderInput,
    active: boolean,
    rect: DOMRect
  ): void {
    const alive = new Set(game.E);
    for (const [edge, vis] of this.edgeMap) {
      if (!alive.has(edge)) {
        this.scene.remove(vis.core, vis.halo, vis.arrowA, vis.arrowB);
        vis.core.geometry.dispose();
        (vis.core.material as THREE.ShaderMaterial).dispose();
        vis.halo.geometry.dispose();
        (vis.halo.material as THREE.Material).dispose();
        (vis.arrowA.material as THREE.Material).dispose();
        vis.badge.remove();
        this.edgeMap.delete(edge);
      }
    }

    interface BadgeJob {
      vis: EdgeVisual;
      edge: SimEdge;
      active: boolean;
      selected: boolean;
      hovered: boolean;
      label: string;
      tone: string;
      priority: number;
    }
    const jobs: BadgeJob[] = [];

    game.E.forEach((edge, idx) => {
      let vis = this.edgeMap.get(edge);
      if (!vis) {
        vis = this.createEdgeVisual();
        this.edgeMap.set(edge, vis);
        this.labelsEl.appendChild(vis.badge);
      }
      vis.badge.dataset.edge = String(idx);

      const zLift = idx % 4;
      const geoKey = `${edge.a.x.toFixed(1)}|${edge.a.y.toFixed(1)}|${edge.b.x.toFixed(1)}|${edge.b.y.toFixed(1)}|${zLift}`;
      if (vis.geoKey !== geoKey) {
        vis.geoKey = geoKey;
        vis.curve = this.makeEdgeCurve(edge.a, edge.b, zLift);
        const coreGeo = new THREE.TubeGeometry(vis.curve, 56, 0.036, 8, false);
        const haloGeo = new THREE.TubeGeometry(vis.curve, 40, 0.088, 8, false);
        vis.core.geometry.dispose();
        vis.halo.geometry.dispose();
        vis.core.geometry = coreGeo;
        vis.halo.geometry = haloGeo;
      }

      const isSelected = edge === input.selectedEdge;
      const isHover = this.hover.edge === edge;
      const edgeActive = active && edge.f > 0;
      const tone: Tone = isSelected ? 'selected' : edgeActive ? healthTone(edge.b.u, true) : 'idle';
      const colorHex = isSelected
        ? 0x7dd3fc
        : isHover
          ? 0xa8dcff
          : edgeActive
            ? TONE_HEX[tone]
            : 0x9bb3e6;

      const mat = vis.core.material as THREE.ShaderMaterial;
      mat.uniforms.uColor.value.setHex(colorHex);
      mat.uniforms.uActive.value = edgeActive || isSelected ? 1 : 0;
      mat.uniforms.uSpeed.value = edgeActive
        ? clamp(10 - Math.log10(Math.max(10, edge.f)) * 1.7, 3, 9)
        : 3.2;
      mat.uniforms.uOpacity.value = isSelected ? 1 : edgeActive ? 1 : isHover ? 0.98 : 0.88;

      const haloMat = vis.halo.material as THREE.MeshBasicMaterial;
      haloMat.color.setHex(colorHex);
      haloMat.opacity = isSelected
        ? 0.32
        : edgeActive
          ? 0.16 + 0.05 * Math.sin(now / 220 + idx)
          : isHover
            ? 0.18
            : 0.09;

      vis.arrowMat.color.setHex(colorHex);
      vis.arrowMat.opacity = edgeActive || isSelected || isHover ? 1 : 0.92;

      // Arrow cones along the curve (near the target, pointing downstream)
      const tA = 0.87;
      const tB = 0.58;
      const pA = vis.curve.getPoint(tA);
      const pB = vis.curve.getPoint(tB);
      this.orientCone(vis.arrowA, pA, vis.curve.getTangent(tA), isSelected ? 1.45 : edgeActive ? 1.32 : 1.15);
      this.orientCone(vis.arrowB, pB, vis.curve.getTangent(tB), isSelected ? 1.12 : edgeActive ? 0.98 : 0.85);

      // Project polyline for picking & badge placement
      const pts: Array<{ x: number; y: number }> = [];
      const N = 22;
      for (let i = 0; i <= N; i++) {
        const p = vis.curve.getPoint(i / N);
        this.tmpV2.copy(p).project(this.camera);
        pts.push({
          x: (this.tmpV2.x * 0.5 + 0.5) * rect.width,
          y: (-this.tmpV2.y * 0.5 + 0.5) * rect.height,
        });
      }
      vis.projected = pts;

      const label = edgeActive ? `${fmtRpsShort(edge.f)}/s` : 'idle';
      const badgeTone = isSelected ? 'selected' : edgeActive ? tone : isHover ? 'hover' : 'idle';
      if (vis.badgeLabel !== label) {
        vis.badgeLabel = label;
        vis.badgeText.textContent = label;
      }
      if (vis.badgeTone !== badgeTone) {
        vis.badgeTone = badgeTone;
        vis.badge.dataset.tone = badgeTone;
      }
      jobs.push({
        vis,
        edge,
        active: edgeActive,
        selected: isSelected,
        hovered: isHover && !isSelected,
        label,
        tone: badgeTone,
        priority: isSelected ? 0 : isHover ? 1 : edgeActive ? 2 : 3,
      });
    });

    // Occupancy-aware badge layout: keep labels off cards and off each other.
    const cardRects: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    for (const node of game.N) {
      const a = this.projectWorld(wx(node.x) - 0.78, wy(node.y) + 0.62, 0.35, rect);
      const b = this.projectWorld(wx(node.x) + 0.78, wy(node.y) - 0.58, 0.35, rect);
      cardRects.push({
        x1: Math.min(a.x, b.x),
        y1: Math.min(a.y, b.y),
        x2: Math.max(a.x, b.x),
        y2: Math.max(a.y, b.y),
      });
      const nv = this.nodeMap.get(node);
      if (nv) {
        const lr = nv.label.getBoundingClientRect();
        if (lr.width > 0) {
          cardRects.push({
            x1: lr.left - rect.left - 2,
            y1: lr.top - rect.top - 2,
            x2: lr.right - rect.left + 2,
            y2: lr.bottom - rect.top + 2,
          });
        }
      }
    }
    const placed: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const overlaps = (
      r: { x1: number; y1: number; x2: number; y2: number },
      list: Array<{ x1: number; y1: number; x2: number; y2: number }>,
      pad: number
    ): boolean =>
      list.some(o => !(r.x2 + pad < o.x1 || r.x1 - pad > o.x2 || r.y2 + pad < o.y1 || r.y1 - pad > o.y2));

    jobs.sort((u, v) => u.priority - v.priority);
    for (const job of jobs) {
      const { vis, selected, hovered, active: edgeActive, label } = job;
      const show = selected || hovered || edgeActive;
      if (!show) {
        vis.badge.classList.add('hidden');
        continue;
      }
      const badgeW = Math.max(46, 30 + label.length * 5.8);
      const badgeH = 22;
      const ts =
        selected || hovered
          ? [0.5, 0.38, 0.62, 0.27, 0.73, 0.16, 0.84]
          : [0.5, 0.37, 0.63, 0.26, 0.74];
      let pos: { x: number; y: number } | null = null;
      let chosenRect: { x1: number; y1: number; x2: number; y2: number } | null = null;
      for (const t of ts) {
        const p = vis.curve.getPoint(t);
        this.tmpV2.copy(p).project(this.camera);
        const x = (this.tmpV2.x * 0.5 + 0.5) * rect.width;
        const y = (-this.tmpV2.y * 0.5 + 0.5) * rect.height - 4;
        const r = { x1: x - badgeW / 2, y1: y - badgeH / 2, x2: x + badgeW / 2, y2: y + badgeH / 2 };
        if (r.x1 < 6 || r.x2 > rect.width - 6 || r.y1 < 82 || r.y2 > rect.height - 84) continue;
        if (overlaps(r, cardRects, 1)) continue;
        if (overlaps(r, placed, 4)) continue;
        pos = { x, y };
        chosenRect = r;
        break;
      }
      if (!pos && (selected || hovered)) {
        const p = vis.curve.getPoint(0.5);
        this.tmpV2.copy(p).project(this.camera);
        const x = clamp((this.tmpV2.x * 0.5 + 0.5) * rect.width, badgeW / 2 + 6, rect.width - badgeW / 2 - 6);
        const y = clamp((-this.tmpV2.y * 0.5 + 0.5) * rect.height - 4, 90, rect.height - 92);
        pos = { x, y };
        chosenRect = { x1: x - badgeW / 2, y1: y - badgeH / 2, x2: x + badgeW / 2, y2: y + badgeH / 2 };
      }
      if (pos && chosenRect) {
        vis.badge.classList.remove('hidden');
        vis.badge.style.left = `${pos.x.toFixed(1)}px`;
        vis.badge.style.top = `${pos.y.toFixed(1)}px`;
        vis.badge.style.zIndex = selected ? '4' : hovered ? '3' : '2';
        placed.push(chosenRect);
      } else {
        vis.badge.classList.add('hidden');
      }
    }
  }


  private orientCone(mesh: THREE.Mesh, pos: THREE.Vector3, tangent: THREE.Vector3, scale: number): void {
    mesh.position.copy(pos);
    this.tmpV.copy(tangent).normalize();
    mesh.quaternion.setFromUnitVectors(this.UP, this.tmpV);
    mesh.scale.setScalar(scale);
  }

  // ---- Layers, draft, particles & render loop ---------------------------------

  private syncLayers(now: number, dt: number, game: Game, rect: DOMRect, active: boolean): void {
    const gray = new THREE.Color(0x5c6a8c);
    for (let i = 0; i < 6; i++) {
      const lv = this.layers[i];
      const types = (Object.keys(TY) as NodeTypeId[]).filter(t => LY[t] === i);
      const open =
        i === 0 || types.some(t => t !== 'client' && game.unlocked(t as Exclude<NodeTypeId, 'client'>));
      const unlockedSig = types
        .filter(t => t === 'client' || game.unlocked(t as Exclude<NodeTypeId, 'client'>))
        .join(',');
      const bpKey = `${open ? 1 : 0}|${unlockedSig}`;
      if (lv.bpKey !== bpKey) {
        lv.bpKey = bpKey;
        this.paintBlueprint(lv, i, open, game);
      }
      if (lv.open !== open) {
        lv.open = open;
        const c = open ? lv.accent : gray;
        lv.edges.material.color.copy(c);
        lv.edges.material.opacity = open ? 0.4 : 0.13;
        lv.topBar.material.color.copy(c);
        lv.topBar.material.opacity = open ? 0.8 : 0.18;
        lv.bottomBar.material.color.copy(c);
        lv.bottomBar.material.opacity = open ? 0.8 : 0.18;
        lv.glass.material.color.setHex(open ? 0x0d1f45 : 0x0b1126);
        lv.glass.material.emissive.copy(c).multiplyScalar(open ? 0.24 : 0.04);
        lv.glass.material.opacity = open ? 0.3 : 0.14;
        lv.scan.material.color.copy(c);
        lv.padRing.material.color.copy(c);
        lv.padFill.material.color.copy(c);
        lv.blueprint.material.opacity = open ? 0.96 : 0.62;
        lv.chip.classList.toggle('locked', !open);
        lv.chipState.textContent = '';
      }

      // Layer activity drives scan speed & glow
      let act = 0;
      if (active) {
        for (const n of game.N) {
          if (LY[n.t] !== i) continue;
          act += n.t === 'client' ? 1 : clamp(n.u, 0, 1) + (n.L > 0 ? 0.15 : 0);
        }
        act = clamp(act, 0, 1.5);
      }
      lv.activity += (act - lv.activity) * (1 - Math.exp(-dt * 5));

      const speed = 0.24 + lv.activity * 0.7;
      const t = (((now / 1000) * speed + lv.phase) % 1 + 1) % 1;
      lv.scan.position.y = LAYER_Y + (t - 0.5) * (LAYER_H - 0.5);
      lv.scan.material.opacity = open ? (lv.activity > 0.04 ? 0.62 : 0.24) : 0.05;
      (lv.scan.material as THREE.MeshBasicMaterial).blending = THREE.AdditiveBlending;

      const pulse = 1 + 0.035 * Math.sin(now / 620 + i * 1.3);
      lv.padRing.scale.setScalar(pulse);
      lv.padRing.material.opacity = open ? 0.34 + Math.min(0.35, lv.activity * 0.35) : 0.1;
      lv.padFill.material.opacity = open ? 0.07 + Math.min(0.12, lv.activity * 0.12) : 0.02;

      const p = this.projectWorld(lv.cx, LAYER_Y + LAYER_H / 2 + 0.26, LAYER_Z + 0.2, rect);
      lv.chip.style.left = `${p.x.toFixed(1)}px`;
      lv.chip.style.top = `${p.y.toFixed(1)}px`;
    }
  }

  private syncDraft(now: number, game: Game, input: StageRenderInput, rect: DOMRect): void {
    const draft = input.draft;
    if (!draft) {
      this.draftDots.visible = false;
      this.draftArrow.visible = false;
      this.draftTipEl.style.display = 'none';
      if (input.linkFrom) {
        this.snapRing.visible = true;
        const p = this.projectWorld(wx(input.linkFrom.x), wy(input.linkFrom.y), 0.5, rect);
        void p;
        this.snapRing.position.set(wx(input.linkFrom.x), wy(input.linkFrom.y), 0.85);
        this.snapRing.scale.setScalar(1 + 0.06 * Math.sin(now / 160));
        this.snapRing.rotation.z = now / 1400;
        (this.snapRing.material as THREE.MeshBasicMaterial).color.setHex(0xfb923c);
      } else {
        this.snapRing.visible = false;
      }
      return;
    }

    const from = draft.from;
    const snap = draft.snapNode;
    const fromSide: 'in' | 'out' =
      draft.fromPort ?? (draft.boardX >= from.x ? 'out' : 'in');
    const start = new THREE.Vector3(
      wx(from.x) + (fromSide === 'out' ? PORT_WX : -PORT_WX),
      wy(from.y) + PORT_WY,
      NODE_FRONT_Z + 0.16
    );

    let end: THREE.Vector3;
    let px = draft.boardX;
    let py = draft.boardY;
    if (snap) {
      px = snap.x;
      py = snap.y;
      const targetSide: 'in' | 'out' = snap.x >= from.x ? 'in' : 'out';
      end = new THREE.Vector3(
        wx(snap.x) + (targetSide === 'out' ? PORT_WX : -PORT_WX),
        wy(snap.y) + PORT_WY,
        NODE_FRONT_Z + 0.16
      );
    } else {
      end = new THREE.Vector3(wx(draft.boardX), wy(draft.boardY) + PORT_WY, NODE_FRONT_Z + 0.16);
    }

    const dir = end.x >= start.x ? 1 : -1;
    const dx = (end.x - start.x) * dir;
    const dy = end.y - start.y;
    let c1: THREE.Vector3;
    let c2: THREE.Vector3;
    if (dx < 0.85) {
      const gapX = (start.x + end.x) / 2;
      const arch = Math.abs(dy) < 0.28 ? 0.36 : 0;
      c1 = new THREE.Vector3(gapX + dir * 0.045, start.y + dy * 0.4 + arch, 0.95);
      c2 = new THREE.Vector3(gapX - dir * 0.045, end.y - dy * 0.4 + arch, 0.95);
    } else {
      const span = (end.x - start.x) * 0.4;
      c1 = new THREE.Vector3(start.x + span, start.y, 0.95);
      c2 = new THREE.Vector3(end.x - span, end.y, 0.95);
    }
    const curve = new THREE.CubicBezierCurve3(start, c1, c2, end);

    this.draftDots.visible = true;
    const dotCount = 24;
    for (let i = 0; i < dotCount; i++) {
      const tt = (i / (dotCount - 1)) * 0.96;
      const p = curve.getPoint(tt);
      const glow = 0.165 + 0.05 * Math.sin(now / 140 - i * 0.55);
      this.dummy.position.copy(p);
      this.dummy.quaternion.copy(this.camera.quaternion);
      this.dummy.scale.setScalar(glow);
      this.dummy.updateMatrix();
      this.draftDots.setMatrixAt(i, this.dummy.matrix);
    }
    this.draftDots.instanceMatrix.needsUpdate = true;
    this.draftDots.instanceColor && (this.draftDots.instanceColor.needsUpdate = true);

    const arrowColor = snap ? 0x34d399 : 0x7dd3fc;
    this.draftArrow.visible = true;
    this.draftArrow.material.color.setHex(arrowColor);
    this.orientCone(this.draftArrow, curve.getPoint(0.985), curve.getTangent(0.985), snap ? 1.3 : 1.05);

    if (snap) {
      this.snapRing.visible = true;
      this.snapRing.position.set(wx(snap.x), wy(snap.y), 0.85);
      this.snapRing.scale.setScalar(1 + 0.05 * Math.sin(now / 150));
      this.snapRing.rotation.z = now / 1200;
      (this.snapRing.material as THREE.MeshBasicMaterial).color.setHex(0x34d399);
    } else {
      this.snapRing.visible = false;
    }

    // Draft tip
    let text = `Wiring from ${TY[from.t].n} · drop on a component`;
    let cls = '';
    if (snap && snap !== from) {
      const flipped = game.shouldFlipWiring(from, snap);
      const src = flipped ? snap : from;
      const dst = flipped ? from : snap;
      const duplicate = game.E.some(e => e.a === src && e.b === dst);
      if (duplicate) {
        text = `${TY[src.t].n} → ${TY[dst.t].n} · already connected`;
        cls = 'bad';
      } else {
        text = `${TY[src.t].n} → ${TY[dst.t].n}`;
        cls = 'snapping';
      }
    }
    if (this.draftTipEl.textContent !== text) this.draftTipEl.textContent = text;
    this.draftTipEl.className = `draft-tip ${cls}`.trim();
    const tipPos = this.projectWorld(wx(px), wy(py) + (snap ? 1.3 : 0.5), 0.7, rect);
    this.draftTipEl.style.display = '';
    const halfTip = (this.draftTipEl.offsetWidth || 160) / 2 + 12;
    this.draftTipEl.style.left = `${clamp(tipPos.x, halfTip, Math.max(halfTip, rect.width - halfTip)).toFixed(1)}px`;
    this.draftTipEl.style.top = `${clamp(tipPos.y, 46, rect.height - 96).toFixed(1)}px`;
  }

  private syncParticles(game: Game, vfx: VfxSystem): void {
    const dummy = this.dummy;
    let instance = 0;
    const maxPackets = PACKET_LIMIT * PACKET_TRAIL_SEGMENTS;
    for (let i = 0; i < PACKET_LIMIT; i++) {
      const p = vfx.packets[i];
      const vis = p ? this.edgeMap.get(p.e) : undefined;
      if (p && vis) {
        const edgeTone = healthTone(p.e.b.u, true);
        const baseHex = edgeTone === 'over' ? 0xff7a90 : edgeTone === 'busy' ? 0xffc94d : edgeTone === 'fine' ? 0x7df0c4 : 0x8fd8ff;
        for (let tr = 0; tr < PACKET_TRAIL_SEGMENTS; tr++) {
          const tt = p.t - tr * PACKET_TRAIL_GAP;
          if (tt < 0) {
            dummy.scale.setScalar(0.0001);
            dummy.updateMatrix();
            this.packetMesh.setMatrixAt(instance, dummy.matrix);
            this.packetMesh.setColorAt(instance, this.tmpColor.setHex(0x000000));
          } else {
            vis.curve.getPoint(clamp(tt, 0, 1), dummy.position);
            dummy.quaternion.copy(this.camera.quaternion);
            const sz = tr === 0 ? 0.22 : 0.16 * (1 - (tr - 1) * 0.16);
            dummy.scale.setScalar(sz);
            dummy.updateMatrix();
            this.packetMesh.setMatrixAt(instance, dummy.matrix);
            this.packetMesh.setColorAt(instance, this.tmpColor.setHex(baseHex).multiplyScalar(1 - tr * 0.15));
          }
          instance++;
        }
      } else {
        for (let tr = 0; tr < PACKET_TRAIL_SEGMENTS; tr++) {
          dummy.scale.setScalar(0.0001);
          dummy.updateMatrix();
          this.packetMesh.setMatrixAt(instance, dummy.matrix);
          this.packetMesh.setColorAt(instance, this.tmpColor.setHex(0x000000));
          instance++;
        }
      }
    }
    while (instance < maxPackets) {
      dummy.scale.setScalar(0.0001);
      dummy.updateMatrix();
      this.packetMesh.setMatrixAt(instance, dummy.matrix);
      instance++;
    }
    this.packetMesh.instanceMatrix.needsUpdate = true;
    if (this.packetMesh.instanceColor) this.packetMesh.instanceColor.needsUpdate = true;

    // Sparks / confetti
    for (let i = 0; i < 320; i++) {
      const s = vfx.sparks[i];
      if (s) {
        dummy.position.set(wx(s.x), wy(s.y), 0.95 + (i % 5) * 0.05);
        dummy.quaternion.copy(this.camera.quaternion);
        dummy.scale.setScalar(0.16 + 0.1 * clamp(s.l + 0.4, 0, 1));
        dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, dummy.matrix);
        this.sparkMesh.setColorAt(i, this.tmpColor.set(s.c).multiplyScalar(clamp(s.l + 0.25, 0, 1)));
      } else {
        dummy.scale.setScalar(0.0001);
        dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, dummy.matrix);
        this.sparkMesh.setColorAt(i, this.tmpColor.setHex(0x000000));
      }
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
  }

  private syncRings(vfx: VfxSystem): void {
    const rings: RingEffect[] = vfx.rings;
    for (let i = 0; i < this.ringPool.length; i++) {
      const mesh = this.ringPool[i];
      const r = rings[i];
      if (!r) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.position.set(wx(r.x), wy(r.y), 0.02);
      mesh.quaternion.copy(this.camera.quaternion);
      const s = Math.max(0.05, r.r / WORLD_SCALE_Y);
      mesh.scale.setScalar(s);
      (mesh.material as THREE.MeshBasicMaterial).opacity = clamp(r.l, 0, 1) * 0.42;
    }
  }

  resize(): void {
    this.resizeToContainer();
  }

  render(now: number, game: Game, vfx: VfxSystem, input: StageRenderInput): void {
    const dt = clamp((now - this.lastTime) / 1000, 0.001, 0.05);
    this.lastTime = now;
    this.currentGame = game;

    this.resizeToContainer();
    const rect = this.root.getBoundingClientRect();
    const active = game.run && game.RR >= 1;

    this.skyMat.uniforms.uTime.value = now / 1000;
    this.edgeTime.value = now / 1000;
    for (const a of this.auroraSprites) {
      a.sprite.position.y = a.baseY + Math.sin(now / 4600 + a.phase) * 0.5;
    }

    this.updateCamera(dt, now);
    this.syncLayers(now, dt, game, rect, active);
    this.syncNodes(now, dt, game, input, active, rect);
    this.syncEdges(now, game, input, active, rect);
    this.syncDraft(now, game, input, rect);
    this.syncParticles(game, vfx);
    this.syncRings(vfx);

    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose(): void {
    this.disposeLogos();
    this.renderer.dispose();
    this.labelsEl.remove();
    this.renderer.domElement.remove();
  }
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) return Math.hypot(px - ax, py - ay);
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}
