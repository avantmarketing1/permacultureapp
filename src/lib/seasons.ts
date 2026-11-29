import * as SunCalc from "suncalc";
import type { Climate, Plant } from "./types";

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const isSouthern = (lat: number) => lat < 0;

/** Parse "9-11,2-3" into a Set of month numbers (1-12), wrapping across year-end. */
export function parseMonths(spec?: string): Set<number> {
  const out = new Set<number>();
  if (!spec) return out;
  for (const part of spec.split(",")) {
    const [a, b] = part.split("-").map((n) => parseInt(n.trim(), 10));
    if (!b) {
      out.add(a);
      continue;
    }
    let m = a;
    for (let i = 0; i < 12; i++) {
      out.add(m);
      if (m === b) break;
      m = (m % 12) + 1;
    }
  }
  return out;
}

/** Planting months for a plant in a climate, adjusted to the farm's hemisphere. */
export function sowMonths(plant: Plant, climate: Climate, lat: number): Set<number> {
  const spec = plant.sow[climate];
  const base = parseMonths(spec);
  if (isSouthern(lat)) return base;
  return new Set([...base].map((m) => ((m + 5) % 12) + 1));
}

export function canSowNow(plant: Plant, climate: Climate, lat: number, month = new Date().getMonth() + 1) {
  return sowMonths(plant, climate, lat).has(month);
}

export type Season = "Summer" | "Autumn" | "Winter" | "Spring";

export function seasonFor(date: Date, lat: number): Season {
  const m = date.getMonth() + 1;
  const south: Season[] = ["Summer", "Summer", "Autumn", "Autumn", "Autumn", "Winter", "Winter", "Winter", "Spring", "Spring", "Spring", "Summer"];
  const north: Season[] = ["Winter", "Winter", "Spring", "Spring", "Spring", "Summer", "Summer", "Summer", "Autumn", "Autumn", "Autumn", "Winter"];
  return (isSouthern(lat) ? south : north)[m - 1];
}

export const SEASON_META: Record<Season, { emoji: string; tint: string; tip: string }> = {
  Spring: { emoji: "🌸", tint: "from-emerald-400/30 to-lime-300/20", tip: "Peak sowing time. Get warm-season crops in once soil hits 16°C, and mulch before the heat arrives." },
  Summer: { emoji: "☀️", tint: "from-amber-400/30 to-orange-300/20", tip: "Water deeply and early. Keep soil covered, harvest daily and watch fire-season sectors." },
  Autumn: { emoji: "🍂", tint: "from-orange-500/30 to-rose-400/20", tip: "Sow green manures and brassicas, build compost with fallen leaves, and save seed." },
  Winter: { emoji: "❄️", tint: "from-sky-400/30 to-indigo-300/20", tip: "Plant bare-rooted fruit trees, prune deciduous orchards, and plan next season's design." },
};

// ─── Moon ─────────────────────────────────────────────────
export function moonInfo(date = new Date()) {
  const { phase, fraction } = SunCalc.getMoonIllumination(date);
  const names = [
    { max: 0.03, name: "New Moon", emoji: "🌑" },
    { max: 0.22, name: "Waxing Crescent", emoji: "🌒" },
    { max: 0.28, name: "First Quarter", emoji: "🌓" },
    { max: 0.47, name: "Waxing Gibbous", emoji: "🌔" },
    { max: 0.53, name: "Full Moon", emoji: "🌕" },
    { max: 0.72, name: "Waning Gibbous", emoji: "🌖" },
    { max: 0.78, name: "Last Quarter", emoji: "🌗" },
    { max: 0.97, name: "Waning Crescent", emoji: "🌘" },
    { max: 1.01, name: "New Moon", emoji: "🌑" },
  ];
  const n = names.find((x) => phase <= x.max)!;
  // Traditional biodynamic-style guidance
  let advice: string;
  if (phase < 0.25) advice = "Waxing — sow leafy greens and above-ground annuals.";
  else if (phase < 0.5) advice = "Waxing towards full — sow fruiting crops like tomatoes and beans.";
  else if (phase < 0.75) advice = "Waning — plant root crops, bulbs and perennials.";
  else advice = "Dark moon — rest, weed, prune and build soil.";
  return { phase, illumination: fraction, ...n, advice };
}

// ─── Sun ──────────────────────────────────────────────────
export function sunInfo(lat: number, lng: number, date = new Date()) {
  const t = SunCalc.getTimes(date, lat, lng);
  const sunrise = t.sunrise ?? date;
  const sunset = t.sunset ?? date;
  const solarNoon = t.solarNoon ?? date;
  const dayLength = (sunset.getTime() - sunrise.getTime()) / 3_600_000;
  return { sunrise, sunset, solarNoon, dayLength };
}

/**
 * Sunrise/sunset compass azimuths (degrees clockwise from True North: 0=N, 90=E, 180=S, 270=W)
 * and solar-noon altitudes (degrees) at the June & December solstices.
 * Note: suncalc@2.x returns azimuth in degrees clockwise from True North and altitude in degrees.
 */
export function solsticeAzimuths(lat: number, lng: number) {
  const year = new Date().getFullYear();
  // Anchor each solstice at approximate local solar noon (UTC) so date boundaries never shift
  const solarNoonUtcHour = Math.round(12 - lng / 15);
  const june = new Date(Date.UTC(year, 5, 21, solarNoonUtcHour, 0, 0));
  const december = new Date(Date.UTC(year, 11, 21, solarNoonUtcHour, 0, 0));

  const az = (d: Date, which: "sunrise" | "sunset") => {
    const t = SunCalc.getTimes(d, lat, lng)[which] ?? d;
    const pos = SunCalc.getPosition(t, lat, lng);
    return ((pos.azimuth % 360) + 360) % 360;
  };
  const noonInfo = (d: Date) => {
    const t = SunCalc.getTimes(d, lat, lng).solarNoon ?? d;
    const pos = SunCalc.getPosition(t, lat, lng);
    return {
      altitude: Math.round(pos.altitude * 10) / 10,
      azimuth: ((pos.azimuth % 360) + 360) % 360,
    };
  };

  const summer = isSouthern(lat) ? december : june;
  const winter = isSouthern(lat) ? june : december;
  const sumNoon = noonInfo(summer);
  const winNoon = noonInfo(winter);
  return {
    summer: {
      rise: az(summer, "sunrise"),
      set: az(summer, "sunset"),
      noonAltitude: sumNoon.altitude,
      noonAzimuth: sumNoon.azimuth,
    },
    winter: {
      rise: az(winter, "sunrise"),
      set: az(winter, "sunset"),
      noonAltitude: winNoon.altitude,
      noonAzimuth: winNoon.azimuth,
    },
  };
}

export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return "Good night";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}
