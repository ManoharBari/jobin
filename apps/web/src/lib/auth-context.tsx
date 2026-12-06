'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window !== 'undefined'
    ? '/api'
    : process.env.API_SERVICE_URL
      ? `${process.env.API_SERVICE_URL.replace(/\/$/, '')}/api`
      : 'http://localhost:4000/api');

export interface AuthUser {
  id: string;
  email: string;
  role: 'user' | 'admin';
}

interface AuthContextValue {
  user: AuthUser | null;
  accessToken: string | null;
  ready: boolean;
  setSession: (user: AuthUser, accessToken: string | null, refreshToken: string | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  accessToken: null,
  ready: false,
  setSession: () => {},
  logout: async () => {},
});

const STORAGE_KEY = 'jobin_auth_session';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { user?: AuthUser; accessToken?: string };
        if (parsed.user && parsed.accessToken) {
          setUser(parsed.user);
          setAccessToken(parsed.accessToken);
        }
      }
    } catch {
      // Ignore malformed storage
    } finally {
      setReady(true);
    }
  }, []);

  const setSession = useCallback(
    (nextUser: AuthUser, nextAccess: string | null, nextRefresh: string | null) => {
      setUser(nextUser);
      setAccessToken(nextAccess);
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ user: nextUser, accessToken: nextAccess, refreshToken: nextRefresh }),
        );
      } catch {
        // Ignore storage quota errors
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    if (accessToken) {
      fetch(`${API_BASE}/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      }).catch(() => {});
    }
    setUser(null);
    setAccessToken(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, [accessToken]);

  return (
    <AuthContext.Provider value={{ user, accessToken, ready, setSession, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
