"use client";

import { GoogleGenAI } from "@google/genai";

export interface AdvisorInput {
  question: string;
  image?: string;
  apiKey?: string;
  context: Record<string, unknown>;
}

export async function runAdvisor({ question, image, apiKey, context }: AdvisorInput): Promise<{ mode: "gemini" | "local"; text: string }> {
  const key = apiKey?.trim();
  if (!key) {
    return { mode: "local", text: localAdvisor(question, context) };
  }

  try {
    const ai = new GoogleGenAI({ apiKey: key });
    const sys = `You are Canopy, a warm, practical permaculture consultant and regenerative agronomist (well-versed in Bill Mollison, David Holmgren, Geoff Lawton, Elaine Ingham, Korean Natural Farming / JADAM, syntropic agroforestry and gourmet/medicinal mushroom cultivation).
Ground every answer in the farmer's actual site context:
${JSON.stringify(context, null, 2)}
Give concrete species, spacings, timings and step-by-step actions. Use concise markdown with bullet points.`;

    const parts: ({ text: string } | { inlineData: { mimeType: string; data: string } })[] = [
      { text: `${sys}\n\nFarmer question: ${question}` },
    ];
    if (image && image.startsWith("data:")) {
      const [meta, b64] = image.split(",");
      const mimeType = meta.match(/data:(.*);base64/)?.[1] ?? "image/jpeg";
      parts.push({ inlineData: { mimeType, data: b64 } });
    }

    const res = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{ role: "user", parts }],
    });
    return { mode: "gemini", text: res.text ?? "No response." };
  } catch (e) {
    return {
      mode: "local",
      text: `⚠️ **Gemini API error:** ${(e as Error).message}\n\n---\n\n${localAdvisor(question, context)}`,
    };
  }
}

export function localAdvisor(q: string, ctx: Record<string, unknown>): string {
  const s = q.toLowerCase();
  const farm = (ctx?.farm as Record<string, unknown>) ?? {};
  const climate = String(farm.climate ?? "subtropical");
  const sowNow = (ctx?.sowNow as string[]) ?? [];

  if (s.includes("sow") || s.includes("plant now") || s.includes("this month")) {
    return `### 🌱 What to plant right now (${climate})\nBased on your farm's latitude and **${climate}** climate, your prime sowing window this month includes:\n\n${sowNow.map((p) => `- **${p}**`).join("\n")}\n\n**Tip:** In ${climate} systems, pair every heavy feeder with a fast legume (like pigeon pea or climbing beans) and mulch 10 cm deep immediately after watering in.`;
  }
  if (s.includes("guild") || s.includes("companion")) {
    return `### 🌳 Designing a high-performance tree guild\nFor a **${climate}** food forest guild, aim to fill every layer around your focal tree:\n- **Nitrogen fixers (chop & drop):** ${climate === "tropical" || climate === "subtropical" ? "Pigeon pea, leucaena or wattle" : "Tagasaste, white clover or broad beans"} on the sunny edge.\n- **Dynamic accumulators:** 3–4 **Bocking 14 comfrey** + **yarrow** at the drip line — slash 3–4× a year as potassium-rich mulch.\n- **Pest barrier:** Ring the trunk with **garlic/chives** and **nasturtium**.\n- **Living groundcover:** **Sweet potato** or **warrigal greens** to shade soil.\n- **Fungal layer:** Inoculate woodchip paths with **wine cap (*Stropharia*)** or spread spent oyster mushroom blocks.`;
  }
  if (s.includes("swale") || s.includes("water") || s.includes("erosion")) {
    return `### 💧 Slowing, spreading & sinking water\n1. **Mark contour** with an A-frame or laser level.\n2. **Excavate on contour** — throw spoil downhill to form a broad, flat-topped berm.\n3. **Level the spillway** slightly higher than the swale base so big storms overflow calmly onto a vegetated ridge or pond.\n4. **Plant the berm immediately:** deep-rooted **vetiver** or **lemongrass** on the lower edge, **pigeon pea / tagasaste** on top, and **fruit trees** just below the berm once moisture has soaked in for one season.\n5. Mulch the trench with coarse woodchips to turn it into a fungal sponge.`;
  }
  if (s.includes("compost") || s.includes("soil") || s.includes("mushroom")) {
    return `### 🪱 Building fungal-dominant living soil\n- **Target C:N ~30:1:** roughly **2 buckets of greens** (manure, kitchen scraps, comfrey leaves) to **3 buckets of browns** (dry leaves, woodchips, spent mushroom substrate).\n- **Spent mushroom blocks** are gold for food forests — lay them 5–10 cm thick around fruit tree drip lines and cap with leaf litter.\n- Turn a Berkeley hot pile whenever the core exceeds **65 °C** or drops below **50 °C** (days 4, 6, 8, 10, 12, 14, 16).`;
  }
  return `### 🌿 Permaculture advice for ${farm.name ?? "your farm"} (${climate})\nHere is a site-specific action plan:\n- **Sow this month:** ${sowNow.slice(0, 8).join(", ") || "check the Planting Calendar"}.\n- **Zone 1 priority:** Keep daily-harvest greens, herbs and the nursery within 30 seconds of the kitchen door.\n- **Stack functions:** Every support plant should do at least three jobs — e.g. *pigeon pea* fixes nitrogen, shelters young avocado/citrus from wind, feeds poultry and drops mulch.\n\n*Want live AI photo diagnosis & open-ended chat? Paste your free **Gemini API key** in **Settings → Optional API keys**.*`;
}
