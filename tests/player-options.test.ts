import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CUSTOMIZATION,
  HAIR_COLORS,
  OUTFIT_COLORS,
  SKIN_COLORS,
  STATION_ANGLES,
  resolveCustomization,
} from '../src/player-options.ts';

describe('Player customization', () => {
  it('uses the reference character defaults', () => {
    expect(resolveCustomization()).toEqual(DEFAULT_CUSTOMIZATION);
    expect(DEFAULT_CUSTOMIZATION.headset).toBe('on');
    expect(DEFAULT_CUSTOMIZATION.glasses).toBe('none');
    expect(DEFAULT_CUSTOMIZATION.beard).toBe('stubble');
    expect(DEFAULT_CUSTOMIZATION.angle).toBe('right45');
  });

  it('allows outfit, hair style, hair color, skin tone, beard, glasses, headset and angle changes', () => {
    const result = resolveCustomization({
      outfit: 'navy',
      hairStyle: 'curly',
      hairColor: 'blonde',
      skinTone: 'deep',
      headset: 'off',
      glasses: 'round',
      beard: 'clean',
      angle: 'left45',
    });

    expect(result.outfit).toBe('navy');
    expect(result.hairStyle).toBe('curly');
    expect(result.hairColor).toBe('blonde');
    expect(result.skinTone).toBe('deep');
    expect(result.headset).toBe('off');
    expect(result.glasses).toBe('round');
    expect(result.beard).toBe('clean');
    expect(result.angle).toBe('left45');
    expect(OUTFIT_COLORS[result.outfit]).toBeGreaterThan(0);
    expect(HAIR_COLORS[result.hairColor]).toBeGreaterThan(0);
    expect(SKIN_COLORS[result.skinTone]).toBeGreaterThan(0);
    expect(STATION_ANGLES[result.angle]).toBeLessThan(0);
  });
});
