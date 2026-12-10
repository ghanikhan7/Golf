"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, Check } from "lucide-react";
import { api, type NotificationItem } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";

export default function NotificationsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    api
      .listNotifications()
      .then(setItems)
      .finally(() => setLoading(false));
  }, [user]);

  const markRead = async (id: string) => {
    await api.markNotificationRead(id);
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
  };

  const visible = items.filter((i) => (filter === "unread" ? !i.is_read : true));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#8A7344] uppercase">
            Group Alerts &amp; Activity
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-[#132033]">
            Notifications
          </h1>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant={filter === "all" ? "primary" : "secondary"}
            onClick={() => setFilter("all")}
          >
            All ({items.length})
          </Button>
          <Button
            size="sm"
            variant={filter === "unread" ? "primary" : "secondary"}
            onClick={() => setFilter("unread")}
          >
            Unread ({items.filter((i) => !i.is_read).length})
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="h-40 animate-pulse rounded-xl border border-[#E6DFD3] bg-[#FDFCF9]" />
      ) : visible.length === 0 ? (
        <EmptyState
          title="Inbox clear"
          description="You have no pending decision, late-option, or financial notifications."
        />
      ) : (
        <div className="space-y-3">
          {visible.map((n) => (
            <Card key={n.id}>
              <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F3ECDC] text-[#8A7344]">
                    <Bell className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#132033]">{n.title}</span>
                      <Badge variant={n.is_read ? "neutral" : "gold"}>
                        {n.is_read ? "Read" : "Unread"}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-[#526072]">{n.body}</p>
                    <p className="mt-1 text-[11px] text-[#8A7344]">
                      {new Date(n.created_at).toLocaleString()}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {n.action_href ? (
                    <Link
                      href={n.action_href}
                      className="rounded-lg border border-[#D8CEBE] px-3 py-1.5 text-xs font-semibold text-[#0B1628]"
                    >
                      Open
                    </Link>
                  ) : null}
                  {!n.is_read ? (
                    <Button size="sm" variant="secondary" onClick={() => markRead(n.id)}>
                      <Check className="h-3.5 w-3.5" />
                      Mark Read
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
