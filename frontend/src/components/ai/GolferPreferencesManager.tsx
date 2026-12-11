"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, Plus, Sparkles, Trash2 } from "lucide-react";
import { api, ApiClientError } from "@/lib/api";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";

type PrefItem = Awaited<ReturnType<typeof api.listMyPreferences>>[number];

export function GolferPreferencesManager({ consentEnabled }: { consentEnabled: boolean }) {
  const { pushToast } = useToast();
  const [items, setItems] = useState<PrefItem[]>([]);
  const [extracting, setExtracting] = useState(false);
  const [category, setCategory] = useState("golf_style");
  const [label, setLabel] = useState("");
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);

  const load = () => {
    api
      .listMyPreferences()
      .then(setItems)
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const handleExtract = async () => {
    setExtracting(true);
    try {
      const res = await api.extractMyPreferences();
      setItems(res.items);
      pushToast(
        "success",
        "Preferences extracted",
        `Added ${res.extracted_count} reusable preference(s) from your consented history.`,
      );
    } catch (err) {
      pushToast(
        "error",
        "Extraction unavailable",
        err instanceof ApiClientError ? err.message : "Could not extract preferences.",
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleAddManual = async (e: FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !value.trim()) return;
    setSaving(true);
    try {
      const created = await api.createMyPreference({
        category,
        label: label.trim(),
        value: value.trim(),
      });
      setItems((prev) => [created, ...prev]);
      setLabel("");
      setValue("");
      pushToast("success", "Preference saved");
    } catch (err) {
      pushToast(
        "error",
        "Could not save preference",
        err instanceof ApiClientError ? err.message : undefined,
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSuppress = async (item: PrefItem) => {
    const nextStatus = item.status === "active" ? "suppressed" : "active";
    try {
      const updated = await api.updateMyPreference(item.id, { status: nextStatus });
      setItems((prev) => prev.map((x) => (x.id === item.id ? updated : x)));
      pushToast(
        "info",
        nextStatus === "suppressed" ? "Preference suppressed" : "Preference reactivated",
      );
    } catch {
      pushToast("error", "Update failed");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteMyPreference(id);
      setItems((prev) => prev.filter((x) => x.id !== id));
      pushToast("info", "Preference deleted");
    } catch {
      pushToast("error", "Delete failed");
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Reusable Golf-Travel Preferences</CardTitle>
            <CardDescription>
              Saved separately from one-off trip votes. Review, suppress, or delete any item
              anytime.
            </CardDescription>
          </div>
          <Button
            size="sm"
            variant="primary"
            loading={extracting}
            disabled={!consentEnabled}
            onClick={() => void handleExtract()}
          >
            <Sparkles className="h-3.5 w-3.5 text-[#B89652]" />
            Extract from My Votes
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {!consentEnabled ? (
          <p className="rounded-lg border border-[#DFCFA9] bg-[#F3ECDC]/70 px-3.5 py-2.5 text-xs text-[#6E5629]">
            Preference reuse consent is currently off. Enable it in your profile above to let AI
            extract reusable preferences from your votes.
          </p>
        ) : null}

        <form onSubmit={handleAddManual} className="grid gap-2.5 sm:grid-cols-4">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-xs font-medium"
          >
            <option value="golf_style">Golf Style</option>
            <option value="budget">Budget</option>
            <option value="travel">Travel &amp; Flights</option>
            <option value="lodging">Lodging</option>
          </select>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Label (e.g., Walking Courses)"
            className="rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-xs"
          />
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Preference detail"
            className="rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-xs"
          />
          <Button type="submit" size="sm" variant="secondary" loading={saving}>
            <Plus className="h-3.5 w-3.5" />
            Add Preference
          </Button>
        </form>

        {items.length === 0 ? (
          <p className="text-xs text-[#526072]">
            No reusable preference items saved yet. Add one above or extract them from your voting
            history.
          </p>
        ) : (
          <ul className="divide-y divide-[#E6DFD3] rounded-xl border border-[#E6DFD3] bg-[#FDFCF9]">
            {items.map((item) => (
              <li
                key={item.id}
                className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs ${
                  item.status === "suppressed" ? "opacity-60" : ""
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-[#0B1628]">{item.label}</span>
                    <Badge variant="neutral">{item.category}</Badge>
                    <Badge variant={item.status === "active" ? "pine" : "gold"}>
                      {item.status === "active" ? "Active" : "Suppressed"}
                    </Badge>
                    {item.source_type === "ai_extracted" ? (
                      <Badge variant="gold">AI Extracted</Badge>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-[#526072]">{item.value}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleToggleSuppress(item)}
                    className="inline-flex items-center gap-1 rounded-md border border-[#D8CEBE] px-2.5 py-1 text-[11px] font-medium text-[#132033] hover:border-[#B89652]"
                  >
                    {item.status === "active" ? (
                      <>
                        <EyeOff className="h-3 w-3" /> Suppress
                      </>
                    ) : (
                      <>
                        <Eye className="h-3 w-3" /> Reactivate
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(item.id)}
                    aria-label="Delete preference"
                    className="rounded-md border border-[#FCA5A5] p-1 text-[#991B1B] hover:bg-[#FEF2F2]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
