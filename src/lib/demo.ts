import type { Collections, FarmSettings, MapFeature, FeatureCategory } from "./types";
import { uid } from "./utils";

const iso = (offsetDays: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

/** Build a rectangle-ish polygon around a centre point in metres. */
function rect(lat: number, lng: number, dxM: number, dyM: number, wM: number, hM: number, rot = 0): GeoJSON.Polygon {
  const mLat = 1 / 111_320;
  const mLng = 1 / (111_320 * Math.cos((lat * Math.PI) / 180));
  const cx = dxM, cy = dyM;
  const pts: [number, number][] = [
    [-wM / 2, -hM / 2], [wM / 2, -hM / 2], [wM / 2, hM / 2], [-wM / 2, hM / 2],
  ].map(([x, y]) => {
    const r = (rot * Math.PI) / 180;
    const rx = x * Math.cos(r) - y * Math.sin(r) + cx;
    const ry = x * Math.sin(r) + y * Math.cos(r) + cy;
    return [lng + rx * mLng, lat + ry * mLat];
  });
  return { type: "Polygon", coordinates: [[...pts, pts[0]]] };
}

function blob(lat: number, lng: number, dxM: number, dyM: number, rM: number, wobble = 0.25, n = 14): GeoJSON.Polygon {
  const mLat = 1 / 111_320;
  const mLng = 1 / (111_320 * Math.cos((lat * Math.PI) / 180));
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = rM * (1 + wobble * Math.sin(i * 2.3) * Math.cos(i * 1.7));
    pts.push([lng + (dxM + Math.cos(a) * r) * mLng, lat + (dyM + Math.sin(a) * r) * mLat]);
  }
  return { type: "Polygon", coordinates: [[...pts, pts[0]]] };
}

function line(lat: number, lng: number, pts: [number, number][]): GeoJSON.LineString {
  const mLat = 1 / 111_320;
  const mLng = 1 / (111_320 * Math.cos((lat * Math.PI) / 180));
  return { type: "LineString", coordinates: pts.map(([x, y]) => [lng + x * mLng, lat + y * mLat]) };
}

function point(lat: number, lng: number, x: number, y: number): GeoJSON.Point {
  const mLat = 1 / 111_320;
  const mLng = 1 / (111_320 * Math.cos((lat * Math.PI) / 180));
  return { type: "Point", coordinates: [lng + x * mLng, lat + y * mLat] };
}

export const DEMO_SETTINGS: FarmSettings = {
  name: "Field to Forest",
  owner: "",
  lat: -28.6955,
  lng: 153.3352,
  address: "Koonorigan NSW 2480, Australia",
  climate: "subtropical",
  areaHa: 12,
  onboarded: true,
  currency: "AUD",
};

export function buildDemo(lat = DEMO_SETTINGS.lat, lng = DEMO_SETTINGS.lng): Collections {
  const F = (name: string, category: FeatureCategory, geometry: GeoJSON.Geometry, notes = ""): MapFeature => ({
    id: uid(), name, category, geometry, notes, createdAt: new Date().toISOString(),
  });

  const house = F("Farmhouse", "zone-0", rect(lat, lng, 0, 0, 22, 14, 8), "Home base, kitchen and processing room.");
  const kitchen = F("Kitchen Garden", "zone-1", blob(lat, lng, 10, -35, 32, 0.15), "Daily-visit herbs, salad greens and annuals.");
  const beds = F("Market Garden Beds", "garden-bed", rect(lat, lng, 52, -28, 40, 22, 8), "12 x 20m no-dig beds on contour.");
  const forest = F("Food Forest", "food-forest", blob(lat, lng, -95, -40, 60, 0.3), "Seven-layer subtropical food forest established 2023.");
  const orchard = F("Citrus & Avocado Orchard", "orchard", rect(lat, lng, 40, -110, 110, 55, 12), "Mounded rows with pigeon pea support species.");
  const pond = F("Duck Pond", "pond", blob(lat, lng, -30, -150, 20, 0.2), "Lined pond fed by swale overflow.");
  const dam = F("Main Dam", "dam", blob(lat, lng, 110, -210, 38, 0.25), "≈ 3.2 ML capacity.");
  const swale1 = F("Swale 1 (upper)", "swale", line(lat, lng, [[-170, -70], [-110, -78], [-40, -82], [30, -78], [110, -70]]), "On-contour, 1.2m wide, vetiver lined.");
  const swale2 = F("Swale 2 (lower)", "swale", line(lat, lng, [[-160, -130], [-90, -138], [-20, -140], [60, -136], [140, -128]]), "Spills to duck pond.");
  const chooks = F("Chicken Tractor Run", "chicken", rect(lat, lng, 70, 25, 40, 18, 8), "Mobile run rotated across beds weekly.");
  const compost = F("Compost Bays", "compost", rect(lat, lng, 25, 18, 10, 4, 8));
  const nursery = F("Shadehouse Nursery", "nursery", rect(lat, lng, -32, 15, 12, 8, 8));
  const mush = F("Mushroom Grow Room", "building", rect(lat, lng, -15, 32, 10, 8, 8), "Climate-controlled fruiting room for lion's mane & oyster.");
  const shed = F("Machinery Shed", "building", rect(lat, lng, 35, 45, 16, 10, 8));
  const tank1 = F("House Tank", "tank", point(lat, lng, 14, 10));
  const paddock = F("Goat Paddock", "paddock", rect(lat, lng, -150, 70, 120, 90, 4), "Rotational grazing, 4 cells.");
  const zone3 = F("Zone 3 — Broadacre", "zone-3", rect(lat, lng, 160, 50, 140, 120, 6));
  const zone4 = F("Zone 4 — Managed Woodland", "zone-4", blob(lat, lng, -60, 210, 110, 0.25), "Timber, wattles, foraging.");
  const zone5 = F("Zone 5 — Rainforest Regen", "zone-5", blob(lat, lng, 120, 230, 100, 0.3), "Wild zone. Observe and learn.");
  const windbreak = F("Western Windbreak", "windbreak", line(lat, lng, [[-230, -180], [-235, -60], [-232, 60], [-225, 150]]), "Tagasaste, wattle and lilly pilly.");
  const sunSector = F("Winter sun", "sector-sun", point(lat, lng, 0, -60), "Low northern sun in winter — keep this aspect open.");
  const windSector = F("Westerly winds", "sector-wind", point(lat, lng, -200, 0), "Cold dry westerlies Jul–Sep.");
  const fireSector = F("Fire risk (NW)", "sector-fire", point(lat, lng, -170, 170), "Summer fire approach. Green firebreak planned.");

  const features = [house, kitchen, beds, forest, orchard, pond, dam, swale1, swale2, chooks, compost, nursery, mush, shed, tank1, paddock, zone3, zone4, zone5, windbreak, sunSector, windSector, fireSector];

  const g1 = uid(), g2 = uid();
  const guilds = [
    { id: g1, name: "Avocado Guild", centerPlantId: "avocado", members: [{ plantId: "pigeon-pea", qty: 3 }, { plantId: "comfrey", qty: 4 }, { plantId: "lemongrass", qty: 3 }, { plantId: "sweet-potato", qty: 6 }, { plantId: "turmeric", qty: 4 }, { plantId: "marigold", qty: 6 }], notes: "Pigeon peas chopped every 3 months around the drip line.", createdAt: iso(-200) },
    { id: g2, name: "Banana Circle", centerPlantId: "banana", members: [{ plantId: "taro", qty: 4 }, { plantId: "sweet-potato", qty: 6 }, { plantId: "comfrey", qty: 3 }, { plantId: "papaya", qty: 2 }, { plantId: "ginger", qty: 6 }], notes: "Built around the kitchen greywater outlet.", createdAt: iso(-160) },
  ];
  forest.guildId = g1;

  const plantings = [
    { id: uid(), plantId: "tomato", variety: "Cherokee Purple", featureId: beds.id, location: "Bed 3", date: iso(-40), qty: 24, status: "growing" as const, notes: "Staked with bamboo." },
    { id: uid(), plantId: "basil", variety: "Genovese", featureId: kitchen.id, location: "Herb spiral", date: iso(-30), qty: 30, status: "harvesting" as const, notes: "" },
    { id: uid(), plantId: "corn", variety: "Golden Bantam", featureId: beds.id, location: "Bed 7 — Three Sisters", date: iso(-20), qty: 60, status: "growing" as const, notes: "" },
    { id: uid(), plantId: "beans", variety: "Purple King", featureId: beds.id, location: "Bed 7 — Three Sisters", date: iso(-10), qty: 60, status: "sown" as const, notes: "" },
    { id: uid(), plantId: "pumpkin", variety: "Jap", featureId: beds.id, location: "Bed 7 — Three Sisters", date: iso(-10), qty: 8, status: "sown" as const, notes: "" },
    { id: uid(), plantId: "sweet-potato", variety: "Beauregard", featureId: forest.id, location: "Food forest edge", date: iso(-55), qty: 40, status: "growing" as const, notes: "" },
    { id: uid(), plantId: "avocado", variety: "Hass", featureId: orchard.id, location: "Row 2", date: iso(-700), qty: 12, status: "growing" as const, notes: "" },
    { id: uid(), plantId: "lemon", variety: "Eureka", featureId: orchard.id, location: "Row 1", date: iso(-900), qty: 8, status: "harvesting" as const, notes: "" },
    { id: uid(), plantId: "oyster", variety: "Pink & Blue Oyster", featureId: mush.id, location: "Grow room rack A", date: iso(-21), qty: 40, status: "harvesting" as const, notes: "40 straw bags" },
    { id: uid(), plantId: "lettuce", variety: "Cos mix", featureId: kitchen.id, location: "Shade bed", date: iso(14), qty: 50, status: "planned" as const, notes: "" },
    { id: uid(), plantId: "zucchini", variety: "Black Beauty", featureId: beds.id, location: "Bed 5", date: iso(-35), qty: 6, status: "harvesting" as const, notes: "" },
  ];

  const T = (title: string, category: Collections["tasks"][number]["category"], due: number, priority: "low" | "medium" | "high" = "medium", status: "todo" | "doing" | "done" = "todo", recurrence: Collections["tasks"][number]["recurrence"] = "none", featureId?: string, description = "") => ({
    id: uid(), title, category, due: iso(due), priority, status, recurrence, featureId, description, createdAt: iso(-5), completedAt: status === "done" ? iso(due) : undefined,
  });
  const tasks = [
    T("Move chicken tractor to Bed 4", "animals", 0, "high", "todo", "weekly", chooks.id),
    T("Collect eggs", "animals", 0, "medium", "todo", "daily", chooks.id),
    T("Chop & drop pigeon peas in orchard", "maintenance", 1, "medium", "todo", "none", orchard.id, "Cut to 1m, lay around avocado drip lines."),
    T("Turn hot compost — Bay 2", "soil", 0, "high", "doing", "none", compost.id, "Day 4 reading was 62°C."),
    T("Inoculate new oyster straw bags", "planting", 2, "high", "todo", "weekly", mush.id),
    T("Sow lettuce succession", "planting", 3, "medium", "todo", "fortnightly", kitchen.id),
    T("Check swale 1 for overflow damage after rain", "water", 1, "medium", "todo", "none", swale1.id),
    T("Fire break mowing — NW boundary", "maintenance", 6, "high", "todo", "none"),
    T("Rotate goats to cell 3", "animals", 4, "medium", "todo", "fortnightly", paddock.id),
    T("Order bare-root pecans for winter", "admin", 25, "low"),
    T("Build second worm farm", "build", 10, "low", "todo"),
    T("Harvest lemons for market", "harvest", -1, "medium", "done", "none", orchard.id),
    T("Spread mulch on kitchen garden", "maintenance", -2, "medium", "done", "none", kitchen.id),
    T("Fix leaking tank tap", "water", -3, "high", "done", "none", tank1.id),
  ];

  const harvestSeed: [string, string | undefined, number, Collections["harvests"][number]["unit"], number][] = [
    ["Oyster mushrooms", "oyster", 2.4, "kg", 30],
    ["Lemons", "lemon", 8, "kg", 6],
    ["Basil", "basil", 6, "bunch", 4],
    ["Zucchini", "zucchini", 3.5, "kg", 7],
    ["Eggs", undefined, 3, "dozen", 9],
    ["Sweet potato", "sweet-potato", 12, "kg", 5],
    ["Avocado", "avocado", 40, "count", 2.5],
    ["Lettuce", "lettuce", 10, "count", 3.5],
    ["Bananas", "banana", 1, "bunch", 25],
    ["Passionfruit", "passionfruit", 30, "count", 1],
  ];
  const harvests: Collections["harvests"] = [];
  for (let d = 0; d < 180; d += 1) {
    if (Math.sin(d * 1.31) > 0.15) continue;
    const [crop, plantId, base, unit, value] = harvestSeed[(d * 7) % harvestSeed.length];
    const qty = Math.round(base * (0.6 + ((Math.sin(d) + 1) / 2) * 0.9) * 10) / 10;
    harvests.push({ id: uid(), date: iso(-d), crop, plantId, qty, unit, value, notes: "" });
  }

  const flock = uid(), goats = uid(), hive = uid(), ducks = uid();
  const animals = [
    { id: flock, name: "The Girls", species: "chicken" as const, breed: "Australorp & Isa Brown", count: 18, born: iso(-500), featureId: chooks.id, notes: "Tractor rotated weekly through market beds." },
    { id: ducks, name: "Pond Patrol", species: "duck" as const, breed: "Khaki Campbell", count: 6, born: iso(-400), featureId: pond.id, notes: "Slug control in the kitchen garden." },
    { id: goats, name: "Goat Herd", species: "goat" as const, breed: "Boer x Nubian", count: 5, born: iso(-900), featureId: paddock.id, notes: "" },
    { id: hive, name: "Hive 1 & 2", species: "bees" as const, breed: "Italian", count: 2, born: iso(-700), featureId: forest.id, notes: "Flow hives near food forest." },
  ];
  const animalLogs: Collections["animalLogs"] = [];
  for (let d = 0; d < 45; d++) {
    animalLogs.push({ id: uid(), animalId: flock, date: iso(-d), type: "eggs", value: Math.round(11 + Math.sin(d / 3) * 3 + (d % 4)), notes: "" });
    if (d % 2 === 0) animalLogs.push({ id: uid(), animalId: ducks, date: iso(-d), type: "eggs", value: 3 + (d % 3), notes: "" });
  }
  animalLogs.push({ id: uid(), animalId: goats, date: iso(-12), type: "health", value: 0, notes: "Drenched & hooves trimmed." });
  animalLogs.push({ id: uid(), animalId: hive, date: iso(-20), type: "honey", value: 14, notes: "Spring flow — macadamia & lemon myrtle." });

  const water = [
    { id: uid(), name: "House Tank", kind: "tank" as const, capacityL: 45000, levelL: 31000, catchmentM2: 280, featureId: tank1.id, notes: "Poly, first-flush diverter fitted." },
    { id: uid(), name: "Shed Tank", kind: "tank" as const, capacityL: 22500, levelL: 18000, catchmentM2: 160, featureId: shed.id, notes: "" },
    { id: uid(), name: "Main Dam", kind: "dam" as const, capacityL: 3_200_000, levelL: 2_450_000, catchmentM2: 42000, featureId: dam.id, notes: "Gravity feeds orchard drip." },
    { id: uid(), name: "Duck Pond", kind: "pond" as const, capacityL: 60000, levelL: 52000, catchmentM2: 600, featureId: pond.id, notes: "" },
  ];

  const soilTests = [
    { id: uid(), date: iso(-400), location: "Market beds", featureId: beds.id, ph: 5.4, organicMatter: 3.1, nitrogen: 18, phosphorus: 22, potassium: 140, texture: "clay-loam" as const, notes: "Baseline before no-dig." },
    { id: uid(), date: iso(-30), location: "Market beds", featureId: beds.id, ph: 6.2, organicMatter: 5.8, nitrogen: 34, phosphorus: 41, potassium: 210, texture: "clay-loam" as const, notes: "Massive improvement after 3 seasons of compost + cover crops." },
    { id: uid(), date: iso(-60), location: "Orchard row 2", featureId: orchard.id, ph: 5.8, organicMatter: 4.2, nitrogen: 25, phosphorus: 30, potassium: 180, texture: "clay-loam" as const, notes: "" },
  ];

  const compostPiles = [
    { id: uid(), name: "Bay 2 — Berkeley hot", method: "hot" as const, started: iso(-6), status: "cooking" as const, readings: [
      { date: iso(-5), tempC: 38, turned: false }, { date: iso(-4), tempC: 55, turned: false }, { date: iso(-3), tempC: 64, turned: true }, { date: iso(-2), tempC: 58, turned: false }, { date: iso(-1), tempC: 66, turned: true }, { date: iso(0), tempC: 62, turned: false } ], notes: "Mushroom substrate + horse manure + leaves." },
    { id: uid(), name: "Worm Farm A", method: "worm" as const, started: iso(-120), status: "ready" as const, readings: [], notes: "Castings ready to harvest." },
    { id: uid(), name: "Spent mushroom block pile", method: "cold" as const, started: iso(-60), status: "curing" as const, readings: [], notes: "Great for mulching the food forest." },
  ];

  const seeds = [
    { id: uid(), plantId: "tomato", name: "Tomato", variety: "Cherokee Purple", qty: 120, unit: "seeds" as const, source: "Saved", year: new Date().getFullYear() - 1, viabilityYears: 5, saved: true, notes: "" },
    { id: uid(), plantId: "beans", name: "Climbing Beans", variety: "Purple King", qty: 300, unit: "seeds" as const, source: "Saved", year: new Date().getFullYear() - 1, viabilityYears: 3, saved: true, notes: "" },
    { id: uid(), plantId: "basil", name: "Basil", variety: "Thai", qty: 2, unit: "packets" as const, source: "Green Harvest", year: new Date().getFullYear() - 3, viabilityYears: 4, saved: false, notes: "" },
    { id: uid(), plantId: "pigeon-pea", name: "Pigeon Pea", variety: "Perennial", qty: 400, unit: "g" as const, source: "Saved", year: new Date().getFullYear(), viabilityYears: 3, saved: true, notes: "" },
    { id: uid(), plantId: "lettuce", name: "Lettuce", variety: "Cos mix", qty: 1, unit: "packets" as const, source: "Eden Seeds", year: new Date().getFullYear() - 4, viabilityYears: 3, saved: false, notes: "Probably past viability — germination test." },
    { id: uid(), plantId: "corn", name: "Sweet Corn", variety: "Golden Bantam", qty: 250, unit: "seeds" as const, source: "Saved", year: new Date().getFullYear() - 2, viabilityYears: 2, saved: true, notes: "" },
  ];

  const journal = [
    { id: uid(), date: iso(-1), title: "First flush from the new grow room", body: "The pink oysters exploded overnight — 2.4kg off rack A. Humidity sitting at 88%. Spent blocks going straight to the food forest as mulch.", tags: ["mushrooms", "harvest"], photos: [], mood: "🎉" as const },
    { id: uid(), date: iso(-4), title: "Storm test for the swales", body: "62mm in 3 hours. Swale 1 filled and spilled exactly where we planned into the duck pond. No erosion on the lower beds. Observation pays off.", tags: ["water", "swales"], photos: [], mood: "🌧️" as const },
    { id: uid(), date: iso(-9), title: "Soil test results", body: "pH up from 5.4 to 6.2 and organic matter almost doubled in the market beds. Three seasons of no-dig and cover crops. 🙌", tags: ["soil"], photos: [], mood: "🌱" as const },
  ];

  return {
    features, guilds, plantings, tasks, harvests, animals, animalLogs, water, soilTests,
    compost: compostPiles, seeds, journal, customPlants: [], customAnimalBreeds: [], chat: [],
  };
}
