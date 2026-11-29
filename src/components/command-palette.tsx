"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Search, CornerDownLeft } from "lucide-react";
import { NAV } from "@/lib/nav";
import { useAllPlants, useFarm } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Kbd } from "./ui";

interface Item {
  id: string;
  label: string;
  hint: string;
  emoji?: string;
  icon?: React.ComponentType<{ className?: string }>;
  href: string;
  group: string;
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = React.useState("");
  const [idx, setIdx] = React.useState(0);
  const plants = useAllPlants();
  const tasks = useFarm((s) => s.tasks);
  const features = useFarm((s) => s.features);
  const journal = useFarm((s) => s.journal);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (open) {
      setQ("");
      setIdx(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const items = React.useMemo<Item[]>(() => {
    const s = q.trim().toLowerCase();
    const match = (...xs: string[]) => !s || xs.some((x) => x.toLowerCase().includes(s));
    const actions: Item[] = [
      { id: "a-task", label: "New task", hint: "Create a task", emoji: "✅", href: "/tasks?new=1", group: "Actions" },
      { id: "a-harvest", label: "Log a harvest", hint: "Record yield", emoji: "🧺", href: "/harvest?new=1", group: "Actions" },
      { id: "a-journal", label: "New journal entry", hint: "Write an observation", emoji: "📓", href: "/journal?new=1", group: "Actions" },
      { id: "a-guild", label: "Design a guild", hint: "Guild builder", emoji: "🌳", href: "/guilds?new=1", group: "Actions" },
      { id: "a-ai", label: "Ask the AI advisor", hint: "Permaculture assistant", emoji: "✨", href: "/assistant", group: "Actions" },
    ].filter((a) => match(a.label, a.hint));
    const pages: Item[] = NAV.filter((n) => match(n.label, n.description)).map((n) => ({
      id: n.href, label: n.label, hint: n.description, icon: n.icon, href: n.href, group: "Pages",
    }));
    if (!s) return [...actions, ...pages];
    const pl: Item[] = plants.filter((p) => match(p.name, p.latin)).slice(0, 6).map((p) => ({
      id: "p" + p.id, label: p.name, hint: p.latin, emoji: p.emoji, href: `/plants?id=${p.id}`, group: "Plants",
    }));
    const tk: Item[] = tasks.filter((t) => match(t.title, t.description)).slice(0, 5).map((t) => ({
      id: "t" + t.id, label: t.title, hint: t.status === "done" ? "Done" : t.due ?? "Task", emoji: t.status === "done" ? "✔️" : "📌", href: `/tasks?id=${t.id}`, group: "Tasks",
    }));
    const ft: Item[] = features.filter((f) => match(f.name, f.notes)).slice(0, 5).map((f) => ({
      id: "f" + f.id, label: f.name, hint: f.category, emoji: "📍", href: `/map?feature=${f.id}`, group: "Map",
    }));
    const jr: Item[] = journal.filter((j) => match(j.title, j.body)).slice(0, 4).map((j) => ({
      id: "j" + j.id, label: j.title, hint: j.date, emoji: "📓", href: `/journal?id=${j.id}`, group: "Journal",
    }));
    return [...actions, ...pages, ...pl, ...tk, ...ft, ...jr];
  }, [q, plants, tasks, features, journal]);

  React.useEffect(() => setIdx(0), [q]);

  const go = (it?: Item) => {
    if (!it) return;
    router.push(it.href);
    onClose();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(items.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); go(items[idx]); }
    else if (e.key === "Escape") onClose();
  };

  let lastGroup = "";
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[1400] flex items-start justify-center p-3 sm:p-4 pt-[10vh] sm:pt-[12vh]">
          <motion.div className="absolute inset-0 bg-black/40 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-surface shadow-float"
            initial={{ opacity: 0, scale: 0.96, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -10 }}
            transition={{ type: "spring", damping: 30, stiffness: 420 }}
          >
            <div className="flex items-center gap-3 border-b border-border px-4">
              <Search className="h-4 w-4 text-muted" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={onKey}
                placeholder="Search or jump to…"
                className="h-14 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted"
              />
              <Kbd>Esc</Kbd>
            </div>
            <div className="max-h-[50vh] overflow-y-auto scrollbar-thin p-2">
              {items.length === 0 && <div className="p-8 text-center text-sm text-muted">No results for “{q}”</div>}
              {items.map((it, i) => {
                const header = it.group !== lastGroup ? it.group : null;
                lastGroup = it.group;
                const Icon = it.icon;
                return (
                  <React.Fragment key={it.id}>
                    {header && <div className="px-3 pb-1 pt-3 text-[10px] font-bold uppercase tracking-widest text-muted">{header}</div>}
                    <button
                      onMouseEnter={() => setIdx(i)}
                      onClick={() => go(it)}
                      className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left", i === idx ? "bg-forest/10" : "")}
                    >
                      <span className="grid h-8 w-8 place-items-center rounded-lg bg-bg-2 text-base">
                        {Icon ? <Icon className="h-4 w-4 text-ink-2" /> : it.emoji}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">{it.label}</span>
                        <span className="block truncate text-xs text-muted">{it.hint}</span>
                      </span>
                      {i === idx && <CornerDownLeft className="h-3.5 w-3.5 text-muted" />}
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
