import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ApplicationLayout } from "./ApplicationLayout";
import { indexedDbStorage } from "../lib/offline/queryStorage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 86_400_000,
      retry: 1,
    },
  },
});

export function App() {
  const persister = useMemo(
    () => createAsyncStoragePersister({ storage: indexedDbStorage }),
    [],
  );

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{ persister }}
    >
      <BrowserRouter>
        <Routes>
          <Route element={<ApplicationLayout />}>
            <Route index element={<Navigate to="/plan" replace />} />
            <Route path="/plan" element={<Page titleKey="pages.plan" />} />
            <Route
              path="/summits"
              element={<Page titleKey="pages.summits" />}
            />
            <Route
              path="/summits/:id"
              element={<Page titleKey="pages.summits" />}
            />
            <Route
              path="/briefing"
              element={<Page titleKey="pages.briefing" />}
            />
            <Route path="/safety" element={<Page titleKey="pages.safety" />} />
            <Route path="/help" element={<Page titleKey="pages.help" />} />
            <Route path="/report" element={<Page titleKey="pages.report" />} />
            <Route path="/saved" element={<Page titleKey="pages.saved" />} />
            <Route path="/about" element={<Page titleKey="pages.about" />} />
            <Route path="/data" element={<Page titleKey="pages.data" />} />
            <Route
              path="/disclaimer"
              element={<Page titleKey="pages.disclaimer" />}
            />
            <Route path="*" element={<Page titleKey="pages.notFound" />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </PersistQueryClientProvider>
  );
}

function Page({ titleKey }: { titleKey: string }) {
  const { t } = useTranslation();
  return (
    <section className="page-placeholder" aria-labelledby="page-title">
      <h1 id="page-title">{t(titleKey)}</h1>
    </section>
  );
}
