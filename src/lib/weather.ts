"use client";

import { useEffect, useState } from "react";

export interface Weather {
  current: {
    temp: number;
    feels: number;
    humidity: number;
    wind: number;
    windDir: number;
    code: number;
    isDay: boolean;
    precip: number;
  };
  daily: {
    date: string;
    max: number;
    min: number;
    rain: number;
    rainChance: number;
    code: number;
    uv: number;
    et0: number;
    wind: number;
  }[];
  hourly: { time: string; temp: number; rainChance: number }[];
  soilTemp?: number;
  soilMoisture?: number;
}

export const WMO: Record<number, { label: string; emoji: string }> = {
  0: { label: "Clear", emoji: "☀️" },
  1: { label: "Mostly clear", emoji: "🌤️" },
  2: { label: "Partly cloudy", emoji: "⛅" },
  3: { label: "Overcast", emoji: "☁️" },
  45: { label: "Fog", emoji: "🌫️" },
  48: { label: "Rime fog", emoji: "🌫️" },
  51: { label: "Light drizzle", emoji: "🌦️" },
  53: { label: "Drizzle", emoji: "🌦️" },
  55: { label: "Heavy drizzle", emoji: "🌧️" },
  61: { label: "Light rain", emoji: "🌦️" },
  63: { label: "Rain", emoji: "🌧️" },
  65: { label: "Heavy rain", emoji: "🌧️" },
  66: { label: "Freezing rain", emoji: "🌨️" },
  67: { label: "Freezing rain", emoji: "🌨️" },
  71: { label: "Light snow", emoji: "🌨️" },
  73: { label: "Snow", emoji: "❄️" },
  75: { label: "Heavy snow", emoji: "❄️" },
  80: { label: "Showers", emoji: "🌦️" },
  81: { label: "Showers", emoji: "🌧️" },
  82: { label: "Violent showers", emoji: "⛈️" },
  95: { label: "Thunderstorm", emoji: "⛈️" },
  96: { label: "Storm & hail", emoji: "⛈️" },
  99: { label: "Storm & hail", emoji: "⛈️" },
};
export const wmo = (c: number) => WMO[c] ?? { label: "—", emoji: "🌡️" };

const cache = new Map<string, { at: number; data: Weather }>();

export async function fetchWeather(lat: number, lng: number): Promise<Weather> {
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 15 * 60_000) return hit.data;

  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lng),
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code,is_day,precipitation",
    daily: "temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,weather_code,uv_index_max,et0_fao_evapotranspiration,wind_speed_10m_max",
    hourly: "temperature_2m,precipitation_probability,soil_temperature_6cm,soil_moisture_3_to_9cm",
    timezone: "auto",
    forecast_days: "7",
  }).toString();
  const res = await fetch(url);
  if (!res.ok) throw new Error("Weather unavailable");
  const j = await res.json();
  const nowIdx = Math.max(0, (j.hourly.time as string[]).findIndex((t) => new Date(t) >= new Date()));
  const data: Weather = {
    current: {
      temp: j.current.temperature_2m,
      feels: j.current.apparent_temperature,
      humidity: j.current.relative_humidity_2m,
      wind: j.current.wind_speed_10m,
      windDir: j.current.wind_direction_10m,
      code: j.current.weather_code,
      isDay: !!j.current.is_day,
      precip: j.current.precipitation,
    },
    daily: (j.daily.time as string[]).map((date, i) => ({
      date,
      max: j.daily.temperature_2m_max[i],
      min: j.daily.temperature_2m_min[i],
      rain: j.daily.precipitation_sum[i],
      rainChance: j.daily.precipitation_probability_max[i] ?? 0,
      code: j.daily.weather_code[i],
      uv: j.daily.uv_index_max[i],
      et0: j.daily.et0_fao_evapotranspiration[i],
      wind: j.daily.wind_speed_10m_max[i],
    })),
    hourly: (j.hourly.time as string[]).slice(nowIdx, nowIdx + 24).map((time, i) => ({
      time,
      temp: j.hourly.temperature_2m[nowIdx + i],
      rainChance: j.hourly.precipitation_probability[nowIdx + i] ?? 0,
    })),
    soilTemp: j.hourly.soil_temperature_6cm?.[nowIdx],
    soilMoisture: j.hourly.soil_moisture_3_to_9cm?.[nowIdx],
  };
  cache.set(key, { at: Date.now(), data });
  return data;
}

export function useWeather(lat: number, lng: number) {
  const [data, setData] = useState<Weather | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchWeather(lat, lng)
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e) => alive && setError(String(e.message ?? e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [lat, lng]);
  return { data, error, loading };
}

/** Farm alerts derived from the forecast. */
export function weatherAlerts(w: Weather) {
  const alerts: { tone: "water" | "terra" | "sun" | "forest"; emoji: string; title: string; body: string }[] = [];
  const frost = w.daily.find((d) => d.min <= 2);
  if (frost) alerts.push({ tone: "water", emoji: "🥶", title: "Frost risk", body: `Low of ${Math.round(frost.min)}° on ${new Date(frost.date).toLocaleDateString(undefined, { weekday: "long" })}. Cover tender seedlings.` });
  const heat = w.daily.find((d) => d.max >= 35);
  if (heat) alerts.push({ tone: "terra", emoji: "🔥", title: "Heatwave", body: `${Math.round(heat.max)}° forecast. Water deeply at dawn, use shade cloth and check animal water.` });
  const bigRain = w.daily.find((d) => d.rain >= 25);
  if (bigRain) alerts.push({ tone: "water", emoji: "🌊", title: "Heavy rain incoming", body: `${Math.round(bigRain.rain)}mm expected. Clear swale spillways & tank inlets.` });
  const weekRain = w.daily.reduce((a, d) => a + d.rain, 0);
  const weekEt = w.daily.reduce((a, d) => a + d.et0, 0);
  if (weekEt - weekRain > 20) alerts.push({ tone: "sun", emoji: "💧", title: "Water deficit", body: `Evaporation will outpace rain by ~${Math.round(weekEt - weekRain)}mm this week. Plan irrigation.` });
  const windy = w.daily.find((d) => d.wind >= 45);
  if (windy) alerts.push({ tone: "terra", emoji: "🌬️", title: "Strong winds", body: `Gusts to ${Math.round(windy.wind)} km/h. Stake young trees and secure shade structures.` });
  if (!alerts.length) alerts.push({ tone: "forest", emoji: "🌿", title: "Great growing week", body: "No weather risks flagged. A perfect window for planting and earthworks." });
  return alerts;
}

// ─── Geocoding & climate ─────────────────────────────────
export interface GeoResult {
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
  elevation?: number;
  displayName?: string;
}

export async function geocode(q: string): Promise<GeoResult[]> {
  const query = q.trim();
  if (!query) return [];

  const results: GeoResult[] = [];
  const seen = new Set<string>();
  const pushUnique = (r: GeoResult) => {
    if (!Number.isFinite(r.latitude) || !Number.isFinite(r.longitude)) return;
    const key = `${r.latitude.toFixed(3)},${r.longitude.toFixed(3)}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push(r);
  };

  // 1. OpenStreetMap Nominatim (handles full & partial street addresses, rural roads, postcodes, states)
  const nominatimPromise = fetch(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&q=${encodeURIComponent(query)}`,
    { headers: { Accept: "application/json" } },
  )
    .then(async (res) => {
      if (!res.ok) return [];
      const data = (await res.json()) as Array<{
        lat: string;
        lon: string;
        name?: string;
        display_name?: string;
        address?: Record<string, string>;
      }>;
      return data.map((item) => {
        const a = item.address ?? {};
        const street = [a.house_number, a.road].filter(Boolean).join(" ");
        const locality = a.suburb || a.town || a.village || a.hamlet || a.city || a.municipality || item.name || "";
        const state = a.state || a.county || "";
        const postcode = a.postcode || "";
        const country = a.country || "";
        const primary = [street, locality].filter(Boolean).join(", ") || item.display_name?.split(",")[0] || query;
        const admin1 = [state, postcode].filter(Boolean).join(" ");
        return {
          name: primary,
          admin1: admin1 || undefined,
          country: country || undefined,
          latitude: parseFloat(item.lat),
          longitude: parseFloat(item.lon),
          displayName: [primary, admin1, country].filter(Boolean).join(", "),
        } satisfies GeoResult;
      });
    })
    .catch(() => [] as GeoResult[]);

  // 2. Photon by Komoot (fast fuzzy autocomplete for partial addresses & roads)
  const photonPromise = fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=6&lang=en`)
    .then(async (res) => {
      if (!res.ok) return [];
      const data = (await res.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            name?: string;
            housenumber?: string;
            street?: string;
            city?: string;
            locality?: string;
            district?: string;
            state?: string;
            postcode?: string;
            country?: string;
          };
        }>;
      };
      return (data.features ?? []).map((f) => {
        const p = f.properties ?? {};
        const [lng, lat] = f.geometry?.coordinates ?? [NaN, NaN];
        const street = [p.housenumber, p.street].filter(Boolean).join(" ");
        const locality = p.locality || p.city || p.district || p.name || "";
        const primary = [street, locality].filter(Boolean).join(", ") || p.name || query;
        const admin1 = [p.state, p.postcode].filter(Boolean).join(" ");
        return {
          name: primary,
          admin1: admin1 || undefined,
          country: p.country || undefined,
          latitude: lat,
          longitude: lng,
          displayName: [primary, admin1, p.country].filter(Boolean).join(", "),
        } satisfies GeoResult;
      });
    })
    .catch(() => [] as GeoResult[]);

  // 3. Open-Meteo Geocoding fallback (strip commas/street numbers if needed for town lookup)
  const cleanForMeteo = query.replace(/^\d+\s+/, "").split(",")[0].trim() || query;
  const meteoPromise = fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanForMeteo)}&count=5&language=en&format=json`,
  )
    .then(async (res) => {
      if (!res.ok) return [];
      const j = await res.json();
      return ((j.results ?? []) as GeoResult[]).map((r) => ({
        ...r,
        displayName: [r.name, r.admin1, r.country].filter(Boolean).join(", "),
      }));
    })
    .catch(() => [] as GeoResult[]);

  const [nom, pho, met] = await Promise.all([nominatimPromise, photonPromise, meteoPromise]);
  for (const r of [...nom, ...pho, ...met]) pushUnique(r);
  return results.slice(0, 8);
}

/** Average monthly rainfall (mm) over the last 10 years from the Open-Meteo archive. */
export async function fetchMonthlyRainfall(lat: number, lng: number): Promise<number[]> {
  const key = `rain:${lat.toFixed(2)},${lng.toFixed(2)}`;
  const cached = typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
  if (cached) return JSON.parse(cached);
  const end = new Date();
  end.setMonth(end.getMonth() - 1);
  const start = new Date(end);
  start.setFullYear(start.getFullYear() - 10);
  const f = (d: Date) => d.toISOString().slice(0, 10);
  const res = await fetch(
    `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lng}&start_date=${f(start)}&end_date=${f(end)}&daily=precipitation_sum&timezone=auto`,
  );
  if (!res.ok) throw new Error("Climate data unavailable");
  const j = await res.json();
  const sums = Array(12).fill(0);
  const years = new Set<string>();
  (j.daily.time as string[]).forEach((t, i) => {
    const m = parseInt(t.slice(5, 7), 10) - 1;
    sums[m] += j.daily.precipitation_sum[i] ?? 0;
    years.add(t.slice(0, 4));
  });
  const out = sums.map((s) => Math.round(s / Math.max(1, years.size - 1)));
  localStorage.setItem(key, JSON.stringify(out));
  return out;
}

export async function fetchElevation(lat: number, lng: number): Promise<number | undefined> {
  try {
    const res = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lng}`);
    const j = await res.json();
    return j.elevation?.[0];
  } catch {
    return undefined;
  }
}

/** Rough Köppen-ish climate guess from latitude & rainfall to pre-fill onboarding. */
export function guessClimate(lat: number, annualRain?: number): import("./types").Climate {
  const a = Math.abs(lat);
  if (annualRain !== undefined && annualRain < 400) return "arid";
  if (a < 20) return "tropical";
  if (a < 30) return "subtropical";
  if (a < 38) return annualRain !== undefined && annualRain < 700 ? "mediterranean" : "temperate";
  if (a < 45) return "temperate";
  return "cool";
}
