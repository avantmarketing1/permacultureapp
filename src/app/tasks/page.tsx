"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Check, Circle, CircleCheck, Plus, Repeat, Sparkles, Trash } from "lucide-react";
import { useFarm } from "@/lib/store";
import type { Priority, Recurrence, Task, TaskCategory, TaskStatus } from "@/lib/types";
import { seasonFor } from "@/lib/seasons";
import { cn, relativeDay, todayISO } from "@/lib/utils";
import { Badge, Button, Card, ConfirmButton, Field, Input, Modal, PageHeader, Select, Tabs, Textarea } from "@/components/ui";

const COLS: { id: TaskStatus; label: string }[] = [
  { id: "todo", label: "To do" },
  { id: "doing", label: "In progress" },
  { id: "done", label: "Completed" },
];

const CATS: TaskCategory[] = ["planting", "harvest", "maintenance", "animals", "water", "soil", "build", "admin"];

const SEASON_TEMPLATES: Record<string, { title: string; category: TaskCategory; priority: Priority }[]> = {
  Spring: [
    { title: "Top-dress fruit trees with compost & mulch", category: "soil", priority: "high" },
    { title: "Direct-sow warm-season annuals (corn, beans, squash)", category: "planting", priority: "high" },
    { title: "Inspect irrigation lines & drippers", category: "water", priority: "medium" },
    { title: "Slash firebreaks before summer", category: "maintenance", priority: "high" },
  ],
  Summer: [
    { title: "Deep mulch exposed beds against evaporation", category: "soil", priority: "high" },
    { title: "Check animal shade & water troughs daily", category: "animals", priority: "high" },
    { title: "Chop & drop summer support legumes", category: "maintenance", priority: "medium" },
  ],
  Autumn: [
    { title: "Sow winter green manure (broad beans, oats, vetch)", category: "soil", priority: "high" },
    { title: "Plant garlic cloves", category: "planting", priority: "medium" },
    { title: "Clean gutters & first-flush diverters before winter rain", category: "water", priority: "medium" },
  ],
  Winter: [
    { title: "Prune deciduous fruit trees", category: "maintenance", priority: "high" },
    { title: "Plant bare-rooted orchard trees", category: "planting", priority: "high" },
    { title: "Audit seed bank & order spring seeds", category: "admin", priority: "low" },
  ],
};

export default function TasksPage() {
  const sp = useSearchParams();
  const tasks = useFarm((s) => s.tasks);
  const features = useFarm((s) => s.features);
  const settings = useFarm((s) => s.settings);
  const add = useFarm((s) => s.add);
  const update = useFarm((s) => s.update);
  const remove = useFarm((s) => s.remove);

  const [cat, setCat] = React.useState<TaskCategory | "all">("all");
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (sp.get("new") === "1") setOpen(true);
  }, [sp]);

  const season = seasonFor(new Date(), settings.lat);

  const move = (t: Task, status: TaskStatus) => {
    update("tasks", t.id, { status, completedAt: status === "done" ? todayISO() : undefined });
    if (status === "done" && t.recurrence !== "none") {
      const days = { daily: 1, weekly: 7, fortnightly: 14, monthly: 30, yearly: 365, none: 0 }[t.recurrence];
      const next = new Date();
      next.setDate(next.getDate() + days);
      add("tasks", {
        ...t,
        id: undefined,
        status: "todo",
        due: next.toISOString().slice(0, 10),
        completedAt: undefined,
      });
      toast.success(`Completed — next ${t.recurrence} task scheduled`);
    }
  };

  const addSeasonalPack = () => {
    const list = SEASON_TEMPLATES[season] ?? [];
    list.forEach((item, i) => {
      const d = new Date();
      d.setDate(d.getDate() + i * 2 + 1);
      add("tasks", {
        ...item,
        description: `${season} checklist`,
        status: "todo",
        recurrence: "none",
        due: d.toISOString().slice(0, 10),
        createdAt: todayISO(),
      });
    });
    toast.success(`Added ${list.length} ${season.toLowerCase()} tasks`);
  };

  const filtered = tasks.filter((t) => cat === "all" || t.category === cat);

  return (
    <div className="space-y-6">
      <PageHeader
        emoji="✅"
        title="Farm Tasks"
        subtitle="Kanban workflow with recurring chores and seasonal checklists."
        actions={
          <>
            <Button variant="secondary" onClick={addSeasonalPack}>
              <Sparkles className="h-4 w-4" /> + {season} checklist
            </Button>
            <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> New task</Button>
          </>
        }
      />

      <Tabs
        value={cat}
        onChange={setCat}
        tabs={[{ id: "all", label: "All", count: tasks.length }, ...CATS.map((c) => ({ id: c, label: c[0].toUpperCase() + c.slice(1) }))]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {COLS.map((col) => {
          const items = filtered
            .filter((t) => t.status === col.id)
            .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
          return (
            <div key={col.id} className="rounded-2xl border border-border bg-bg-2/50 p-3.5 space-y-2.5 min-h-[380px]">
              <div className="flex items-center justify-between px-1">
                <h3 className="font-semibold text-sm">{col.label}</h3>
                <Badge>{items.length}</Badge>
              </div>
              {items.map((t) => {
                const feat = features.find((f) => f.id === t.featureId);
                const overdue = t.status !== "done" && t.due && t.due < todayISO();
                return (
                  <Card key={t.id} className="p-3.5 space-y-2">
                    <div className="flex items-start gap-2.5">
                      <button
                        onClick={() => move(t, t.status === "done" ? "todo" : "done")}
                        className="mt-0.5 text-muted hover:text-forest"
                      >
                        {t.status === "done" ? <CircleCheck className="h-4 w-4 text-forest" /> : <Circle className="h-4 w-4" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className={cn("text-sm font-medium", t.status === "done" && "line-through text-muted")}>{t.title}</div>
                        {t.description && <p className="text-xs text-muted mt-0.5">{t.description}</p>}
                      </div>
                      <ConfirmButton onConfirm={() => remove("tasks", t.id)}>
                        <Trash className="h-3.5 w-3.5 text-muted" />
                      </ConfirmButton>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge tone={t.priority === "high" ? "terra" : t.priority === "medium" ? "sun" : "default"}>{t.priority}</Badge>
                        <Badge>{t.category}</Badge>
                        {feat && <Badge tone="forest">📍 {feat.name}</Badge>}
                        {t.recurrence !== "none" && <Badge><Repeat className="h-2.5 w-2.5" /> {t.recurrence}</Badge>}
                      </div>
                      <div className="flex items-center gap-1">
                        {t.due && <span className={cn("text-muted", overdue && "text-terra font-semibold")}>{relativeDay(t.due)}</span>}
                        {col.id !== "doing" && t.status !== "done" && (
                          <button onClick={() => move(t, "doing")} className="ml-1 rounded-md bg-bg-2 px-1.5 py-0.5 text-[10px] font-medium hover:bg-forest/15">Start</button>
                        )}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          );
        })}
      </div>

      <NewTaskModal open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

function NewTaskModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const add = useFarm((s) => s.add);
  const features = useFarm((s) => s.features);
  const [title, setTitle] = React.useState("");
  const [description, setDesc] = React.useState("");
  const [category, setCat] = React.useState<TaskCategory>("maintenance");
  const [priority, setPriority] = React.useState<Priority>("medium");
  const [due, setDue] = React.useState(todayISO());
  const [recurrence, setRec] = React.useState<Recurrence>("none");
  const [featureId, setFeat] = React.useState("");

  const save = () => {
    if (!title.trim()) return;
    add("tasks", {
      title, description, category, priority, due, recurrence,
      featureId: featureId || undefined, status: "todo", createdAt: todayISO(),
    });
    toast.success("Task added");
    setTitle(""); setDesc("");
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="New task" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={save}>Create task</Button></>}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Task" className="sm:col-span-2"><Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Move chicken tractor to Bed 5" /></Field>
        <Field label="Category"><Select value={category} onChange={(e) => setCat(e.target.value as TaskCategory)}>{CATS.map((c) => <option key={c} value={c}>{c}</option>)}</Select></Field>
        <Field label="Priority"><Select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></Select></Field>
        <Field label="Due date"><Input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        <Field label="Repeat"><Select value={recurrence} onChange={(e) => setRec(e.target.value as Recurrence)}><option value="none">Once</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="fortnightly">Fortnightly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></Select></Field>
        <Field label="Map location (optional)" className="sm:col-span-2">
          <Select value={featureId} onChange={(e) => setFeat(e.target.value)}>
            <option value="">—</option>
            {features.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </Select>
        </Field>
        <Field label="Notes" className="sm:col-span-2"><Textarea value={description} onChange={(e) => setDesc(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
