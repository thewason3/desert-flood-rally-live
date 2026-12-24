import type { BiomeDef, DifficultyProfile, DisasterType } from '../types/events';

export const DEFAULT_TRACK_LENGTH = 10000;
export const SPRINT_TRACK_LENGTH = 3000;

export const BIOMES: BiomeDef[] = [
  {
    id: 'golden_dunes',
    name: 'DUNAS DORADAS',
    startZ: 0,
    endZ: 2000,
    sandColor: 0xd99b52,
    roadColor: 0x9c6b3b,
    skyTopColor: 0x161b2e,
    skyMidColor: 0x3b2c42,
    skyHorizonColor: 0xe6843c,
    fogColor: 0xc27b48,
    fogDensity: 0.0022,
    gripMultiplier: 1.0,
    roadWidth: 26,
    curveAmplitude: 18,
    duneHeight: 3.2,
    canyonWalls: false,
    isSaltFlat: false,
    isAsphalt: false,
    ambientHazardRate: 0.08,
  },
  {
    id: 'red_canyon',
    name: 'CAÑÓN ROJO',
    startZ: 2000,
    endZ: 4000,
    sandColor: 0xb85233,
    roadColor: 0x7d3b27,
    skyTopColor: 0x1a1426,
    skyMidColor: 0x4d2630,
    skyHorizonColor: 0xd9612b,
    fogColor: 0xa64e32,
    fogDensity: 0.0025,
    gripMultiplier: 0.95,
    roadWidth: 22,
    curveAmplitude: 28,
    duneHeight: 2.6,
    canyonWalls: true,
    isSaltFlat: false,
    isAsphalt: false,
    ambientHazardRate: 0.13,
  },
  {
    id: 'cracked_salt',
    name: 'SALAR AGRIETADO',
    startZ: 4000,
    endZ: 6000,
    sandColor: 0xd6cfc2,
    roadColor: 0xb5ab9a,
    skyTopColor: 0x151e2b,
    skyMidColor: 0x384654,
    skyHorizonColor: 0xdf9e63,
    fogColor: 0xb8a68e,
    fogDensity: 0.002,
    gripMultiplier: 0.72,
    roadWidth: 34,
    curveAmplitude: 14,
    duneHeight: 1.1,
    canyonWalls: false,
    isSaltFlat: true,
    isAsphalt: false,
    ambientHazardRate: 0.18,
  },
  {
    id: 'ruined_highway',
    name: 'AUTOPISTA EN RUINAS',
    startZ: 6000,
    endZ: 8000,
    sandColor: 0x997c5b,
    roadColor: 0x3c3d42,
    skyTopColor: 0x10131f,
    skyMidColor: 0x2f293b,
    skyHorizonColor: 0xc95b2e,
    fogColor: 0x7d5d48,
    fogDensity: 0.0027,
    gripMultiplier: 1.05,
    roadWidth: 23,
    curveAmplitude: 22,
    duneHeight: 2.2,
    canyonWalls: false,
    isSaltFlat: false,
    isAsphalt: true,
    ambientHazardRate: 0.23,
  },
  {
    id: 'ark_crater',
    name: 'CRÁTER DEL ARCA',
    startZ: 8000,
    endZ: 10000,
    sandColor: 0x473a36,
    roadColor: 0x2b2424,
    skyTopColor: 0x0b0712,
    skyMidColor: 0x3d121a,
    skyHorizonColor: 0xc7311a,
    fogColor: 0x5c2620,
    fogDensity: 0.0031,
    gripMultiplier: 0.9,
    roadWidth: 19,
    curveAmplitude: 26,
    duneHeight: 3.6,
    canyonWalls: true,
    isSaltFlat: false,
    isAsphalt: false,
    ambientHazardRate: 0.3,
  },
];

export interface DifficultyConfig {
  label: string;
  floodBaseSpeed: number;
  floodMaxSpeed: number;
  floodRubberBandSpeed: number;
  botEventIntervalMin: number;
  botEventIntervalMax: number;
  maxTornadoes: number;
  maxLightnings: number;
  maxBoulders: number;
  damageMultiplier: number;
}

export const DIFFICULTY_PRESETS: Record<DifficultyProfile, DifficultyConfig> = {
  small_live: {
    label: 'Live Pequeño (<50)',
    floodBaseSpeed: 34.5,
    floodMaxSpeed: 43.0,
    floodRubberBandSpeed: 54.0,
    botEventIntervalMin: 3.4,
    botEventIntervalMax: 5.5,
    maxTornadoes: 2,
    maxLightnings: 2,
    maxBoulders: 8,
    damageMultiplier: 0.85,
  },
  medium_live: {
    label: 'Live Medio (50-300)',
    floodBaseSpeed: 37.0,
    floodMaxSpeed: 46.5,
    floodRubberBandSpeed: 58.0,
    botEventIntervalMin: 2.1,
    botEventIntervalMax: 3.8,
    maxTornadoes: 2,
    maxLightnings: 3,
    maxBoulders: 10,
    damageMultiplier: 1.0,
  },
  massive_live: {
    label: 'Live Masivo (300+)',
    floodBaseSpeed: 39.5,
    floodMaxSpeed: 49.0,
    floodRubberBandSpeed: 62.0,
    botEventIntervalMin: 1.2,
    botEventIntervalMax: 2.4,
    maxTornadoes: 2,
    maxLightnings: 3,
    maxBoulders: 12,
    damageMultiplier: 1.15,
  },
};

export const ACTION_META: Record<
  DisasterType,
  { label: string; icon: string; isAlly: boolean; priority: number; color: string }
> = {
  lightning: { label: 'RAYO ELÉCTRICO', icon: '⚡', isAlly: false, priority: 3, color: '#ffe14d' },
  tornado: { label: 'TORNADO PERSEGUIDOR', icon: '🌪️', isAlly: false, priority: 4, color: '#c06bff' },
  boulder: { label: 'LLUVIA DE ROCAS', icon: '☄️', isAlly: false, priority: 2, color: '#ff8a4c' },
  oil_slick: { label: 'MANCHA DE ACEITE', icon: '🛢️', isAlly: false, priority: 2, color: '#9ca3af' },
  crosswind: { label: 'VIENTO HURACANADO', icon: '💨', isAlly: false, priority: 2, color: '#7dd3fc' },
  gust_surge: { label: 'PRESIÓN DE LIKES', icon: '❤️', isAlly: false, priority: 1, color: '#fb7185' },
  tsunami_surge: { label: 'OLA TSUNAMI', icon: '🌊', isAlly: false, priority: 5, color: '#38bdf8' },
  apocalypse_f5: { label: 'APOCALIPSIS F5', icon: '🔥', isAlly: false, priority: 6, color: '#ff3b3b' },
  ally_nitro: { label: 'TURBO ALIADO', icon: '🚀', isAlly: true, priority: 4, color: '#4ade80' },
  ally_repair: { label: 'REPARACIÓN CHASIS', icon: '🔧', isAlly: true, priority: 4, color: '#34d399' },
  ally_shield: { label: 'ESCUDO ANTI-RAYOS', icon: '🛡️', isAlly: true, priority: 4, color: '#60a5fa' },
  ally_supercharge: { label: 'SUPERCARGA ALIADA', icon: '💖', isAlly: true, priority: 5, color: '#f472b6' },
};

export function getBiomeForZ(z: number, trackLength: number): BiomeDef {
  const normalizedZ = Math.max(0, Math.min(1, z / trackLength)) * DEFAULT_TRACK_LENGTH;
  for (const biome of BIOMES) {
    if (normalizedZ >= biome.startZ && normalizedZ < biome.endZ) {
      return biome;
    }
  }
  return BIOMES[BIOMES.length - 1];
}
