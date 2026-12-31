import type { ThemeName } from '../sim/types';

export interface Theme {
  hazeLow: number; hazeHigh: number;
  stone: number; earth: number; bark: number; grass: number | null;
  moon: number; moonPower: number; sky: number; ground: number; ambient: number;
  /** What the walls are made of. */
  wall: 'brick' | 'fieldstone' | 'strata' | 'plaster' | 'roots' | 'charred';
  courses: number;
  /** Rain on the ground catches the light. */
  wet?: boolean;
  backdrop: 'trees' | 'quarry' | 'halls' | 'hollow' | 'burnt';
  weather: 'ash' | 'leaves' | 'dust' | 'rain' | 'motes' | 'embers';
  shafts: number;
  sun?: { color: number; y: number; size: number };
  /** Root note of the ambient drone. */
  note: number;
}

/** Charcoal and ash throughout; each place leans toward its own temperature. */
export const THEMES: Record<ThemeName, Theme> = {
  wood: {
    hazeLow: 0x7e8790, hazeHigh: 0x23272d, stone: 0xa6a5a2, earth: 0x55514d, bark: 0x3b3a3b, grass: 0x4c4238,
    moon: 0xaebccb, moonPower: 2.3, sky: 0xa3aebb, ground: 0x3a3836, ambient: 2.1, wall: 'fieldstone', courses: 6, backdrop: 'trees', weather: 'leaves', shafts: 0.17, note: 58.3,
  },
  forest: {
    hazeLow: 0xa39b8e, hazeHigh: 0x3a3733, stone: 0x928b82, earth: 0x5a534b, bark: 0x4a4641, grass: 0x46413a,
    moon: 0xb9b6ae, moonPower: 1.7, sky: 0xa8a39a, ground: 0x3a342d, ambient: 1.7, wall: 'brick', courses: 7, backdrop: 'trees', weather: 'ash', shafts: 0.1, note: 55,
  },
  quarry: {
    hazeLow: 0xb29a75, hazeHigh: 0x443a30, stone: 0x969089, earth: 0x6b5c49, bark: 0x5a4c3d, grass: 0x6d5a3e,
    moon: 0xe2cfa9, moonPower: 2.0, sky: 0xc9b38f, ground: 0x4a3a28, ambient: 1.6, wall: 'strata', courses: 4, backdrop: 'quarry', weather: 'dust', shafts: 0.16, note: 49,
  },
  lamps: {
    hazeLow: 0x74838e, hazeHigh: 0x1f262d, stone: 0x7d868c, earth: 0x434b50, bark: 0x363d42, grass: null,
    moon: 0xa9bccb, moonPower: 1.6, sky: 0x8496a3, ground: 0x272c30, ambient: 1.6, wall: 'plaster', wet: true, courses: 9, backdrop: 'halls', weather: 'rain', shafts: 0.05, note: 46.2,
  },
  hollow: {
    hazeLow: 0x7f8c74, hazeHigh: 0x20261f, stone: 0x7d8473, earth: 0x454b3c, bark: 0x343a30, grass: 0x49553a,
    moon: 0xb4c2a2, moonPower: 1.3, sky: 0x8a9a7c, ground: 0x22281e, ambient: 1.35, wall: 'roots', courses: 6, backdrop: 'hollow', weather: 'motes', shafts: 0.12, note: 41.2,
  },
  ember: {
    hazeLow: 0x8a3f30, hazeHigh: 0x1f1018, stone: 0x8a807c, earth: 0x4a3a36, bark: 0x33211f, grass: 0x4a2c22,
    moon: 0xf0a27c, moonPower: 1.6, sky: 0xb56a4e, ground: 0x34201c, ambient: 1.5, wall: 'charred', courses: 7, backdrop: 'burnt', weather: 'embers', shafts: 0.1,
    sun: { color: 0xffc08a, y: 9, size: 17 }, note: 51.9,
  },
};

/** Athar himself never changes. */
export const PALETTE = {
  cloth: 0x211f25, clothDark: 0x121116, scarf: 0x47191a, leather: 0x231a14, bandage: 0x453d31, skin: 0x553c2f,
  amber: 0xffa53c,
  /** Light from lamps, and the rings that answer to it. */
  pale: 0xcfe4f2,
} as const;
