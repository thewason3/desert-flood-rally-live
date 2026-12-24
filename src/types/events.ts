export type DisasterType =
  | 'lightning'
  | 'tornado'
  | 'boulder'
  | 'oil_slick'
  | 'crosswind'
  | 'tsunami_surge'
  | 'apocalypse_f5'
  | 'gust_surge'
  | 'ally_nitro'
  | 'ally_repair'
  | 'ally_shield'
  | 'ally_supercharge';

export type LiveEventSource =
  | 'like'
  | 'comment'
  | 'gift'
  | 'follow'
  | 'share'
  | 'simulator'
  | 'bot';

export interface LiveEvent {
  id: string;
  timestamp: number;
  source: LiveEventSource;
  username: string;
  avatarUrl?: string;
  giftName?: string;
  coinValue?: number;
  repeatCount?: number;
  comment?: string;
  action: DisasterType;
  label: string;
  isAlly: boolean;
}

export interface ChaosAction {
  id: string;
  type: DisasterType;
  username: string;
  label: string;
  intensity: number; // 1 = normal, 2+ = combo upgraded
  isAlly: boolean;
  priority: number;
  coinValue: number;
  timestamp: number;
}

export type DifficultyProfile = 'small_live' | 'medium_live' | 'massive_live';

export type ConnectionMode = 'offline' | 'tikfinity_direct' | 'bridge_ws';

export interface BiomeDef {
  id: string;
  name: string;
  startZ: number;
  endZ: number;
  sandColor: number;
  roadColor: number;
  skyTopColor: number;
  skyMidColor: number;
  skyHorizonColor: number;
  fogColor: number;
  fogDensity: number;
  gripMultiplier: number;
  roadWidth: number;
  curveAmplitude: number;
  duneHeight: number;
  canyonWalls: boolean;
  isSaltFlat: boolean;
  isAsphalt: boolean;
  ambientHazardRate: number;
}

export interface SaboteurEntry {
  username: string;
  points: number;
  events: number;
  lastAction: string;
}

export interface GameStats {
  pushbacks: number;
  bestDistance: number;
  wins: number;
}

export interface BridgeStatus {
  mode: ConnectionMode;
  connected: boolean;
  detail: string;
  activeAdapter?: 'none' | 'tikfinity' | 'tiktok_direct';
  username?: string;
}
