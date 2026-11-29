"use client";

import * as React from "react";
import Link from "next/link";
import { Camera, KeyRound, Send, Trash } from "lucide-react";
import { useAllPlants, useFarm } from "@/lib/store";
import { canSowNow } from "@/lib/seasons";
import { runAdvisor } from "@/lib/advisor";
import { compressImage, nowISO } from "@/lib/utils";
import { Badge, Button, Card, Input, PageHeader } from "@/components/ui";
import { MarkdownContent } from "@/components/markdown";

const PROMPTS = [
  "What should I sow this month for my climate?",
  "Design a 7-layer guild around an avocado tree",
  "How do I use spent mushroom blocks in the food forest?",
  "How should I size and plant a contour swale?",
  "Give me a rotational grazing & chicken tractor plan",
];

export default function AssistantPage() {
  const settings = useFarm((s) => s.settings);
  const chat = useFarm((s) => s.chat);
  const tasks = useFarm((s) => s.tasks);
  const features = useFarm((s) => s.features);
  const soilTests = useFarm((s) => s.soilTests);
  const add = useFarm((s) => s.add);
  const replaceAll = useFarm((s) => s.replaceAll);
  const plants = useAllPlants();

  const [input, setInput] = React.useState("");
  const [image, setImage] = React.useState<string | undefined>();
  const [loading, setLoading] = React.useState(false);
  const [hasKey, setHasKey] = React.useState(false);

  React.useEffect(() => {
    setHasKey(Boolean(localStorage.getItem("canopy:geminiKey")?.trim()));
  }, []);

  const ask = async (q = input) => {
    const text = q.trim();
    if (!text && !image) return;
    setInput("");
    const userMsg = add("chat", { role: "user", text: text || "Identify / diagnose this photo", image, createdAt: nowISO() });
    setImage(undefined);
    setLoading(true);
    try {
      const apiKey = typeof localStorage !== "undefined" ? localStorage.getItem("canopy:geminiKey") ?? undefined : undefined;
      const sowNow = plants.filter((p) => canSowNow(p, settings.climate, settings.lat)).map((p) => p.name);
      const res = await runAdvisor({
        question: userMsg.text,
        image: userMsg.image,
        apiKey,
        context: {
          farm: settings,
          sowNow,
          mappedFeatures: features.map((f) => `${f.name} (${f.category})`),
          openTasks: tasks.filter((t) => t.status !== "done").map((t) => t.title),
          latestSoil: soilTests[0],
        },
      });
      setHasKey(res.mode === "gemini");
      add("chat", { role: "model", text: res.text, createdAt: nowISO() });
    } finally {
      setLoading(false);
    }
  };

  const ordered = [...chat].reverse();

  return (
    <div className="space-y-6">
      <PageHeader
        emoji="✨"
        title="AI Permaculture Advisor"
        subtitle="Grounded in your farm's climate, soil tests, mapped zones and active plantings. Attach a leaf, pest or mushroom photo for visual diagnosis."
        actions={
          <>
            <Badge tone={hasKey ? "forest" : "sun"}>
              {hasKey ? "✓ Using your Gemini API key (Gemini 2.5 Flash)" : "Built-in permaculture engine"}
            </Badge>
            {!hasKey && (
              <Link href="/settings" className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-medium hover:border-forest/40">
                <KeyRound className="h-3.5 w-3.5 text-forest" /> Add Gemini key
              </Link>
            )}
            {chat.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => replaceAll({ chat: [] })}><Trash className="h-3.5 w-3.5" /> Clear</Button>
            )}
          </>
        }
      />

      <Card className="flex flex-col h-[calc(100dvh-18.5rem-env(safe-area-inset-bottom))] sm:h-[calc(100dvh-15rem)] min-h-[340px]">
        <div className="flex-1 overflow-y-auto scrollbar-thin p-3.5 sm:p-5 space-y-4">
          {ordered.length === 0 && (
            <div className="space-y-4 py-6 text-center">
              <div className="text-5xl">🌿</div>
              <div className="font-display text-2xl font-semibold">Ask anything about {settings.name}</div>
              <div className="flex flex-wrap justify-center gap-2 max-w-2xl mx-auto">
                {PROMPTS.map((p) => (
                  <button key={p} onClick={() => ask(p)} className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-medium hover:border-forest/40">
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {ordered.map((m) => (
            <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-2xl rounded-2xl px-4 py-3 text-sm leading-relaxed ${m.role === "user" ? "bg-forest text-white dark:text-[#0d130f] whitespace-pre-wrap" : "border border-border bg-surface-2 text-ink"}`}>
                {m.image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.image} alt="" className="mb-2 max-h-48 rounded-xl" />
                )}
                {m.role === "model" ? <MarkdownContent text={m.text} /> : m.text}
              </div>
            </div>
          ))}
          {loading && <div className="text-xs text-muted animate-pulse">Thinking through your site context…</div>}
        </div>

        <div className="border-t border-border p-3 space-y-2">
          {image && (
            <div className="flex items-center gap-2 text-xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image} alt="" className="h-12 w-12 rounded-lg object-cover" />
              <button onClick={() => setImage(undefined)} className="text-terra underline">Remove photo</button>
            </div>
          )}
          <div className="flex gap-2">
            <label className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-xl border border-border bg-surface-2 hover:border-forest/40" title="Attach photo">
              <Camera className="h-4 w-4 text-ink-2" />
              <input type="file" accept="image/*" className="hidden" onChange={async (e) => e.target.files?.[0] && setImage(await compressImage(e.target.files[0]))} />
            </label>
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && ask()}
              placeholder="Ask about guilds, swales, pests, mushrooms, soil…"
            />
            <Button onClick={() => ask()} loading={loading}><Send className="h-4 w-4" /></Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
