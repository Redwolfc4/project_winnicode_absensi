"use client";

import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { notifyError, notifySuccess } from "../lib/notify";
import type { QueryProviderProps } from "../types/components/QueryProvider";

export default function QueryProvider({ children }: QueryProviderProps) {
  const [client] = useState(
    () =>
      new QueryClient({
        // Satu tempat untuk toast semua create/update/delete di seluruh halaman dan form.
        mutationCache: new MutationCache({
          onSuccess: (data, _vars, _ctx, mutation) => {
            if (!mutation.meta?.silent) notifySuccess(data);
          },
          onError: (error, _vars, _ctx, mutation) => {
            if (!mutation.meta?.silent) notifyError(error);
          },
        }),
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

