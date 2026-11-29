// ───────────────────────────────────────────────────────────
// Canopy — core domain model
// ───────────────────────────────────────────────────────────

export type ID = string;

export type Climate =
  | "tropical"
  | "subtropical"
  | "arid"
  | "mediterranean"
  | "temperate"
  | "cool";

export const CLIMATES: { id: Climate; label: string; blurb: string }[] = [
  { id: "tropical", label: "Tropical", blurb: "Hot & humid, wet/dry seasons, no frost" },
  { id: "subtropical", label: "Subtropical", blurb: "Warm, humid summers, mild winters, rare frost" },
  { id: "arid", label: "Arid / Semi-arid", blurb: "Low rainfall, hot days, cold nights" },
  { id: "mediterranean", label: "Mediterranean", blurb: "Hot dry summers, cool wet winters" },
  { id: "temperate", label: "Temperate", blurb: "Four distinct seasons, light frosts" },
  { id: "cool", label: "Cool / Highland", blurb: "Cold winters, regular frosts, short summers" },
];

export type Layer =
  | "canopy"
  | "sub-canopy"
  | "shrub"
  | "herbaceous"
  | "groundcover"
  | "root"
  | "vine"
  | "fungi";

export const LAYERS: { id: Layer; label: string; color: string; height: number }[] = [
  { id: "canopy", label: "Canopy", color: "#1f4d2b", height: 100 },
  { id: "sub-canopy", label: "Sub-canopy", color: "#2f6b3a", height: 72 },
  { id: "shrub", label: "Shrub", color: "#4f8a3c", height: 50 },
  { id: "herbaceous", label: "Herbaceous", color: "#79a944", height: 32 },
  { id: "groundcover", label: "Groundcover", color: "#a7c45a", height: 14 },
  { id: "vine", label: "Vine / Climber", color: "#5e8f6b", height: 80 },
  { id: "root", label: "Root / Rhizosphere", color: "#8a5a3b", height: -20 },
  { id: "fungi", label: "Fungi / Mycelium", color: "#b08968", height: -10 },
];

export type PlantFunction =
  | "food"
  | "nitrogen-fixer"
  | "dynamic-accumulator"
  | "pollinator"
  | "pest-repellent"
  | "beneficial-insects"
  | "mulch"
  | "windbreak"
  | "fodder"
  | "medicinal"
  | "groundcover"
  | "timber"
  | "erosion-control"
  | "habitat";

export const FUNCTIONS: { id: PlantFunction; label: string; emoji: string }[] = [
  { id: "food", label: "Food", emoji: "🍎" },
  { id: "nitrogen-fixer", label: "Nitrogen fixer", emoji: "🧪" },
  { id: "dynamic-accumulator", label: "Dynamic accumulator", emoji: "⛏️" },
  { id: "pollinator", label: "Pollinator attractor", emoji: "🐝" },
  { id: "pest-repellent", label: "Pest repellent", emoji: "🛡️" },
  { id: "beneficial-insects", label: "Beneficial insects", emoji: "🐞" },
  { id: "mulch", label: "Chop & drop mulch", emoji: "🍂" },
  { id: "windbreak", label: "Windbreak", emoji: "🌬️" },
  { id: "fodder", label: "Animal fodder", emoji: "🐐" },
  { id: "medicinal", label: "Medicinal", emoji: "🌿" },
  { id: "groundcover", label: "Living groundcover", emoji: "🍀" },
  { id: "timber", label: "Timber / Fuel", emoji: "🪵" },
  { id: "erosion-control", label: "Erosion control", emoji: "⛰️" },
  { id: "habitat", label: "Wildlife habitat", emoji: "🦜" },
];

export type Sun = "full" | "part" | "shade";
export type Water = "low" | "medium" | "high";
export type Lifecycle = "annual" | "biennial" | "perennial";

export interface Plant {
  id: ID;
  name: string;
  latin: string;
  emoji: string;
  layer: Layer;
  lifecycle: Lifecycle;
  functions: PlantFunction[];
  sun: Sun;
  water: Water;
  climates: Climate[];
  /** spacing in metres */
  spacing: number;
  /** mature height in metres */
  height: number;
  /** days (annuals) or years (perennials) until first harvest */
  yieldIn: string;
  companions: string[]; // plant ids
  antagonists: string[]; // plant ids
  /** Planting window per climate, SOUTHERN-hemisphere month ranges e.g. "9-11,2-3" */
  sow: Partial<Record<Climate, string>>;
  notes: string;
  custom?: boolean;
}

// ─── Farm settings ────────────────────────────────────────
export interface FarmSettings {
  name: string;
  owner: string;
  lat: number;
  lng: number;
  address: string;
  lotDp?: string;
  /** Non-interactive NSW cadastre / property boundary rings in GeoJSON [lng, lat][] order */
  boundaryRings?: number[][][];
  /** Toggleable NSW Hydrography mapped creeks in GeoJSON [lng, lat][] order */
  mappedCreeks?: Array<{ name: string; perenniality: string; coordinates: number[][] }>;
  climate: Climate;
  areaHa: number;
  onboarded: boolean;
  currency: string;
  elevation?: number;
}

// ─── Map ──────────────────────────────────────────────────
export type FeatureCategory =
  | "property-boundary"
  | "zone-0"
  | "zone-1"
  | "zone-2"
  | "zone-3"
  | "zone-4"
  | "zone-5"
  | "food-forest"
  | "garden-bed"
  | "orchard"
  | "paddock"
  | "pond"
  | "swale"
  | "dam"
  | "tank"
  | "building"
  | "chicken"
  | "compost"
  | "nursery"
  | "windbreak"
  | "path"
  | "fence"
  | "tree"
  | "sector-sun"
  | "sector-wind"
  | "sector-fire"
  | "sector-water"
  | "note";

export interface MapFeature {
  id: ID;
  name: string;
  category: FeatureCategory;
  geometry: GeoJSON.Geometry;
  notes: string;
  createdAt: string;
  guildId?: ID;
  plantId?: ID;
  /** Bearing in degrees (0=N, 90=E, 180=S, 270=W) for directional sector wedges */
  azimuth?: number;
  /** Angular spread in degrees (default 55) for directional sector wedges */
  spread?: number;
  /** Optional override mature canopy radius in metres */
  canopyRadiusM?: number;
}

// ─── Plantings & guilds ───────────────────────────────────
export interface GuildMember {
  plantId: ID;
  qty: number;
}
export interface Guild {
  id: ID;
  name: string;
  centerPlantId: ID;
  members: GuildMember[];
  notes: string;
  createdAt: string;
}

export type PlantingStatus = "planned" | "sown" | "growing" | "harvesting" | "done" | "failed";
export interface Planting {
  id: ID;
  plantId: ID;
  variety: string;
  featureId?: ID;
  location: string;
  date: string;
  qty: number;
  status: PlantingStatus;
  notes: string;
}

// ─── Tasks ────────────────────────────────────────────────
export type TaskStatus = "todo" | "doing" | "done";
export type Priority = "low" | "medium" | "high";
export type Recurrence = "none" | "daily" | "weekly" | "fortnightly" | "monthly" | "yearly";
export type TaskCategory =
  | "planting"
  | "harvest"
  | "maintenance"
  | "animals"
  | "water"
  | "soil"
  | "build"
  | "admin";

export interface Task {
  id: ID;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  category: TaskCategory;
  due?: string;
  recurrence: Recurrence;
  featureId?: ID;
  createdAt: string;
  completedAt?: string;
}

// ─── Harvest ──────────────────────────────────────────────
export type HarvestUnit = "kg" | "g" | "count" | "bunch" | "L" | "dozen";
export interface Harvest {
  id: ID;
  date: string;
  plantId?: ID;
  crop: string;
  qty: number;
  unit: HarvestUnit;
  /** market value per unit, in farm currency */
  value: number;
  featureId?: ID;
  notes: string;
}

// ─── Animals ──────────────────────────────────────────────
export type Species =
  | "chicken"
  | "duck"
  | "goose"
  | "goat"
  | "sheep"
  | "cattle"
  | "pig"
  | "bees"
  | "rabbit"
  | "quail"
  | "other";

export interface Animal {
  id: ID;
  name: string;
  species: Species;
  breed: string;
  count: number;
  born?: string;
  featureId?: ID;
  notes: string;
}

export type AnimalLogType = "eggs" | "milk" | "honey" | "health" | "feed" | "weight" | "birth" | "loss" | "move";
export interface AnimalLog {
  id: ID;
  animalId: ID;
  date: string;
  type: AnimalLogType;
  value: number;
  notes: string;
}

// ─── Water ────────────────────────────────────────────────
export interface WaterStore {
  id: ID;
  name: string;
  kind: "tank" | "dam" | "pond" | "bore";
  capacityL: number;
  levelL: number;
  catchmentM2: number;
  featureId?: ID;
  notes: string;
}

// ─── Soil & compost ───────────────────────────────────────
export interface SoilTest {
  id: ID;
  date: string;
  location: string;
  featureId?: ID;
  ph: number;
  organicMatter: number; // %
  nitrogen: number; // ppm
  phosphorus: number; // ppm
  potassium: number; // ppm
  texture: "sand" | "loam" | "clay" | "silt" | "sandy-loam" | "clay-loam";
  notes: string;
}

export interface CompostPile {
  id: ID;
  name: string;
  method: "hot" | "cold" | "worm" | "bokashi" | "jadam" | "hugel" | "mushroom-blocks";
  started: string;
  status: "building" | "cooking" | "curing" | "ready" | "used";
  featureId?: ID;
  readings: { date: string; tempC: number; turned: boolean }[];
  notes: string;
}

// ─── Seeds ────────────────────────────────────────────────
export interface Seed {
  id: ID;
  plantId?: ID;
  name: string;
  variety: string;
  qty: number;
  unit: "seeds" | "g" | "packets";
  source: string;
  year: number;
  viabilityYears: number;
  saved: boolean;
  notes: string;
}

// ─── Journal ──────────────────────────────────────────────
export interface JournalEntry {
  id: ID;
  date: string;
  title: string;
  body: string;
  tags: string[];
  photos: string[]; // compressed data URLs
  weather?: string;
  mood?: "🌱" | "🌞" | "🌧️" | "😓" | "🎉";
}

// ─── Assistant ────────────────────────────────────────────
export interface ChatMessage {
  id: ID;
  role: "user" | "model";
  text: string;
  image?: string;
  createdAt: string;
}

import type { AnimalBreed } from "./animal-catalog";

export interface Collections {
  features: MapFeature[];
  guilds: Guild[];
  plantings: Planting[];
  tasks: Task[];
  harvests: Harvest[];
  animals: Animal[];
  animalLogs: AnimalLog[];
  water: WaterStore[];
  soilTests: SoilTest[];
  compost: CompostPile[];
  seeds: Seed[];
  journal: JournalEntry[];
  customPlants: Plant[];
  customAnimalBreeds: AnimalBreed[];
  chat: ChatMessage[];
}

export interface FarmScenario {
  id: ID;
  name: string;
  updatedAt: string;
  settings: FarmSettings;
  data: Collections;
}

export type CollectionKey = keyof Collections;
export type ItemOf<K extends CollectionKey> = Collections[K][number];
