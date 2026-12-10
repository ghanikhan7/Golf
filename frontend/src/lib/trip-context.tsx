"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { api, type GroupSummary, type TripSummary } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

const STORAGE_KEY = "squeez_selected_trip_id";

interface TripContextValue {
  trips: TripSummary[];
  groups: GroupSummary[];
  selectedTripId: string;
  selectedTrip: TripSummary | null;
  activeGroupRole: "owner" | "admin" | "invited_golfer" | "operations" | null;
  setSelectedTripId: (id: string) => void;
  refreshTrips: () => Promise<TripSummary[]>;
  loadingTrips: boolean;
}

const TripContext = createContext<TripContextValue | null>(null);

export function TripProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [selectedTripId, setSelectedTripIdState] = useState("");
  const [loadingTrips, setLoadingTrips] = useState(false);

  const setSelectedTripId = useCallback((id: string) => {
    setSelectedTripIdState(id);
    try {
      window.sessionStorage.setItem(STORAGE_KEY, id);
    } catch {
      // ignore storage errors
    }
  }, []);

  const refreshTrips = useCallback(async (): Promise<TripSummary[]> => {
    if (!user) {
      setTrips([]);
      setGroups([]);
      return [];
    }
    setLoadingTrips(true);
    try {
      const [list, gList] = await Promise.all([
        api.listTrips(),
        api.listGroups().catch(() => []),
      ]);
      setTrips(list);
      setGroups(gList);
      setSelectedTripIdState((prev) => {
        if (prev && list.some((t) => t.id === prev)) return prev;
        let stored: string | null = null;
        try {
          stored = window.sessionStorage.getItem(STORAGE_KEY);
        } catch {
          stored = null;
        }
        if (stored && list.some((t) => t.id === stored)) return stored;
        const primary = list.find((t) => !t.is_archived) || list[0];
        return primary ? primary.id : "";
      });
      return list;
    } catch {
      return [];
    } finally {
      setLoadingTrips(false);
    }
  }, [user]);

  useEffect(() => {
    refreshTrips();
  }, [refreshTrips]);

  const selectedTrip = trips.find((t) => t.id === selectedTripId) || null;
  const activeGroup = selectedTrip
    ? groups.find((g) => g.id === selectedTrip.group_id) || null
    : groups[0] || null;
  const activeGroupRole = activeGroup?.viewer_group_role ?? null;

  return (
    <TripContext.Provider
      value={{
        trips,
        groups,
        selectedTripId,
        selectedTrip,
        activeGroupRole,
        setSelectedTripId,
        refreshTrips,
        loadingTrips,
      }}
    >
      {children}
    </TripContext.Provider>
  );
}

export function useSelectedTrip() {
  const ctx = useContext(TripContext);
  if (!ctx) {
    throw new Error("useSelectedTrip must be used within TripProvider");
  }
  return ctx;
}
