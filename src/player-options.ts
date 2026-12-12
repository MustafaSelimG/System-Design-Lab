export type Outfit = 'olive' | 'navy' | 'slate' | 'crimson' | 'charcoal';
export type HairStyle = 'cap' | 'short' | 'curly' | 'long';
export type HairColor = 'brown' | 'black' | 'blonde';
export type SkinTone = 'warm' | 'medium' | 'deep';
export type HeadsetOption = 'on' | 'off';
export type GlassesOption = 'none' | 'round';
export type BeardOption = 'stubble' | 'clean';
export type StationAngle = 'left45' | 'front' | 'right45';

export interface PlayerCustomization {
  outfit: Outfit;
  hairStyle: HairStyle;
  hairColor: HairColor;
  skinTone: SkinTone;
  headset: HeadsetOption;
  glasses: GlassesOption;
  beard: BeardOption;
  angle: StationAngle;
}

export const DEFAULT_CUSTOMIZATION: PlayerCustomization = {
  outfit: 'olive',
  hairStyle: 'cap',
  hairColor: 'brown',
  skinTone: 'warm',
  headset: 'on',
  glasses: 'none',
  beard: 'stubble',
  angle: 'right45',
};

export const OUTFIT_COLORS: Record<Outfit, number> = {
  olive: 0x556b47,
  navy: 0x294c70,
  slate: 0x4d5969,
  crimson: 0x7b3f48,
  charcoal: 0x262b33,
};

export const OUTFIT_TRIM_COLORS: Record<Outfit, number> = {
  olive: 0x3b4d33,
  navy: 0x1b344d,
  slate: 0x343d49,
  crimson: 0x572830,
  charcoal: 0x171b21,
};

export const HAIR_COLORS: Record<HairColor, number> = {
  brown: 0x3b2a22,
  black: 0x161619,
  blonde: 0x8e7242,
};

export const HAIR_LIGHT_COLORS: Record<HairColor, number> = {
  brown: 0x5c4234,
  black: 0x2c2c32,
  blonde: 0xc2a264,
};

export const SKIN_COLORS: Record<SkinTone, number> = {
  warm: 0xd9a17e,
  medium: 0xb57c5a,
  deep: 0x754a35,
};

export const STATION_ANGLES: Record<StationAngle, number> = {
  left45: -0.46,
  front: 0,
  right45: 0.42,
};

export function resolveCustomization(
  partial: Partial<PlayerCustomization> = {}
): PlayerCustomization {
  return { ...DEFAULT_CUSTOMIZATION, ...partial };
}
