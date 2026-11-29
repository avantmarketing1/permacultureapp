"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowRight, Check, Circle, CircleCheck, CloudRain, Droplets, Egg, Flame, ListTodo, Map,
  Plus, Sparkles, Sprout, Sunrise, Sunset, Thermometer, TreeDeciduous, Wheat, Wind,
} from "lucide-react";
import { Area, AreaChart, ResponsiveContainer, Tooltip } from "recharts";
import { useAllPlants, useFarm } from "@/lib/store";
import { canSowNow, greeting, moonInfo, seasonFor, sunInfo } from "@/lib/seasons";
import { useWeather, weatherAlerts, wmo } from "@/lib/weather";
import { cn, fmtDate, fmtMoney, fmtNumber, relativeDay, todayISO } from "@/lib/utils";
import { Badge, Button, Card, CardHeader, FadeIn, Field, Input, Modal, Progress, Skeleton } from "@/components/ui";
import { buildDemo, DEMO_SETTINGS } from "@/lib/demo";

export default function DashboardPage() {
  const settings = useFarm((s) => s.settings);
  const tasks = useFarm((s) => s.tasks);
  const harvests = useFarm((s) => s.harvests);
  const water = useFarm((s) => s.water);
  const animals = useFarm((s) => s.animals);
  const animalLogs = useFarm((s) => s.animalLogs);
  const features = useFarm((s) => s.features);
  const guilds = useFarm((s) => s.guilds);
  const compost = useFarm((s) => s.compost);
  const setTaskStatus = useFarm((s) => s.setTaskStatus);
  const add = useFarm((s) => s.add);
  const replaceAll = useFarm((s) => s.replaceAll);
  const plants = useAllPlants();
  const [eggOpen, setEggOpen] = React.useState(false);
  const [eggCount, setEggCount] = React.useState("12");

  const { data: weather, loading: wLoading } = useWeather(settings.lat, settings.lng);
  const moon = moonInfo();
  const sun = sunInfo(settings.lat, settings.lng);
  const season = seasonFor(new Date(), settings.lat);

  const dueTasks = tasks
    .filter((t) => t.status !== "done")
    .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"))
    .slice(0, 6);

  const sowNow = plants.filter((p) => canSowNow(p, settings.climate, settings.lat)).slice(0, 10);

  // Totals
  const totalWaterCap = water.reduce((a, w) => a + w.capacityL, 0);
  const totalWaterLvl = water.reduce((a, w) => a + w.levelL, 0);
  const totalWaterCatch = water.reduce((a, w) => a + w.catchmentM2, 0);
  const waterPct = totalWaterCap ? Math.round((totalWaterLvl / totalWaterCap) * 100) : 0;
  const rain7dMm = weather ? weather.daily.reduce((a, d) => a + (d.rain ?? 0), 0) : 0;
  const rainHarvest7dL = Math.round(totalWaterCatch * rain7dMm * 0.85);

  const thirtyAgo = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const recentHarvests = harvests.filter((h) => h.date >= thirtyAgo);
  const harvestValue30 = recentHarvests.reduce((a, h) => a + h.qty * h.value, 0);
  const harvestKg30 = recentHarvests.filter((h) => h.unit === "kg").reduce((a, h) => a + h.qty, 0);

  const sevenAgo = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  const eggs7d = animalLogs.filter((l) => l.type === "eggs" && l.date >= sevenAgo).reduce((a, l) => a + l.value, 0);

  // Weekly harvest value sparkline
  const harvestSpark = React.useMemo(() => {
    const out: { label: string; value: number }[] = [];
    for (let w = 7; w >= 0; w--) {
      const end = new Date(Date.now() - w * 7 * 86_400_000);
      const start = new Date(end.getTime() - 7 * 86_400_000);
      const s = start.toISOString().slice(0, 10), e = end.toISOString().slice(0, 10);
      const val = harvests.filter((h) => h.date > s && h.date <= e).reduce((a, h) => a + h.qty * h.value, 0);
      out.push({ label: fmtDate(end), value: Math.round(val) });
    }
    return out;
  }, [harvests]);

  const toggleTask = (t: (typeof tasks)[number]) => {
    const done = t.status !== "done";
    const { spawned } = setTaskStatus(t.id, done ? "done" : "todo");
    if (spawned) {
      toast.success(`Completed: ${t.title} — next ${t.recurrence} task scheduled for ${spawned.due}`);
    } else if (done) {
      toast.success(`Completed: ${t.title}`);
    }
  };

  const quickEggs = () => {
    const chooks = animals.find((a) => a.species === "chicken" || a.species === "duck");
    if (!chooks) return toast.info("Add a flock on the Animals page first");
    setEggCount("12");
    setEggOpen(true);
  };

  const submitEggs = () => {
    const chooks = animals.find((a) => a.species === "chicken" || a.species === "duck");
    const n = Number(eggCount);
    if (!chooks || !Number.isFinite(n) || n <= 0) return;
    add("animalLogs", { animalId: chooks.id, date: todayISO(), type: "eggs", value: n, notes: "" });
    setEggOpen(false);
    toast.success(`Logged ${n} eggs 🥚`);
  };

  const isEmpty = features.length === 0 && tasks.length === 0 && harvests.length === 0;

  return (
    <div className="space-y-6">
      {/* Hero */}
      <FadeIn>
        <div className="relative overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-forest via-forest-2 to-[#193829] p-6 sm:p-8 text-[#f4f1e8] shadow-card">
          <div className="pointer-events-none absolute -right-12 -top-12 h-64 w-64 rounded-full bg-moss/30 blur-3xl" />
          <div className="pointer-events-none absolute right-24 -bottom-16 h-56 w-56 rounded-full bg-sun/20 blur-3xl" />
          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium backdrop-blur">
                <span>{moon.emoji} {moon.name}</span>
                <span className="opacity-50">·</span>
                <span>{season}</span>
                {settings.lotDp && (
                  <>
                    <span className="opacity-50">·</span>
                    <span>{settings.lotDp}</span>
                  </>
                )}
                {settings.areaHa > 0 && (
                  <>
                    <span className="opacity-50">·</span>
                    <span className="font-semibold">{settings.areaHa.toFixed(2)} ha</span>
                  </>
                )}
                {!settings.lotDp && settings.address && (
                  <>
                    <span className="opacity-50">·</span>
                    <span className="truncate max-w-[200px]">{settings.address}</span>
                  </>
                )}
              </div>
              <h1 className="mt-3 font-display text-3xl sm:text-4xl font-semibold">
                {greeting()}{settings.owner ? `, ${settings.owner}` : ""} — welcome to {settings.name}
              </h1>
              <p className="mt-1.5 max-w-xl text-sm text-white/80">{moon.advice}</p>
            </div>

            {/* Quick actions */}
            <div className="flex flex-wrap gap-2">
              <Link href="/harvest?new=1" className="inline-flex items-center gap-2 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur px-3.5 py-2.5 text-sm font-medium transition">
                <Wheat className="h-4 w-4" /> Log harvest
              </Link>
              <button onClick={quickEggs} className="inline-flex items-center gap-2 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur px-3.5 py-2.5 text-sm font-medium transition">
                <Egg className="h-4 w-4" /> Log eggs
              </button>
              <Link href="/map" className="inline-flex items-center gap-2 rounded-xl bg-[#f4f1e8] text-[#18241b] hover:opacity-95 px-3.5 py-2.5 text-sm font-semibold transition">
                <Map className="h-4 w-4" /> Open Farm Map
              </Link>
            </div>
          </div>

          {isEmpty && (
            <div className="relative mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/10 p-4 backdrop-blur">
              <div className="text-sm">
                <strong>Want to see Canopy in action first?</strong> Load the Field to Forest demo farm — complete with zones, swales, guilds, livestock and 6 months of harvests.
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  replaceAll({ ...buildDemo(settings.lat, settings.lng), settings: { ...DEMO_SETTINGS, ...settings, onboarded: true } });
                  toast.success("Loaded demo farm data");
                }}
              >
                <Sparkles className="h-3.5 w-3.5" /> Load demo data
              </Button>
            </div>
          )}
        </div>
      </FadeIn>

      {/* Top stats */}
      <FadeIn delay={0.05}>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted">
              30-day harvest <Wheat className="h-4 w-4 text-moss" />
            </div>
            <div className="mt-2 font-display text-3xl font-semibold">{fmtMoney(harvestValue30, settings.currency)}</div>
            <div className="mt-1 text-xs text-muted">{fmtNumber(harvestKg30, 1)} kg + {recentHarvests.length} picks</div>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted">
              Water reserves <Droplets className="h-4 w-4 text-water" />
            </div>
            <div className="mt-2 font-display text-3xl font-semibold">{waterPct}%</div>
            <Progress value={waterPct} color="var(--water)" className="mt-2" />
            <div className="mt-1 text-xs text-muted">
              {fmtNumber(totalWaterLvl / 1000, 0)}k / {fmtNumber(totalWaterCap / 1000, 0)}k L
              {rainHarvest7dL > 0 ? ` · +${fmtNumber(rainHarvest7dL)} L rain (7d)` : ""}
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted">
              Eggs (7 days) <Egg className="h-4 w-4 text-sun" />
            </div>
            <div className="mt-2 font-display text-3xl font-semibold">{eggs7d}</div>
            <div className="mt-1 text-xs text-muted">{(eggs7d / 7).toFixed(1)}/day avg · {animals.reduce((a, x) => a + x.count, 0)} head/hives</div>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted">
              Mapped elements <TreeDeciduous className="h-4 w-4 text-forest" />
            </div>
            <div className="mt-2 font-display text-3xl font-semibold">{features.length}</div>
            <div className="mt-1 text-xs text-muted">{guilds.length} guilds · {settings.areaHa} ha</div>
          </Card>
        </div>
      </FadeIn>

      {/* Bento grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Weather */}
        <FadeIn delay={0.1} className="lg:col-span-7">
          <Card className="h-full">
            <CardHeader
              icon={<CloudRain className="h-4 w-4" />}
              title="Weather & field conditions"
              subtitle={`Live from Open-Meteo · Sunrise ${sun.sunrise.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · Sunset ${sun.sunset.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} (${sun.dayLength.toFixed(1)}h)`}
            />
            <div className="px-5 pb-5">
              {wLoading || !weather ? (
                <Skeleton className="h-48" />
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-bg-2/70 p-4">
                    <div className="flex items-center gap-4">
                      <div className="text-5xl">{wmo(weather.current.code).emoji}</div>
                      <div>
                        <div className="font-display text-4xl font-semibold">{Math.round(weather.current.temp)}°C</div>
                        <div className="text-xs text-muted">
                          {wmo(weather.current.code).label} · feels {Math.round(weather.current.feels)}°
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-4 text-xs">
                      <div>
                        <div className="text-muted flex items-center gap-1"><Wind className="h-3.5 w-3.5" /> Wind</div>
                        <div className="font-semibold text-sm mt-0.5">{Math.round(weather.current.wind)} km/h</div>
                      </div>
                      <div>
                        <div className="text-muted flex items-center gap-1"><Droplets className="h-3.5 w-3.5" /> Humidity</div>
                        <div className="font-semibold text-sm mt-0.5">{weather.current.humidity}%</div>
                      </div>
                      <div>
                        <div className="text-muted flex items-center gap-1"><Thermometer className="h-3.5 w-3.5" /> Soil 6cm</div>
                        <div className="font-semibold text-sm mt-0.5">{weather.soilTemp != null ? `${Math.round(weather.soilTemp)}°C` : "—"}</div>
                      </div>
                    </div>
                  </div>

                  {/* 7-day strip */}
                  <div className="mt-4 grid grid-cols-7 gap-1.5 text-center">
                    {weather.daily.map((d, i) => (
                      <div key={d.date} className={cn("rounded-xl border border-border/60 p-2 text-xs", i === 0 && "bg-forest/8 border-forest/30")}>
                        <div className="font-medium text-muted">{i === 0 ? "Today" : new Date(d.date + "T00:00:00").toLocaleDateString(undefined, { weekday: "short" })}</div>
                        <div className="my-1 text-xl">{wmo(d.code).emoji}</div>
                        <div className="font-semibold">{Math.round(d.max)}° <span className="text-muted font-normal">{Math.round(d.min)}°</span></div>
                        <div className="mt-0.5 text-[10px] text-water font-medium">{d.rain > 0.2 ? `${d.rain.toFixed(0)}mm` : `${d.rainChance}%`}</div>
                      </div>
                    ))}
                  </div>

                  {/* Alerts */}
                  <div className="mt-4 space-y-2">
                    {weatherAlerts(weather).map((a, i) => (
                      <div key={i} className="flex items-start gap-3 rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-xs">
                        <span className="text-lg leading-none mt-0.5">{a.emoji}</span>
                        <div>
                          <span className="font-semibold text-ink">{a.title}: </span>
                          <span className="text-muted">{a.body}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </Card>
        </FadeIn>

        {/* Tasks */}
        <FadeIn delay={0.15} className="lg:col-span-5">
          <Card className="h-full flex flex-col">
            <CardHeader
              icon={<ListTodo className="h-4 w-4" />}
              title="Up next on the farm"
              subtitle={`${tasks.filter((t) => t.status !== "done").length} open tasks`}
              action={<Link href="/tasks" className="text-xs font-semibold text-forest hover:underline flex items-center gap-1">All tasks <ArrowRight className="h-3 w-3" /></Link>}
            />
            <div className="flex-1 px-5 pb-5 space-y-2">
              {dueTasks.length === 0 ? (
                <div className="py-10 text-center text-sm text-muted">All caught up! 🎉</div>
              ) : (
                dueTasks.map((t) => {
                  const overdue = t.due && t.due < todayISO();
                  return (
                    <div
                      key={t.id}
                      onClick={() => toggleTask(t)}
                      className="group flex cursor-pointer items-center gap-3 rounded-xl border border-border bg-surface-2/60 px-3.5 py-2.5 transition hover:border-forest/40"
                    >
                      <Circle className="h-4 w-4 shrink-0 text-muted group-hover:text-forest" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-ink">{t.title}</div>
                        <div className="flex items-center gap-2 text-[11px] text-muted">
                          <span className="capitalize">{t.category}</span>
                          {t.recurrence !== "none" && <span>· ↻ {t.recurrence}</span>}
                        </div>
                      </div>
                      {t.due && <Badge tone={overdue ? "terra" : "default"}>{relativeDay(t.due)}</Badge>}
                    </div>
                  );
                })
              )}
              <Link href="/tasks?new=1" className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-forest hover:underline">
                <Plus className="h-3.5 w-3.5" /> Add a task
              </Link>
            </div>
          </Card>
        </FadeIn>

        {/* Sow now */}
        <FadeIn delay={0.2} className="lg:col-span-6">
          <Card className="h-full">
            <CardHeader
              icon={<Sprout className="h-4 w-4" />}
              title={`Plant now (${ new Date().toLocaleDateString(undefined, { month: "long" }) })`}
              subtitle={`Tuned to ${settings.climate} · ${settings.lat < 0 ? "Southern" : "Northern"} hemisphere`}
              action={<Link href="/calendar" className="text-xs font-semibold text-forest hover:underline flex items-center gap-1">Full calendar <ArrowRight className="h-3 w-3" /></Link>}
            />
            <div className="px-5 pb-5">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {sowNow.map((p) => (
                  <Link
                    key={p.id}
                    href={`/plants?id=${p.id}`}
                    className="flex flex-col items-center rounded-xl border border-border bg-surface-2/60 p-3 text-center transition hover:border-forest/40 hover:-translate-y-0.5"
                  >
                    <span className="text-2xl">{p.emoji}</span>
                    <span className="mt-1 text-xs font-semibold text-ink truncate w-full">{p.name}</span>
                    <span className="text-[10px] text-muted">{p.yieldIn}</span>
                  </Link>
                ))}
              </div>
            </div>
          </Card>
        </FadeIn>

        {/* Harvest trend + compost */}
        <FadeIn delay={0.25} className="lg:col-span-6">
          <Card className="h-full">
            <CardHeader
              icon={<Wheat className="h-4 w-4" />}
              title="Weekly harvest value"
              subtitle="Last 8 weeks"
              action={<Link href="/harvest" className="text-xs font-semibold text-forest hover:underline flex items-center gap-1">Harvest log <ArrowRight className="h-3 w-3" /></Link>}
            />
            <div className="px-5 pb-5">
              <div className="h-36">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={harvestSpark}>
                    <defs>
                      <linearGradient id="hg" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--moss)" stopOpacity={0.5} />
                        <stop offset="100%" stopColor="var(--moss)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <Tooltip
                      contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }}
                      formatter={(v) => [fmtMoney(Number(v), settings.currency), "Value"]}
                    />
                    <Area type="monotone" dataKey="value" stroke="var(--forest)" strokeWidth={2.2} fill="url(#hg)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              {compost[0] && (
                <div className="mt-3 flex items-center justify-between rounded-xl border border-border bg-surface-2/60 px-3.5 py-2 text-xs">
                  <span className="flex items-center gap-2 font-medium">
                    <Flame className="h-4 w-4 text-terra" /> {compost[0].name} ({compost[0].status})
                  </span>
                  <span className="font-semibold text-terra">
                    {compost[0].readings.at(-1)?.tempC ?? "—"}°C
                  </span>
                </div>
              )}
            </div>
          </Card>
        </FadeIn>
      </div>

      <Modal
        open={eggOpen}
        onClose={() => setEggOpen(false)}
        title="Log Today's Eggs"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEggOpen(false)}>Cancel</Button>
            <Button onClick={submitEggs}>Save Eggs</Button>
          </>
        }
      >
        <Field label="How many eggs collected today?">
          <Input type="number" min={1} value={eggCount} onChange={(e) => setEggCount(e.target.value)} autoFocus />
        </Field>
      </Modal>
    </div>
  );
}
