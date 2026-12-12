/**
 * character-gltf.ts
 * ---------------------------------------------------------------------------
 * Üretim kalitesinde GLB karakter. Procedural karakterin (player.ts) yerine geçer
 * ya da onunla birlikte "fallback" olarak yaşar.
 *
 *  - GLTFLoader + Meshopt (gltf-transform ile sıkıştırılmış GLB)
 *  - MeshPhysicalMaterial yükseltmesi (kumaş sheen, cilt, saç anisotropy, göz clearcoat)
 *  - ARKit morph target'larıyla göz kırpma, ifade, bakış, konuşma
 *  - Baş/boyun bakış takibi (animasyon üstüne additif, eksenden bağımsız)
 *  - Animasyon durum makinesi: idle / coding / coffee / alert / celebrate
 *  - Özelleştirici API: setAppearance() → renk, saç stili, sakal, gözlük, kulaklık
 *
 * Three.js r160 ile yazıldı (package.json: three ^0.160.0).
 */
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {
  Blinker,
  DEFAULT_APPEARANCE,
  MATERIAL_NAMES,
  REQUIRED_MORPHS,
  STATE_CONFIG,
  baseName,
  damp,
  gazeAngles,
  hairVisibility,
  resolveClip,
  type CharacterAppearance,
  type CharacterState,
} from './character-config.ts';

// ── Malzeme ön ayarları ───────────────────────────────────────────────────

type Preset = (m: THREE.MeshPhysicalMaterial) => void;

const PRESETS: Record<string, Preset> = {
  // Cilt: gerçek SSS yerine sıcak sheen + düşük speküler → Pixar tarzı yumuşak görünüm
  MAT_Skin: (m) => {
    m.roughness = 0.52;
    m.metalness = 0;
    m.specularIntensity = 0.55;
    m.sheen = 0.45;
    m.sheenRoughness = 0.55;
    m.sheenColor.set('#ff9d82');
    m.clearcoat = 0.04;
    m.clearcoatRoughness = 0.5;
  },
  MAT_Hair: (m) => {
    m.roughness = 0.42;
    m.metalness = 0;
    m.anisotropy = 0.35;
    if (m.alphaMap || m.transparent) {
      // Saç kartları: yumuşak kenar için alpha-to-coverage (MSAA ile birlikte)
      m.transparent = false;
      m.alphaTest = 0.5;
      m.alphaToCoverage = true;
      m.side = THREE.DoubleSide;
    }
  },
  MAT_Beard: (m) => {
    m.roughness = 0.58;
    m.sheen = 0.25;
  },
  MAT_Shirt: (m) => {
    m.roughness = 0.88;
    m.metalness = 0;
    m.sheen = 1;
    m.sheenRoughness = 0.45;
  },
  MAT_ShirtLogo: (m) => {
    m.roughness = 0.7;
  },
  MAT_Pants: (m) => {
    m.roughness = 0.82;
    m.sheen = 0.7;
    m.sheenRoughness = 0.6;
    m.sheenColor.set('#7a93bd');
  },
  MAT_Shoes: (m) => {
    m.roughness = 0.78;
    m.sheen = 0.3;
  },
  MAT_ShoeSole: (m) => {
    m.roughness = 0.45;
    m.clearcoat = 0.2;
  },
  MAT_Cap: (m) => {
    m.roughness = 0.85;
    m.sheen = 0.8;
    m.sheenRoughness = 0.5;
    m.sheenColor.set('#8a6f5a');
  },
  MAT_Eye: (m) => {
    m.roughness = 0.15;
    m.clearcoat = 1;
    m.clearcoatRoughness = 0.02;
    m.specularIntensity = 1;
  },
  MAT_Teeth: (m) => {
    m.roughness = 0.3;
  },
  MAT_Watch: (m) => {
    m.roughness = 0.25;
    m.clearcoat = 0.6;
  },
  MAT_WatchStrap: (m) => {
    m.roughness = 0.7;
  },
  MAT_Headset: (m) => {
    m.roughness = 0.45;
    m.clearcoat = 0.3;
  },
  MAT_Glasses: (m) => {
    m.roughness = 0.05;
    m.transparent = true;
    m.opacity = 0.18;
  },
};

const TEXTURE_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap'] as const;

function toPhysical(src: THREE.Material): THREE.MeshPhysicalMaterial | null {
  if (src instanceof THREE.MeshPhysicalMaterial) return src;
  if (src instanceof THREE.MeshStandardMaterial) {
    const m = new THREE.MeshPhysicalMaterial();
    THREE.MeshStandardMaterial.prototype.copy.call(m, src); // ortak alanları taşır
    return m;
  }
  return null;
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      for (const key of TEXTURE_KEYS) {
        (m as THREE.MeshStandardMaterial)[key]?.dispose();
      }
      m.dispose();
    }
  });
}

// ── Tipler ────────────────────────────────────────────────────────────────

export interface LoadOptions {
  /** Model ölçeği (Mixamo/Blender çıktısı metre ise 1). */
  scale?: number;
  /** Oturma yüksekliği / konum ayarı. */
  position?: THREE.Vector3;
  rotationY?: number;
  /** Cihazın desteklediği maksimum anisotropy; renderer.capabilities.getMaxAnisotropy(). */
  maxAnisotropy?: number;
  /** scene.environment (PMREM) yansıma gücü. r160'ta materyal başına ayarlanır. */
  envMapIntensity?: number;
  /** Ek animasyon GLB'leri (aynı iskelet adlarıyla). */
  extraClipUrls?: string[];
  /** Mixamo hips X/Z kaymasını kilitler (oturan karakter yerinde kalsın). */
  lockHipsXZ?: boolean;
  appearance?: Partial<CharacterAppearance>;
}

export interface CharacterReport {
  triangles: number;
  materials: string[];
  missingMaterials: string[];
  objects: string[];
  morphTargets: string[];
  missingMorphs: string[];
  clips: string[];
  stateClips: Record<CharacterState, string | null>;
  hasHeadBone: boolean;
}

interface MorphBinding {
  mesh: THREE.Mesh;
  index: number;
}

// Tekrar kullanılan geçici nesneler (GC baskısı yok)
const _qOff = new THREE.Quaternion();
const _qRoot = new THREE.Quaternion();
const _qParent = new THREE.Quaternion();
const _qRel = new THREE.Quaternion();
const _qRelInv = new THREE.Quaternion();
const _qWeighted = new THREE.Quaternion();
const _qInv = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _v = new THREE.Vector3();
const _color = new THREE.Color();

// ── Ana sınıf ─────────────────────────────────────────────────────────────

export class GltfDeveloper {
  readonly root = new THREE.Group();
  readonly report: CharacterReport;

  private readonly model: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;
  private readonly loader: GLTFLoader;
  private readonly opts: LoadOptions;
  private readonly clips = new Map<string, THREE.AnimationClip>();
  private action: THREE.AnimationAction | null = null;
  private _state: CharacterState = 'idle';

  private readonly materials = new Map<string, THREE.MeshPhysicalMaterial>();
  private readonly named = new Map<string, THREE.Object3D>();
  private readonly morphs = new Map<string, MorphBinding[]>();

  private appearance: CharacterAppearance = { ...DEFAULT_APPEARANCE };

  private readonly blinker = new Blinker();
  private readonly exprCur = new Map<string, number>();
  private exprTarget: Record<string, number> = {};
  private readonly frame = new Map<string, number>();
  private speech = 0;

  private look = { x: 0, y: 0 };
  private lookCur = { x: 0, y: 0 };
  private headBone: THREE.Object3D | null = null;
  private neckBone: THREE.Object3D | null = null;
  private gazeApplied: { bone: THREE.Object3D; q: THREE.Quaternion }[] = [];

  // ── Yükleme ──

  static async load(url: string, opts: LoadOptions = {}): Promise<GltfDeveloper> {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(url);
    const dev = new GltfDeveloper(gltf, loader, opts);
    for (const extra of opts.extraClipUrls ?? []) await dev.addClipsFrom(extra);
    dev.refreshReport();
    dev.setState('idle');
    return dev;
  }

  private constructor(gltf: GLTF, loader: GLTFLoader, opts: LoadOptions) {
    this.loader = loader;
    this.opts = opts;
    this.model = gltf.scene;
    this.root.add(this.model);
    this.root.name = 'GltfDeveloper';
    this.root.scale.setScalar(opts.scale ?? 1);
    if (opts.position) this.root.position.copy(opts.position);
    this.root.rotation.y = opts.rotationY ?? 0;

    this.prepare(opts);
    this.mixer = new THREE.AnimationMixer(this.model);
    for (const clip of gltf.animations) this.registerClip(clip);

    // Tek seferlik klip bitince geri dön (coffee → coding gibi)
    this.mixer.addEventListener('finished', (e) => {
      if (e.action !== this.action) return;
      const back = STATE_CONFIG[this._state].returnTo;
      if (back) this.setState(back);
    });

    this.report = this.buildReport(gltf);
    this.setAppearance({ ...DEFAULT_APPEARANCE, ...opts.appearance });
  }

  /** Sahne düğümlerini gez: gölge, malzeme yükseltme, morph ve kemik keşfi. */
  private prepare(opts: LoadOptions): void {
    const converted = new Map<THREE.Material, THREE.MeshPhysicalMaterial>();
    const aniso = opts.maxAnisotropy ?? 8;
    const env = opts.envMapIntensity ?? 1;

    this.model.traverse((obj) => {
      if (obj.name) this.named.set(obj.name, obj);

      const bone = obj as THREE.Bone;
      if (bone.isBone) {
        if (!this.headBone && /head$/i.test(obj.name)) this.headBone = obj;
        if (!this.neckBone && /neck$/i.test(obj.name)) this.neckBone = obj;
      }

      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // Skin animasyonunda sınır küresi eskiyebilir → kırpmayı kapat
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) mesh.frustumCulled = false;

      // Morph target'lar
      if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
        for (const [name, index] of Object.entries(mesh.morphTargetDictionary)) {
          const list = this.morphs.get(name) ?? [];
          list.push({ mesh, index });
          this.morphs.set(name, list);
        }
      }

      // Malzemeler
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const next = list.map((src) => {
        const cached = converted.get(src);
        if (cached) return cached;
        const phys = toPhysical(src);
        if (!phys) return src;
        const key = baseName(phys.name);
        PRESETS[key]?.(phys);
        phys.envMapIntensity = env;
        for (const tk of TEXTURE_KEYS) {
          const tex = phys[tk];
          if (tex) tex.anisotropy = aniso;
        }
        if (phys !== src) src.dispose();
        phys.needsUpdate = true;
        converted.set(src, phys);
        this.materials.set(key, phys);
        return phys;
      });
      mesh.material = Array.isArray(mesh.material) ? next : next[0];
    });
  }

  // ── Animasyon ──

  private registerClip(clip: THREE.AnimationClip): void {
    if (this.opts.lockHipsXZ ?? true) {
      for (const track of clip.tracks) {
        if (/hips\.position$/i.test(track.name)) {
          const v = track.values;
          const x0 = v[0];
          const z0 = v[2];
          for (let i = 0; i < v.length; i += 3) {
            v[i] = x0;
            v[i + 2] = z0;
          }
        }
      }
    }
    this.clips.set(clip.name, clip);
  }

  /** Ayrı GLB'den (ör. Mixamo animasyon paketi) klip ekler. İskelet adları aynı olmalı. */
  async addClipsFrom(url: string): Promise<void> {
    const gltf = await this.loader.loadAsync(url);
    for (const clip of gltf.animations) this.registerClip(clip);
    disposeObject(gltf.scene);
    this.refreshReport();
  }

  get state(): CharacterState {
    return this._state;
  }

  setState(state: CharacterState): void {
    const cfg = STATE_CONFIG[state];
    const sameAndRunning = state === this._state && this.action?.isRunning();
    if (sameAndRunning) return;
    this._state = state;
    this.exprTarget = cfg.expression;

    const clipName = resolveClip([...this.clips.keys()], cfg.aliases);
    const clip = clipName ? this.clips.get(clipName) : undefined;
    if (!clip) return; // klip yoksa yalnızca yüz ifadesi değişir

    const next = this.mixer.clipAction(clip);
    next.reset();
    next.enabled = true;
    next.setEffectiveTimeScale(cfg.timeScale);
    next.setEffectiveWeight(1);
    next.setLoop(cfg.loop ? THREE.LoopRepeat : THREE.LoopOnce, cfg.loop ? Infinity : 1);
    next.clampWhenFinished = !cfg.loop;
    if (this.action && this.action !== next) next.crossFadeFrom(this.action, cfg.fade, false);
    else next.fadeIn(cfg.fade);
    next.play();
    this.action = next;
  }

  // ── Özelleştirici ──

  getAppearance(): CharacterAppearance {
    return { ...this.appearance };
  }

  setAppearance(patch: Partial<CharacterAppearance>): void {
    const a = (this.appearance = { ...this.appearance, ...patch });

    this.materials.get('MAT_Shirt')?.color.set(a.outfitColor);
    this.materials.get('MAT_Skin')?.color.set(a.skinTone);
    this.materials.get('MAT_Hair')?.color.set(a.hairColor);
    this.materials.get('MAT_Beard')?.color.set(a.hairColor);

    // Tişört sheen rengi = ana renk, beyaza doğru açılmış → kumaş "tüylülüğü"
    const shirt = this.materials.get('MAT_Shirt');
    if (shirt) shirt.sheenColor.copy(_color.set(a.outfitColor).lerp(new THREE.Color('#ffffff'), 0.5));

    for (const [name, visible] of Object.entries(hairVisibility(a.hairStyle))) {
      const o = this.named.get(name);
      if (o) o.visible = visible;
    }
    const toggle = (name: string, on: boolean) => {
      const o = this.named.get(name);
      if (o) o.visible = on;
    };
    toggle('Beard', a.beard);
    toggle('Glasses', a.glasses);
    toggle('Headset', a.headset);
  }

  // ── Bakış / konuşma ──

  /** İmleç ekran koordinatı, -1..1 (sağ = +x, yukarı = +y). Karakter kameraya bakıyorsa kullan. */
  setLookTarget(x: number, y: number): void {
    this.look.x = x;
    this.look.y = y;
  }

  /** Dünya uzayında bir noktaya bak (kamera açısından bağımsız). null → ortaya dön. */
  lookAtWorld(point: THREE.Vector3 | null): void {
    if (!point || !this.headBone) {
      this.look.x = 0;
      this.look.y = 0;
      return;
    }
    this.headBone.getWorldPosition(_v);
    this.root.worldToLocal(_v);
    const target = this.root.worldToLocal(point.clone());
    const dx = target.x - _v.x;
    const dy = target.y - _v.y;
    const dz = target.z - _v.z;
    const yaw = Math.atan2(dx, dz);
    const pitch = Math.atan2(dy, Math.hypot(dx, dz));
    this.look.x = yaw / 0.55;
    this.look.y = pitch / 0.3;
  }

  /** 0..1 ses seviyesi → çene açıklığı (basit lip-sync). */
  setSpeechLevel(level: number): void {
    this.speech = Math.max(0, Math.min(1, level));
  }

  // ── Kare güncellemesi ──

  update(dt: number): void {
    this.removeGaze(); // geçen karenin bakış ofsetini geri al
    this.mixer.update(dt);
    this.updateFace(dt);
    this.applyGaze(dt);
  }

  private updateFace(dt: number): void {
    const f = this.frame;
    f.clear();

    // 1) Durum ifadesi (yumuşak geçiş)
    const keys = new Set<string>([...this.exprCur.keys(), ...Object.keys(this.exprTarget)]);
    for (const k of keys) {
      const cur = damp(this.exprCur.get(k) ?? 0, this.exprTarget[k] ?? 0, 7, dt);
      this.exprCur.set(k, cur);
      f.set(k, cur);
    }

    // 2) Konuşma
    if (this.speech > 0) f.set('jawOpen', Math.max(f.get('jawOpen') ?? 0, this.speech * 0.65));

    // 3) Göz kırpma
    const blink = this.blinker.update(dt);
    f.set('eyeBlinkLeft', Math.max(f.get('eyeBlinkLeft') ?? 0, blink));
    f.set('eyeBlinkRight', Math.max(f.get('eyeBlinkRight') ?? 0, blink));

    // 4) Göz bakışı (morph target varsa). x>0 → karakterin soluna: sol göz dışa, sağ göz içe
    const { x, y } = this.lookCur;
    const right = Math.max(0, x) * 0.8;
    const left = Math.max(0, -x) * 0.8;
    const up = Math.max(0, y) * 0.8;
    const down = Math.max(0, -y) * 0.8;
    f.set('eyeLookOutLeft', right);
    f.set('eyeLookInRight', right);
    f.set('eyeLookInLeft', left);
    f.set('eyeLookOutRight', left);
    f.set('eyeLookUpLeft', up);
    f.set('eyeLookUpRight', up);
    f.set('eyeLookDownLeft', down);
    f.set('eyeLookDownRight', down);

    for (const [name, value] of f) {
      const bindings = this.morphs.get(name);
      if (!bindings) continue;
      for (const b of bindings) b.mesh.morphTargetInfluences![b.index] = value;
    }
  }

  /**
   * Baş/boyun bakışı: ofset, kök uzayında tanımlanır ve kemiğin ebeveyn uzayına
   * çevrilir → kemik eksenleri (Mixamo/Rigify/Meshy) fark etmez.
   */
  private applyGaze(dt: number): void {
    this.lookCur.x = damp(this.lookCur.x, Math.max(-1, Math.min(1, this.look.x)), 6, dt);
    this.lookCur.y = damp(this.lookCur.y, Math.max(-1, Math.min(1, this.look.y)), 6, dt);

    const bones: [THREE.Object3D | null, number][] = [
      [this.neckBone, 0.3],
      [this.headBone, 0.7],
    ];
    const { yaw, pitch } = gazeAngles(this.lookCur.x, this.lookCur.y);
    _qOff.setFromEuler(_euler.set(pitch, yaw, 0, 'YXZ'));
    this.root.updateWorldMatrix(true, false);
    this.root.getWorldQuaternion(_qRoot);

    for (const [bone, weight] of bones) {
      if (!bone?.parent) continue;
      bone.parent.getWorldQuaternion(_qParent);
      _qRel.copy(_qRoot).invert().multiply(_qParent); // ebeveynin kök'e göre dönüşü
      _qRelInv.copy(_qRel).invert();
      _qWeighted.identity().slerp(_qOff, weight);
      const q = new THREE.Quaternion().copy(_qRelInv).multiply(_qWeighted).multiply(_qRel);
      bone.quaternion.premultiply(q);
      this.gazeApplied.push({ bone, q });
    }
  }

  private removeGaze(): void {
    for (let i = this.gazeApplied.length - 1; i >= 0; i--) {
      const { bone, q } = this.gazeApplied[i];
      bone.quaternion.premultiply(_qInv.copy(q).invert());
    }
    this.gazeApplied.length = 0;
  }

  // ── Rapor ──

  private buildReport(gltf: GLTF): CharacterReport {
    let triangles = 0;
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const g = m.geometry;
      triangles += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    });
    const materials = [...this.materials.keys()];
    const morphTargets = [...this.morphs.keys()];
    return {
      triangles: Math.round(triangles),
      materials,
      missingMaterials: MATERIAL_NAMES.filter((n) => !this.materials.has(n)),
      objects: [...this.named.keys()],
      morphTargets,
      missingMorphs: REQUIRED_MORPHS.filter((n) => !this.morphs.has(n)),
      clips: [...this.clips.keys()],
      stateClips: this.stateClips(),
      hasHeadBone: !!this.headBone,
    };
  }

  private stateClips(): Record<CharacterState, string | null> {
    const names = [...this.clips.keys()];
    const out = {} as Record<CharacterState, string | null>;
    for (const s of Object.keys(STATE_CONFIG) as CharacterState[]) {
      out[s] = resolveClip(names, STATE_CONFIG[s].aliases) ?? null;
    }
    return out;
  }

  private refreshReport(): void {
    (this.report as CharacterReport).clips = [...this.clips.keys()];
    (this.report as CharacterReport).stateClips = this.stateClips();
  }

  // ── Temizlik ──

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    disposeObject(this.model);
    this.root.removeFromParent();
  }
}
