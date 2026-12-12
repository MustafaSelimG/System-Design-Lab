import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createComposer, type ComposerBundle } from './studio-lighting.ts';
import { mountGltfDeveloper, type MountedDeveloper } from './character-integration.ts';
import { stateForEvent } from './character-integration.ts';
import { HAIR_COLORS, OUTFIT_COLORS, SKIN_COLORS, resolveCustomization } from './player-options.ts';
import { LN, LX, LY, TY, UN } from './constants.ts';
import { drawNodeCard } from './logos.ts';
import {
  createPlayer,
  type PlayerCustomization,
  type PlayerMood,
  type PlayerRig,
} from './player.ts';
import { clamp, type Game } from './sim.ts';
import type { NodeTypeId, SimEdge, SimNode } from './types.ts';
import {
  curvePoint,
  curvePointRaw,
  PACKET_LIMIT,
  PACKET_TRAIL_GAP,
  PACKET_TRAIL_SEGMENTS,
  type RingEffect,
  type VfxSystem,
  portIn,
  portOut,
} from './vfx.ts';

export const worldX = (x: number): number => (x - 480) / 90;
export const worldY = (y: number): number => (270 - y) / 90;
const loadHex = (u: number): number => (u > 0.95 ? 0xfb7185 : u > 0.7 ? 0xfbbf24 : 0x34d399);

interface LayerVisual {
  panel: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  outline: THREE.LineSegments<THREE.EdgesGeometry, THREE.LineBasicMaterial>;
  label: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  scan: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  canvas: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
  open: boolean | null;
  phase: number;
}

interface NodeVisual {
  group: THREE.Group;
  tex: THREE.CanvasTexture;
  canvas: HTMLCanvasElement;
  bar: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  glow: THREE.Sprite;
  sig: string | null;
}

interface EdgeVisual {
  line: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  geo: THREE.BufferGeometry;
  mat: THREE.LineBasicMaterial;
}

export interface DraftLink {
  from: SimNode;
  x: number;
  y: number;
  fromPort?: 'in' | 'out';
}

const LAYER_W = 1.55;
const LAYER_H = 5.3;

export class StudioScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly isMobile: boolean;

  private readonly composerBundle: ComposerBundle | null = null;

  private readonly player: PlayerRig;
  private gltfMounted: MountedDeveloper | null = null;
  private lastRenderMs = 0;
  private readonly layers: LayerVisual[] = [];
  private readonly nodeMap = new Map<SimNode, NodeVisual>();
  private readonly edgeMap = new Map<SimEdge, EdgeVisual>();
  private readonly ringMap = new Map<RingEffect, THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>>();

  private readonly packetMesh: THREE.InstancedMesh;
  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly draftLine: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private readonly draftGeo: THREE.BufferGeometry;

  private readonly glowTex: THREE.CanvasTexture;
  private readonly barGeo: THREE.BoxGeometry;
  private readonly dummy = new THREE.Object3D();
  private readonly colorTmp = new THREE.Color();
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly boardPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private readonly hitVec = new THREE.Vector3();

  private pointerNormX = 0;
  private pointerNormY = 0;
  private baseCameraZ = 9.5;
  private zoomScale = 1;
  private targetZoomScale = 1;

  constructor(container: HTMLElement) {
    this.isMobile = window.matchMedia('(pointer:coarse)').matches || window.innerWidth < 760;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05070f);
    this.scene.fog = new THREE.Fog(0x05070f, 16, this.isMobile ? 26 : 36);

    this.camera = new THREE.PerspectiveCamera(46, 1, 0.1, 100);
    this.camera.position.set(0, 0.2, 9.5);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobile,
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: false,
    });
    this.renderer.setPixelRatio(Math.min(this.isMobile ? 1.5 : 2, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !this.isMobile;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmrem.dispose();

    this.fit();

    if (!this.isMobile) {
      try {
        this.composerBundle = createComposer(this.renderer, this.scene, this.camera);
      } catch {
        this.composerBundle = null;
      }
    }

    // 3-Point Stylized Studio Lighting
    this.scene.add(new THREE.AmbientLight(0x52629e, 0.42));
    const keyLight = new THREE.DirectionalLight(0xfff1de, 1.45);
    keyLight.position.set(-4, 6, 7);
    keyLight.castShadow = !this.isMobile;
    keyLight.shadow.mapSize.set(this.isMobile ? 512 : 1024, this.isMobile ? 512 : 1024);
    Object.assign(keyLight.shadow.camera, {
      left: -5,
      right: 5,
      top: 5,
      bottom: -5,
      near: 1,
      far: 24,
    });
    keyLight.shadow.camera.updateProjectionMatrix();
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x7dd3fc, 0.52);
    fillLight.position.set(5, 2, 6);
    this.scene.add(fillLight);

    const characterRim = new THREE.DirectionalLight(0x38bdf8, 1.35);
    characterRim.position.set(2.5, 1.5, 1.2);
    this.scene.add(characterRim);

    const screenGlow = new THREE.PointLight(0x7dd3fc, 1.4, 9);
    screenGlow.position.set(0, -0.6, 2.6);
    this.scene.add(screenGlow);

    const rimLight = new THREE.PointLight(0xa78bfa, 0.8, 12);
    rimLight.position.set(3, 2, 6);
    this.scene.add(rimLight);

    // Floor & Grid
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshStandardMaterial({ color: 0x0a0e1e, roughness: 0.9 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -3.95;
    floor.receiveShadow = !this.isMobile;
    this.scene.add(floor);

    const grid = new THREE.GridHelper(40, 40, 0x2a3670, 0x141b40);
    grid.position.y = -3.94;
    this.scene.add(grid);

    // Starfield
    const nStars = this.isMobile ? 350 : 900;
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(nStars * 3);
    for (let i = 0; i < nStars; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 50;
      starPos[i * 3 + 1] = (Math.random() - 0.5) * 30;
      starPos[i * 3 + 2] = -4 - Math.random() * 21;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.scene.add(
      new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({
          color: 0x9ad4ff,
          size: 0.06,
          transparent: true,
          opacity: 0.7,
          depthWrite: false,
        })
      )
    );

    // Glass wall panels behind the studio
    const glassMat = new THREE.MeshBasicMaterial({
      color: 0x123b52,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const glassEdgeMat = new THREE.LineBasicMaterial({ color: 0x3f8fb0, transparent: true, opacity: 0.24 });
    for (let i = 0; i < 9; i++) {
      const panelGeo = new THREE.PlaneGeometry(1.86, 9);
      const glass = new THREE.Mesh(panelGeo, glassMat);
      glass.position.set(-8 + i * 2, 0.5, -5.2);
      this.scene.add(glass);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(panelGeo), glassEdgeMat);
      edges.position.copy(glass.position);
      this.scene.add(edges);
    }

    this.glowTex = this.createGlowTexture();
    this.barGeo = new THREE.BoxGeometry(1.2, 0.05, 0.02);
    this.barGeo.translate(0.6, 0, 0);

    // 6 Holographic Layers
    for (let i = 0; i < 6; i++) {
      const cx = worldX(LX[i]);
      const panel = new THREE.Mesh(
        new THREE.PlaneGeometry(LAYER_W, LAYER_H),
        new THREE.MeshBasicMaterial({
          color: 0x7dd3fc,
          transparent: true,
          opacity: 0.05,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      panel.position.set(cx, 0, -0.05);
      this.scene.add(panel);

      const outline = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.PlaneGeometry(LAYER_W, LAYER_H)),
        new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.25 })
      );
      outline.position.set(cx, 0, -0.05);
      this.scene.add(outline);

      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 112;
      const tex = new THREE.CanvasTexture(canvas);
      const label = new THREE.Mesh(
        new THREE.PlaneGeometry(1.7, 0.32),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
      );
      label.position.set(cx, LAYER_H / 2 - 0.2, -0.04);
      this.scene.add(label);

      const scan = new THREE.Mesh(
        new THREE.PlaneGeometry(LAYER_W, 0.03),
        new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.35, depthWrite: false })
      );
      scan.position.set(cx, 0, -0.03);
      this.scene.add(scan);

      this.layers.push({ panel, outline, label, scan, canvas, tex, open: null, phase: i * 0.6 });
    }

    // Draft edge preview line
    this.draftGeo = new THREE.BufferGeometry();
    this.draftGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(72), 3));
    this.draftLine = new THREE.Line(
      this.draftGeo,
      new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.9 })
    );
    this.draftLine.frustumCulled = false;
    this.draftLine.visible = false;
    this.scene.add(this.draftLine);

    // Instanced particles & sparks
    this.packetMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.045, 8, 6),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      PACKET_LIMIT * PACKET_TRAIL_SEGMENTS
    );
    this.packetMesh.frustumCulled = false;
    this.scene.add(this.packetMesh);

    this.sparkMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.03, 6, 5),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      320
    );
    this.sparkMesh.frustumCulled = false;
    this.scene.add(this.sparkMesh);

    this.player = createPlayer(this.scene, this.isMobile);

    if (typeof __HAS_GLB_CHARACTER__ !== 'undefined' && __HAS_GLB_CHARACTER__) {
      void mountGltfDeveloper(this.scene, this.renderer, {
        position: new THREE.Vector3(0, -2.18, 4.04),
        trackPointer: false,
        lockHipsXZ: true,
      }).then(mounted => {
        if (mounted) this.gltfMounted = mounted;
      });
    }
  }

  private createGlowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,.9)');
    gr.addColorStop(0.35, 'rgba(255,255,255,.22)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  fit(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const aspect = w / h;
    this.renderer.setSize(w, h);
    this.composerBundle?.resize(w, h);
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 1 ? 58 : 46;
    this.baseCameraZ = Math.max(
      9.5,
      5.5 / (Math.tan((this.camera.fov * Math.PI) / 360) * aspect)
    );
    this.camera.position.z = Math.max(5.7, this.baseCameraZ * this.zoomScale);
    this.camera.updateProjectionMatrix();
  }

  zoomCamera(deltaY: number): void {
    const step = Math.exp(clamp(deltaY, -240, 240) * 0.0012);
    const minScale = Math.max(0.45, 5.7 / Math.max(1, this.baseCameraZ));
    this.targetZoomScale = clamp(this.targetZoomScale * step, minScale, 1.9);
  }

  resetZoom(): void {
    this.targetZoomScale = 1;
  }

  setPlayerCustomization(options: Partial<PlayerCustomization>): void {
    this.player.setCustomization(options);
    if (this.gltfMounted) {
      const c = resolveCustomization(options);
      this.gltfMounted.dev.setAppearance({
        outfitColor: `#${OUTFIT_COLORS[c.outfit].toString(16).padStart(6, '0')}`,
        skinTone: `#${SKIN_COLORS[c.skinTone].toString(16).padStart(6, '0')}`,
        hairColor: `#${HAIR_COLORS[c.hairColor].toString(16).padStart(6, '0')}`,
        hairStyle: c.hairStyle,
        beard: c.beard === 'stubble',
        glasses: c.glasses === 'round',
        headset: c.headset === 'on',
      });
    }
  }

  setPointerParallax(clientX: number, clientY: number): void {
    this.pointerNormX = clientX / Math.max(1, window.innerWidth) - 0.5;
    this.pointerNormY = clientY / Math.max(1, window.innerHeight) - 0.5;
  }

  screenToBoard(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.ndc, this.camera);
    this.raycaster.ray.intersectPlane(this.boardPlane, this.hitVec);
    return { x: this.hitVec.x * 90 + 480, y: 270 - this.hitVec.y * 90 };
  }

  shake(): void {
    const el = this.renderer.domElement;
    el.style.transition = 'none';
    el.style.transform = 'translateX(-6px)';
    window.setTimeout(() => (el.style.transform = 'translateX(6px)'), 90);
    window.setTimeout(() => (el.style.transform = ''), 200);
    window.setTimeout(() => (el.style.transition = ''), 220);
  }

  private paintLayerLabel(lv: LayerVisual, index: number, open: boolean): void {
    const ctx = lv.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 640, 112);
    ctx.fillStyle = open ? 'rgba(8, 20, 36, 0.82)' : 'rgba(12, 16, 31, 0.82)';
    ctx.fillRect(4, 8, 632, 96);
    ctx.strokeStyle = open ? 'rgba(125, 211, 252, 0.42)' : 'rgba(107, 116, 168, 0.3)';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 8, 632, 96);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = open ? '#8798b9' : '#6b74a8';
    ctx.font = '600 18px "Space Grotesk", system-ui, sans-serif';
    ctx.fillText(`${open ? '' : '🔒 '}LAYER ${index + 1}`, 320, 39);
    ctx.fillStyle = open ? '#d9f0ff' : '#8a91b2';
    const text = LN[index].toUpperCase();
    let fontSize = 36;
    ctx.font = `bold ${fontSize}px "Space Grotesk", system-ui, sans-serif`;
    while (ctx.measureText(text).width > 600 && fontSize > 26) {
      fontSize -= 2;
      ctx.font = `bold ${fontSize}px "Space Grotesk", system-ui, sans-serif`;
    }
    ctx.fillText(text, 320, 82);
    lv.tex.needsUpdate = true;
  }

  private syncLayers(now: number, game: Game): void {
    const unlockKeys = Object.keys(UN) as Array<Exclude<NodeTypeId, 'client'>>;
    this.layers.forEach((lv, i) => {
      const open = i === 0 || unlockKeys.some(k => LY[k] === i && game.unlocked(k));
      if (open !== lv.open) {
        lv.open = open;
        this.paintLayerLabel(lv, i, open);
        lv.panel.material.opacity = open ? 0.07 : 0.02;
        lv.outline.material.opacity = open ? 0.35 : 0.12;
      }
      lv.scan.position.y = (((now / 1000 + lv.phase) % 3.5) / 3.5) * LAYER_H - LAYER_H / 2;
      lv.scan.material.opacity = open ? 0.35 : 0.08;
    });
  }

  private createNodeVisual(node: SimNode): NodeVisual {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    const sideMat = new THREE.MeshStandardMaterial({ color: 0x111633, roughness: 0.45, metalness: 0.25 });
    const frontMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: 0xffffff,
      emissiveIntensity: 0.58,
      roughness: 0.42,
      metalness: 0.04,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.66, 0.14), [
      sideMat,
      sideMat,
      sideMat,
      sideMat,
      frontMat,
      sideMat,
    ]);

    const bar = new THREE.Mesh(this.barGeo, new THREE.MeshBasicMaterial({ color: 0x34d399 }));
    bar.position.set(-0.6, -0.27, 0.085);

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: TY[node.t].c,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.35,
      })
    );
    glow.scale.set(2.9, 1.9, 1);
    glow.position.z = -0.12;

    const group = new THREE.Group();
    group.add(glow, body, bar);

    for (const sx of [-0.71, 0.71]) {
      const port = new THREE.Mesh(
        new THREE.SphereGeometry(0.07, 14, 10),
        new THREE.MeshBasicMaterial({ color: sx > 0 ? 0x7dd3fc : 0xe8ebff })
      );
      port.position.x = sx;
      group.add(port);
    }

    this.scene.add(group);
    const visual: NodeVisual = { group, tex, canvas, bar, glow, sig: null };
    this.nodeMap.set(node, visual);
    return visual;
  }

  private syncNodes(now: number, game: Game, selected: SimNode | null): void {
    const alive = new Set(game.N);
    for (const [node, vis] of this.nodeMap) {
      if (!alive.has(node)) {
        this.scene.remove(vis.group);
        vis.tex.dispose();
        this.nodeMap.delete(node);
      }
    }

    for (const node of game.N) {
      const vis = this.nodeMap.get(node) ?? this.createNodeVisual(node);
      const isSelected = node === selected;
      const sig = `${node.k}|${node.big}|${node.t === 'kafka' ? Math.round(node.q / 1000) : ''}|${isSelected ? 1 : 0}`;
      if (vis.sig !== sig) {
        vis.sig = sig;
        drawNodeCard(vis.canvas, node, isSelected);
        vis.tex.needsUpdate = true;
      }

      const age = clamp((now - node.born) / 480, 0, 1);
      const spring = age < 1 ? 1 + 2.7 * Math.pow(age - 1, 3) + 1.7 * Math.pow(age - 1, 2) : 1;
      const overloaded = node.u > 0.95;

      vis.group.position.set(worldX(node.x), worldY(node.y), 0.1 + Math.sin(now / 900 + node.id) * 0.025);
      vis.group.scale.setScalar(Math.max(0.001, spring));

      vis.bar.scale.x = Math.max(0.001, Math.min(1, node.u));
      vis.bar.material.color.setHex(loadHex(node.u));

      vis.glow.material.color.set(overloaded ? '#fb7185' : isSelected ? '#7dd3fc' : TY[node.t].c);
      vis.glow.material.opacity = overloaded ? 0.55 + 0.3 * Math.sin(now / 150) : isSelected ? 0.6 : 0.35;
      vis.glow.scale.set(overloaded ? 3.4 : 2.9, overloaded ? 2.3 : 1.9, 1);
    }
  }

  private syncEdges(game: Game, draft: DraftLink | null): void {
    const alive = new Set(game.E);
    for (const [edge, vis] of this.edgeMap) {
      if (!alive.has(edge)) {
        this.scene.remove(vis.line);
        vis.geo.dispose();
        vis.mat.dispose();
        this.edgeMap.delete(edge);
      }
    }

    for (const edge of game.E) {
      let vis = this.edgeMap.get(edge);
      if (!vis) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(72), 3));
        const mat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.7 });
        const line = new THREE.Line(geo, mat);
        line.frustumCulled = false;
        this.scene.add(line);
        vis = { line, geo, mat };
        this.edgeMap.set(edge, vis);
      }

      const posAttr = vis.geo.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let j = 0; j < 24; j++) {
        const q = curvePoint(edge.a, edge.b, j / 23);
        arr[j * 3] = worldX(q.x);
        arr[j * 3 + 1] = worldY(q.y);
        arr[j * 3 + 2] = q.z;
      }
      posAttr.needsUpdate = true;
      vis.mat.color.setHex(edge.f > 0 ? loadHex(edge.b.u) : 0x3a4670);
      vis.mat.opacity = edge.f > 0 ? 0.95 : 0.45;
    }

    if (draft) {
      const posAttr = this.draftGeo.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const start = draft.fromPort === 'in' ? portIn(draft.from) : portOut(draft.from);
      const ax = start.x;
      const ay = start.y;
      for (let j = 0; j < 24; j++) {
        const q = curvePointRaw(ax, ay, draft.x, draft.y, j / 23);
        arr[j * 3] = worldX(q.x);
        arr[j * 3 + 1] = worldY(q.y);
        arr[j * 3 + 2] = q.z;
      }
      posAttr.needsUpdate = true;
      this.draftLine.visible = true;
    } else {
      this.draftLine.visible = false;
    }
  }

  private syncParticles(vfx: VfxSystem): void {
    let instance = 0;
    for (let i = 0; i < PACKET_LIMIT; i++) {
      const p = vfx.packets[i];
      for (let trail = 0; trail < PACKET_TRAIL_SEGMENTS; trail++) {
        const trailT = p ? p.t - trail * PACKET_TRAIL_GAP : -1;
        if (p && trailT >= 0) {
          const q = curvePoint(p.e.a, p.e.b, trailT);
          const scale = trail === 0 ? 1.2 : 0.82 * (1 - (trail - 1) * 0.18);
          this.dummy.position.set(worldX(q.x), worldY(q.y), q.z + (trail === 0 ? 0.02 : 0));
          this.dummy.scale.setScalar(scale);
          this.colorTmp.setHex(loadHex(p.e.b.u)).multiplyScalar(1 - trail * 0.13);
          this.packetMesh.setColorAt(instance, this.colorTmp);
        } else {
          this.dummy.scale.setScalar(0);
          this.packetMesh.setColorAt(instance, this.colorTmp.setHex(0x000000));
        }
        this.dummy.updateMatrix();
        this.packetMesh.setMatrixAt(instance, this.dummy.matrix);
        instance++;
      }
    }
    this.packetMesh.instanceMatrix.needsUpdate = true;
    if (this.packetMesh.instanceColor) this.packetMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < 320; i++) {
      if (i < vfx.sparks.length) {
        const s = vfx.sparks[i];
        this.dummy.position.set(worldX(s.x), worldY(s.y), 0.25);
        this.dummy.scale.setScalar(1);
        this.sparkMesh.setColorAt(i, this.colorTmp.set(s.c));
      } else {
        this.dummy.scale.setScalar(0);
      }
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
  }

  private syncRings(vfx: VfxSystem): void {
    for (const [ring, mesh] of this.ringMap) {
      if (!vfx.rings.includes(ring)) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.dispose();
        this.ringMap.delete(ring);
      }
    }
    for (const ring of vfx.rings) {
      let mesh = this.ringMap.get(ring);
      if (!mesh) {
        mesh = new THREE.Mesh(
          new THREE.RingGeometry(0.9, 1, 48),
          new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, depthWrite: false })
        );
        this.scene.add(mesh);
        this.ringMap.set(ring, mesh);
      }
      mesh.position.set(worldX(ring.x), worldY(ring.y), 0.08);
      mesh.scale.setScalar(ring.r / 90);
      mesh.material.opacity = Math.max(0, ring.l) * 0.8;
    }
  }

  render(
    now: number,
    game: Game,
    vfx: VfxSystem,
    mood: PlayerMood,
    selected: SimNode | null,
    draft: DraftLink | null
  ): void {
    const dt = this.lastRenderMs ? Math.min(0.05, Math.max(0.001, (now - this.lastRenderMs) / 1000)) : 1 / 60;
    this.lastRenderMs = now;

    this.syncLayers(now, game);
    this.syncEdges(game, draft);
    this.syncNodes(now, game, selected);
    this.syncParticles(vfx);
    this.syncRings(vfx);

    const look = { x: this.pointerNormX * 2, y: -this.pointerNormY * 2 };
    this.player.update(now / 1000, mood, look, {
      rps: game.RR,
      succ: game.succ,
      latMs: game.lat * 1.8,
      nodes: game.N.length,
      edges: game.E.length,
    });

    if (this.gltfMounted) {
      const ev =
        mood === 'coffee'
          ? 'coffee-break'
          : mood === 'down'
            ? 'incident'
            : mood === 'win'
              ? 'deploy-success'
              : mood === 'busy'
                ? 'coding'
                : 'idle';
      this.gltfMounted.dev.setState(stateForEvent(ev));
      this.gltfMounted.dev.setLookTarget(look.x, look.y);
      this.gltfMounted.dev.update(dt);
    }

    this.zoomScale += (this.targetZoomScale - this.zoomScale) * 0.14;
    const desiredZ = Math.max(5.7, this.baseCameraZ * this.zoomScale);
    this.camera.position.z += (desiredZ - this.camera.position.z) * 0.18;

    const viewHalfWidth =
      this.camera.position.z * Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect;
    const parallaxRange = Math.max(
      0,
      Math.min(this.isMobile ? 0.1 : 1.2, viewHalfWidth - 5.2)
    );
    this.camera.position.x += (this.pointerNormX * parallaxRange - this.camera.position.x) * 0.04;
    this.camera.position.y += (0.2 - this.pointerNormY * 0.6 - this.camera.position.y) * 0.04;
    this.camera.lookAt(0, -0.6, 0);

    if (this.composerBundle) {
      this.composerBundle.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
