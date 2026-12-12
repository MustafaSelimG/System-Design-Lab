/**
 * character-config.ts
 * ---------------------------------------------------------------------------
 * GLB karakter sisteminin SAF mantığı (Three.js / WebGL gerektirmez → vitest ile test edilir).
 *
 * "İsim sözleşmesi" (naming contract): Blender'da hazırladığın GLB içindeki
 * malzeme, nesne, shape key (morph target) ve animasyon adları burada tanımlı
 * adlarla eşleşmelidir. Eşleşmeyen opsiyonel parçalar sessizce atlanır;
 * eksikler GltfDeveloper.report içinde listelenir.
 */

// ── Tipler ────────────────────────────────────────────────────────────────

export type CharacterState = 'idle' | 'coding' | 'coffee' | 'alert' | 'celebrate';
export type HairStyle = 'cap' | 'short' | 'curly' | 'long';

export interface CharacterAppearance {
  outfitColor: string; // MAT_Shirt
  skinTone: string; // MAT_Skin
  hairStyle: HairStyle;
  hairColor: string; // MAT_Hair (+ MAT_Beard)
  beard: boolean;
  glasses: boolean;
  headset: boolean;
}

/** Referans görseldeki karakter: zeytin yeşili tişört, kahverengi kep, hafif sakal. */
export const DEFAULT_APPEARANCE: CharacterAppearance = {
  outfitColor: '#5c6b3e',
  skinTone: '#efb996',
  hairStyle: 'cap',
  hairColor: '#3a2315',
  beard: true,
  glasses: false,
  headset: true,
};

// ── İsim sözleşmesi ───────────────────────────────────────────────────────

/** Malzeme adları (Blender'da ".001" ekleri otomatik ayıklanır). */
export const MATERIAL_NAMES = [
  'MAT_Skin',
  'MAT_Hair',
  'MAT_Beard',
  'MAT_Shirt',
  'MAT_ShirtLogo',
  'MAT_Pants',
  'MAT_Shoes',
  'MAT_ShoeSole',
  'MAT_Cap',
  'MAT_Eye',
  'MAT_Teeth',
  'MAT_Watch',
  'MAT_WatchStrap',
  'MAT_Headset',
  'MAT_Glasses',
] as const;

/**
 * Görünürlüğü açılıp kapanan nesneler. DİKKAT: Three.js GLTFLoader nesne
 * adlarındaki nokta ve boşlukları siler/dönüştürür → adlarda "." kullanma.
 */
export const TOGGLE_OBJECTS = {
  hair: ['Cap', 'Hair_UnderCap', 'Hair_Short', 'Hair_Curly', 'Hair_Long'],
  beard: ['Beard'],
  glasses: ['Glasses'],
  headset: ['Headset'],
} as const;

/** Yüz rig'i: ARKit 52 blendshape adlarından kullandığımız alt küme. */
export const REQUIRED_MORPHS = [
  'eyeBlinkLeft',
  'eyeBlinkRight',
  'jawOpen',
  'mouthSmileLeft',
  'mouthSmileRight',
  'browInnerUp',
] as const;

// ── Durum → animasyon klibi + yüz ifadesi ─────────────────────────────────

export interface StateConfig {
  /** Klip adı adayları (küçük harf, "içerir" eşleşmesi, öncelik sırasıyla). */
  aliases: string[];
  loop: boolean;
  /** Tek seferlik klip bitince dönülecek durum. */
  returnTo?: CharacterState;
  fade: number;
  timeScale: number;
  /** Hedef yüz ifadesi (morph target adı → 0..1). */
  expression: Record<string, number>;
}

export const STATE_CONFIG: Record<CharacterState, StateConfig> = {
  idle: {
    aliases: ['idle', 'sitting_idle', 'sit_idle', 'breathing'],
    loop: true,
    fade: 0.4,
    timeScale: 1,
    expression: { mouthSmileLeft: 0.12, mouthSmileRight: 0.12 },
  },
  coding: {
    aliases: ['typing', 'type', 'coding', 'work'],
    loop: true,
    fade: 0.35,
    timeScale: 1,
    expression: { mouthSmileLeft: 0.18, mouthSmileRight: 0.18, browDownLeft: 0.12, browDownRight: 0.12 },
  },
  coffee: {
    aliases: ['coffee', 'drink', 'sip', 'cup'],
    loop: false,
    returnTo: 'coding',
    fade: 0.4,
    timeScale: 1,
    expression: { mouthSmileLeft: 0.4, mouthSmileRight: 0.4, cheekSquintLeft: 0.25, cheekSquintRight: 0.25 },
  },
  alert: {
    aliases: ['alert', 'surprise', 'react', 'shock', 'lookup'],
    loop: false,
    returnTo: 'coding',
    fade: 0.2,
    timeScale: 1.1,
    expression: { browInnerUp: 0.75, eyeWideLeft: 0.6, eyeWideRight: 0.6, jawOpen: 0.22 },
  },
  celebrate: {
    aliases: ['celebrate', 'victory', 'cheer', 'clap', 'win'],
    loop: false,
    returnTo: 'idle',
    fade: 0.25,
    timeScale: 1,
    expression: {
      mouthSmileLeft: 0.95,
      mouthSmileRight: 0.95,
      jawOpen: 0.3,
      cheekSquintLeft: 0.6,
      cheekSquintRight: 0.6,
      browInnerUp: 0.25,
    },
  },
};

// ── Saf yardımcılar ───────────────────────────────────────────────────────

/** "Mixamo.com|Typing_01" gibi adlardan alias'a uyan klibi bulur. */
export function resolveClip(clipNames: string[], aliases: string[]): string | undefined {
  const lowered = clipNames.map((n) => ({ raw: n, key: n.toLowerCase() }));
  for (const alias of aliases) {
    const hit = lowered.find((c) => c.key.includes(alias.toLowerCase()));
    if (hit) return hit.raw;
  }
  return undefined;
}

/** Blender'ın "MAT_Skin.001" eklerini atar. */
export function baseName(name: string): string {
  return name.replace(/\.\d+$/, '');
}

/** Saç stili → nesne görünürlüğü. */
export function hairVisibility(style: HairStyle): Record<string, boolean> {
  return {
    Cap: style === 'cap',
    Hair_UnderCap: style === 'cap',
    Hair_Short: style === 'short',
    Hair_Curly: style === 'curly',
    Hair_Long: style === 'long',
  };
}

/** Kare-bağımsız üstel yumuşatma. lambda ↑ → daha hızlı yakınsar. */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

/** İmleç (-1..1) → baş yaw/pitch açıları (radyan), sınırlı. */
export function gazeAngles(
  x: number,
  y: number,
  maxYaw = 0.55,
  maxPitch = 0.3,
): { yaw: number; pitch: number } {
  const cx = Math.max(-1, Math.min(1, x));
  const cy = Math.max(-1, Math.min(1, y));
  // Karakter +Z'ye bakar; ekranın sağı = +X → pozitif yaw. Yukarı bakış = negatif pitch (X ekseni).
  return { yaw: cx * maxYaw, pitch: -cy * maxPitch };
}

/**
 * Doğal göz kırpma zamanlayıcısı. update(dt) → 0..1 kapanma değeri.
 * Rastgele aralık (2.2–5.5 sn), %15 olasılıkla çift kırpma.
 */
export class Blinker {
  private wait: number;
  private t = -1; // <0 → kırpmıyor
  private readonly closeShare = 0.4;

  constructor(
    private readonly rng: () => number = Math.random,
    private readonly minGap = 2.2,
    private readonly maxGap = 5.5,
    private readonly duration = 0.16,
  ) {
    this.wait = this.nextGap();
  }

  private nextGap(): number {
    return this.minGap + this.rng() * (this.maxGap - this.minGap);
  }

  update(dt: number): number {
    if (this.t < 0) {
      this.wait -= dt;
      if (this.wait <= 0) this.t = 0;
      return 0;
    }
    this.t += dt;
    if (this.t >= this.duration) {
      this.t = -1;
      this.wait = this.rng() < 0.15 ? 0.22 : this.nextGap();
      return 0;
    }
    const p = this.t / this.duration;
    const v = p < this.closeShare ? p / this.closeShare : 1 - (p - this.closeShare) / (1 - this.closeShare);
    return v * v * (3 - 2 * v); // smoothstep
  }
}
