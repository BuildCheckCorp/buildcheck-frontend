import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense, useState } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";

import { ApiError } from "./api/client";
import { AuthProvider } from "./auth/AuthContext";
import { LoginPage, ProfilePage, RegisterPage } from "./features/auth/AuthPages";
import { BuildsPage } from "./features/builds/BuildsPage";
import { SharedBuildPage } from "./features/builds/SharedBuildPage";
import { CatalogPage } from "./features/catalog/CatalogPage";
import { BuildEditorPage, ConfiguratorPage } from "./features/configurator/ConfiguratorPage";
import { AppShell, RequireAdmin, RequireAuth } from "./layout/AppShell";
import { NotFoundPage, PrivacyPage } from "./pages/StaticPages";
import { SkeletonRows } from "./ui/States";
import { ToastRegion } from "./ui/toast";

const AdminPage = lazy(() => import("./features/admin/AdminPage"));

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        // Client errors will not fix themselves; retry only network / server failures, once.
        retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 1,
      },
    },
  });
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<ConfiguratorPage />} />
        <Route path="catalog" element={<CatalogPage />} />
        <Route path="b/:token" element={<SharedBuildPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="privacy" element={<PrivacyPage />} />
        <Route element={<RequireAuth />}>
          <Route path="builds" element={<BuildsPage />} />
          <Route path="builds/:id" element={<BuildEditorPage />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>
        <Route element={<RequireAdmin />}>
          <Route
            path="admin"
            element={
              <Suspense
                fallback={
                  <div className="page">
                    <SkeletonRows rows={6} height={48} />
                  </div>
                }
              >
                <AdminPage />
              </Suspense>
            }
          />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export function App() {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AuthProvider>
          <AppRoutes />
          <ToastRegion />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
