"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Camera, Plus, Trash } from "lucide-react";
import { useFarm } from "@/lib/store";
import { compressImage, fmtDate, todayISO } from "@/lib/utils";
import { Badge, Button, Card, ConfirmButton, EmptyState, Field, Input, Modal, PageHeader, Textarea } from "@/components/ui";

const MOODS = ["🌱", "🌞", "🌧️", "😓", "🎉"] as const;

export default function JournalPage() {
  const sp = useSearchParams();
  const journal = useFarm((s) => s.journal);
  const add = useFarm((s) => s.add);
  const remove = useFarm((s) => s.remove);

  const [open, setOpen] = React.useState(false);
  React.useEffect(() => { if (sp.get("new") === "1") setOpen(true); }, [sp]);

  const [title, setTitle] = React.useState("");
  const [body, setBody] = React.useState("");
  const [tags, setTags] = React.useState("");
  const [mood, setMood] = React.useState<(typeof MOODS)[number]>("🌱");
  const [photos, setPhotos] = React.useState<string[]>([]);

  const onFiles = async (files: FileList | null) => {
    if (!files) return;
    const list: string[] = [];
    for (const f of Array.from(files).slice(0, 4)) list.push(await compressImage(f));
    setPhotos((p) => [...p, ...list]);
  };

  const save = () => {
    if (!title.trim() && !body.trim()) return;
    add("journal", {
      date: todayISO(),
      title: title || "Field note",
      body,
      tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
      photos,
      mood,
    });
    toast.success("Saved journal entry");
    setTitle(""); setBody(""); setTags(""); setPhotos([]);
    setOpen(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        emoji="📓"
        title="Farm Journal"
        subtitle="Permaculture Principle #1: Observe and interact — record phenology, weather events, pests and wins."
        actions={<Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> New entry</Button>}
      />

      {journal.length === 0 ? (
        <EmptyState emoji="📓" title="No journal entries yet" action={<Button onClick={() => setOpen(true)}>Write first observation</Button>} />
      ) : (
        <div className="space-y-4">
          {journal.map((j) => (
            <Card key={j.id} className="p-6 space-y-3">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-3xl">{j.mood ?? "🌱"}</span>
                  <div>
                    <h3 className="font-display text-xl font-semibold">{j.title}</h3>
                    <div className="text-xs text-muted">{fmtDate(j.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
                  </div>
                </div>
                <ConfirmButton onConfirm={() => remove("journal", j.id)}><Trash className="h-4 w-4 text-muted" /></ConfirmButton>
              </div>
              <p className="text-sm leading-relaxed text-ink-2 whitespace-pre-wrap">{j.body}</p>
              {j.photos.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  {j.photos.map((src, i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={i} src={src} alt="" className="h-36 w-full rounded-xl object-cover border border-border" />
                  ))}
                </div>
              )}
              {j.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {j.tags.map((t) => <Badge key={t} tone="forest">#{t}</Badge>)}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="New field observation" size="lg" footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={save}>Save entry</Button></>}>
        <div className="space-y-3">
          <div className="flex gap-2">
            {MOODS.map((m) => (
              <button key={m} onClick={() => setMood(m)} className={`h-10 w-10 rounded-xl border text-xl ${mood === m ? "border-forest bg-forest/10" : "border-border"}`}>{m}</button>
            ))}
          </div>
          <Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. First kingfisher on the duck pond" /></Field>
          <Field label="Observation"><Textarea value={body} onChange={(e) => setBody(e.target.value)} className="min-h-[140px]" placeholder="What did you notice today?" /></Field>
          <Field label="Tags (comma-separated)"><Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="mushrooms, water, wildlife" /></Field>
          <div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-medium hover:border-forest/40">
              <Camera className="h-4 w-4" /> Attach photos
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => onFiles(e.target.files)} />
            </label>
            {photos.length > 0 && (
              <div className="mt-2 flex gap-2">
                {photos.map((p, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={i} src={p} alt="" className="h-16 w-16 rounded-lg object-cover" />
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
