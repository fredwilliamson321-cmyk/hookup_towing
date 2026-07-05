"use client";

import { useEffect, useMemo, useRef } from "react";
import type { RealtimePostgresChangesPayload, SupabaseClient } from "@supabase/supabase-js";

type RealtimeSpec = {
  table: string;
  event?: "*" | "INSERT" | "UPDATE" | "DELETE";
  filter?: string;
};

export function useSupabaseRefresh(
  supabase: SupabaseClient,
  channelName: string,
  specs: RealtimeSpec[],
  onChange: (payload?: RealtimePostgresChangesPayload<Record<string, unknown>>) => void | Promise<void>,
  enabled = true,
  debounceMs = 350
) {
  const callbackRef = useRef(onChange);
  const timerRef = useRef<number | null>(null);
  const payloadRef = useRef<RealtimePostgresChangesPayload<Record<string, unknown>> | undefined>(undefined);
  const specsKey = useMemo(() => JSON.stringify(specs), [specs]);

  useEffect(() => {
    callbackRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!enabled || specs.length === 0) return;

    let disposed = false;
    let channel = supabase.channel(channelName);

    const flush = () => {
      if (disposed) return;
      const payload = payloadRef.current;
      payloadRef.current = undefined;
      Promise.resolve(callbackRef.current(payload)).catch(() => undefined);
    };

    const scheduleFlush = (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
      payloadRef.current = payload;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(flush, debounceMs);
    };

    for (const spec of specs) {
      channel = channel.on(
        "postgres_changes",
        {
          event: spec.event ?? "*",
          schema: "public",
          table: spec.table,
          ...(spec.filter ? { filter: spec.filter } : {}),
        },
        (payload) => scheduleFlush(payload as RealtimePostgresChangesPayload<Record<string, unknown>>)
      );
    }

    channel.subscribe();
    return () => {
      disposed = true;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      supabase.removeChannel(channel);
    };
  // specsKey intentionally represents the serialized subscription definition.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, channelName, enabled, debounceMs, specsKey]);
}
