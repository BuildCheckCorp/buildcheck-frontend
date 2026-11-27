import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { ApiError, getTokens, onSessionLost, setTokens, TOKENS_STORAGE_KEY } from "../api/client";
import { api } from "../api/endpoints";
import type { AuthOut, UserOut } from "../api/types";
import { releaseAllBuildDrafts } from "../draft/draftStore";
import { showToast } from "../ui/toast";

interface AuthValue {
  user: UserOut | null;
  /** True until the stored session has been checked against the server. */
  loading: boolean;
  login: (email: string, password: string) => Promise<UserOut>;
  register: (email: string, password: string, consent: boolean) => Promise<UserOut>;
  logout: () => Promise<void>;
  /** Forget the session locally (after the account was deleted). */
  dropSession: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

/** Query keys of data that belongs to the logged-in user. */
const PRIVATE_KEYS = ["builds", "build", "admin"] as const;

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserOut | null>(null);
  const [loading, setLoading] = useState(() => getTokens() !== null);

  const forget = useCallback(() => {
    setTokens(null);
    setUser(null);
    releaseAllBuildDrafts();
    for (const key of PRIVATE_KEYS) queryClient.removeQueries({ queryKey: [key] });
  }, [queryClient]);

  useEffect(() => {
    if (!getTokens()) return;
    let cancelled = false;
    api
      .me()
      .then((me) => {
        if (!cancelled) setUser(me);
      })
      .catch((error: unknown) => {
        // A dead session is cleared by the client itself; keep tokens on network errors.
        if (!cancelled && error instanceof ApiError && error.status === 401) forget();
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [forget]);

  useEffect(
    () =>
      onSessionLost(() => {
        forget();
        showToast("Сессия истекла. Войдите снова.", "warning");
      }),
    [forget],
  );

  // Other tabs share the tokens through localStorage. Follow what they do:
  // a logout there ends the session here; a login (possibly as another user)
  // must not leave this tab showing the previous user's name and cached data.
  const userRef = useRef(user);
  userRef.current = user;
  useEffect(() => {
    let generation = 0;
    const onStorage = (event: StorageEvent) => {
      // key === null: the whole storage was cleared.
      if (event.key !== null && event.key !== TOKENS_STORAGE_KEY) return;
      const mine = ++generation;
      if (!getTokens()) {
        if (userRef.current) forget();
        return;
      }
      api
        .me()
        .then((me) => {
          if (mine !== generation) return;
          if (userRef.current?.id !== me.id) {
            // A different account: nothing cached for the previous one may stay.
            for (const key of PRIVATE_KEYS) queryClient.removeQueries({ queryKey: [key] });
            if (userRef.current) releaseAllBuildDrafts();
          }
          setUser(me);
          setLoading(false);
        })
        .catch(() => {
          /* a dead session is reported through onSessionLost; network errors keep the state */
        });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [forget, queryClient]);

  const accept = useCallback((auth: AuthOut) => {
    setTokens({ access: auth.access_token, refresh: auth.refresh_token });
    setUser(auth.user);
    setLoading(false);
    return auth.user;
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      user,
      loading,
      login: async (email, password) => accept(await api.login({ email, password })),
      register: async (email, password, consent) => accept(await api.register({ email, password, consent })),
      logout: async () => {
        const tokens = getTokens();
        forget();
        if (tokens) {
          try {
            await api.logout({ refresh_token: tokens.refresh });
          } catch {
            /* the local session is gone either way */
          }
        }
      },
      dropSession: forget,
    }),
    [user, loading, accept, forget],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
