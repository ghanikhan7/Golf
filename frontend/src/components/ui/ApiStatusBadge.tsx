"use client";

import { useEffect, useState } from "react";
import { fetchHealth } from "@/lib/api";
import { Badge } from "@/components/ui/Badge";

type ConnectionState = "checking" | "connected" | "offline";

export function ApiStatusBadge() {
  const [state, setState] = useState<ConnectionState>("checking");
  const [dbDialect, setDbDialect] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchHealth().then((data) => {
      if (!active) return;
      if (data?.status === "ok") {
        setState("connected");
        setDbDialect(data.database_backend);
      } else {
        setState("offline");
      }
    });
    return () => {
      active = false;
    };
  }, []);

  if (state === "connected") {
    return (
      <Badge variant="pine">
        <span className="h-1.5 w-1.5 rounded-full bg-[#234B3A]" />
        API Connected {dbDialect ? `(${dbDialect})` : ""}
      </Badge>
    );
  }

  if (state === "checking") {
    return (
      <Badge variant="neutral">
        <span className="h-1.5 w-1.5 rounded-full bg-[#8A7344]" />
        Checking API
      </Badge>
    );
  }

  return (
    <Badge variant="gold">
      <span className="h-1.5 w-1.5 rounded-full bg-[#B89652]" />
      API Offline · Shell Mode
    </Badge>
  );
}
