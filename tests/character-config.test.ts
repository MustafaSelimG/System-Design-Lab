import { describe, expect, it } from 'vitest';
import {
  Blinker,
  DEFAULT_APPEARANCE,
  STATE_CONFIG,
  baseName,
  damp,
  gazeAngles,
  hairVisibility,
  resolveClip,
} from '../src/character-config.ts';

describe('resolveClip', () => {
  const clips = ['Mixamo.com|Sitting_Idle', 'Mixamo.com|Typing_01', 'Victory_Cheer', 'Sip_Coffee'];

  it('alias önceliğine göre klip bulur', () => {
    expect(resolveClip(clips, STATE_CONFIG.coding.aliases)).toBe('Mixamo.com|Typing_01');
    expect(resolveClip(clips, STATE_CONFIG.celebrate.aliases)).toBe('Victory_Cheer');
    expect(resolveClip(clips, STATE_CONFIG.coffee.aliases)).toBe('Sip_Coffee');
  });

  it('büyük/küçük harf duyarsızdır', () => {
    expect(resolveClip(['TYPING'], ['typing'])).toBe('TYPING');
  });

  it('eşleşme yoksa undefined döner', () => {
    expect(resolveClip(['Walk'], STATE_CONFIG.alert.aliases)).toBeUndefined();
    expect(resolveClip([], ['idle'])).toBeUndefined();
  });
});

describe('baseName', () => {
  it('Blender ".001" eklerini atar', () => {
    expect(baseName('MAT_Skin.001')).toBe('MAT_Skin');
    expect(baseName('MAT_Skin')).toBe('MAT_Skin');
    expect(baseName('MAT_Shirt.12')).toBe('MAT_Shirt');
  });
});

describe('hairVisibility', () => {
  it('her stilde yalnızca ilgili nesneler görünür', () => {
    const cap = hairVisibility('cap');
    expect(cap.Cap && cap.Hair_UnderCap).toBe(true);
    expect(cap.Hair_Long || cap.Hair_Curly || cap.Hair_Short).toBe(false);

    for (const style of ['short', 'curly', 'long'] as const) {
      const v = hairVisibility(style);
      expect(Object.values(v).filter(Boolean)).toHaveLength(1);
      expect(v.Cap).toBe(false);
    }
  });
});

describe('damp', () => {
  it('hedefe doğru, aşmadan yakınsar', () => {
    let x = 0;
    for (let i = 0; i < 120; i++) {
      x = damp(x, 1, 8, 1 / 60);
      expect(x).toBeLessThanOrEqual(1);
    }
    expect(x).toBeGreaterThan(0.99);
  });

  it('kare hızından bağımsızdır', () => {
    let a = 0;
    for (let i = 0; i < 60; i++) a = damp(a, 1, 5, 1 / 60);
    let b = 0;
    for (let i = 0; i < 30; i++) b = damp(b, 1, 5, 1 / 30);
    expect(a).toBeCloseTo(b, 6);
  });
});

describe('gazeAngles', () => {
  it('sınırlara kırpar', () => {
    const g = gazeAngles(5, -5, 0.5, 0.2);
    expect(g.yaw).toBeCloseTo(0.5);
    expect(g.pitch).toBeCloseTo(0.2);
  });

  it('ortada sıfırdır, yukarı bakış negatif pitch üretir', () => {
    expect(gazeAngles(0, 0)).toEqual({ yaw: 0, pitch: -0 });
    expect(gazeAngles(0, 1).pitch).toBeLessThan(0);
  });
});

describe('Blinker', () => {
  it('beklerken 0, kırpma sırasında 0..1 aralığında ve tepe noktası 1 civarında', () => {
    const b = new Blinker(() => 0.5, 1, 1, 0.2); // sabit 1 sn aralık
    let max = 0;
    let sawOpenAfter = false;
    let blinked = false;
    for (let i = 0; i < 400; i++) {
      const v = b.update(1 / 100);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      if (v > 0) blinked = true;
      if (blinked && v === 0) sawOpenAfter = true;
      max = Math.max(max, v);
    }
    expect(blinked).toBe(true);
    expect(sawOpenAfter).toBe(true);
    expect(max).toBeGreaterThan(0.95);
  });

  it('ilk kırpmadan önce göz açıktır', () => {
    const b = new Blinker(() => 0.9, 2, 5, 0.16);
    expect(b.update(0.5)).toBe(0);
  });
});

describe('DEFAULT_APPEARANCE', () => {
  it('referans karakter: kepli, sakallı, kulaklıklı, gözlüksüz', () => {
    expect(DEFAULT_APPEARANCE.hairStyle).toBe('cap');
    expect(DEFAULT_APPEARANCE.beard).toBe(true);
    expect(DEFAULT_APPEARANCE.headset).toBe(true);
    expect(DEFAULT_APPEARANCE.glasses).toBe(false);
  });

  it('renkler geçerli hex', () => {
    for (const c of [DEFAULT_APPEARANCE.outfitColor, DEFAULT_APPEARANCE.skinTone, DEFAULT_APPEARANCE.hairColor]) {
      expect(c).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});

describe('STATE_CONFIG', () => {
  it('tek seferlik durumların dönüş hedefi vardır, döngülülerin yoktur', () => {
    for (const cfg of Object.values(STATE_CONFIG)) {
      if (cfg.loop) expect(cfg.returnTo).toBeUndefined();
      else expect(cfg.returnTo).toBeDefined();
    }
  });
});
