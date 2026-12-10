"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  api,
  getStoredDemoFlag,
  getStoredToken,
  setStoredSession,
  type UserProfile,
} from "@/lib/api";

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  isDemoSession: boolean;
  role: string;
  isOrganizer: boolean;
  isFinancialAdmin: boolean;
  isCaptain: boolean;
  isGuest: boolean;
  isOperations: boolean;
  login: (email: string, password: string) => Promise<UserProfile>;
  demoLogin: (email: string) => Promise<UserProfile>;
  signup: (payload: {
    email: string;
    password: string;
    full_name: string;
    platform_role: string;
  }) => Promise<UserProfile>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDemoSession, setIsDemoSession] = useState(false);

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setIsDemoSession(false);
      setLoading(false);
      return;
    }
    try {
      const profile = await api.getMe();
      setUser(profile);
      setIsDemoSession(getStoredDemoFlag() || profile.is_demo_account);
    } catch {
      setStoredSession(null);
      setUser(null);
      setIsDemoSession(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.login(email, password);
    setStoredSession(res.access_token, res.is_demo_session);
    setUser(res.user);
    setIsDemoSession(res.is_demo_session);
    return res.user;
  }, []);

  const demoLogin = useCallback(async (email: string) => {
    const res = await api.demoLogin(email);
    setStoredSession(res.access_token, true);
    setUser(res.user);
    setIsDemoSession(true);
    return res.user;
  }, []);

  const signup = useCallback(
    async (payload: {
      email: string;
      password: string;
      full_name: string;
      platform_role: string;
    }) => {
      const res = await api.signup(payload);
      setStoredSession(res.access_token, false);
      setUser(res.user);
      setIsDemoSession(false);
      return res.user;
    },
    [],
  );

  const logout = useCallback(() => {
    setStoredSession(null);
    setUser(null);
    setIsDemoSession(false);
  }, []);

  const role = user?.platform_role || "guest";
  const isOrganizer = ["organizer", "co_organizer", "operations"].includes(role);
  const isFinancialAdmin = [
    "organizer",
    "co_organizer",
    "treasurer",
    "operations",
  ].includes(role);
  const isCaptain = role === "captain";
  const isGuest = role === "guest";
  const isOperations = role === "operations";

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isDemoSession,
        role,
        isOrganizer,
        isFinancialAdmin,
        isCaptain,
        isGuest,
        isOperations,
        login,
        demoLogin,
        signup,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
