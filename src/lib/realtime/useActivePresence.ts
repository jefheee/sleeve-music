"use client";

import { useEffect, useState } from "react";
import { PRESENCE_CHANNEL } from "@/core/concurrency";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/** Counts simultaneously active Sleeve tabs/users through Supabase Realtime Presence. */
export function useActivePresence(userKey: string | null): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!userKey) return;
    let channel: ReturnType<ReturnType<typeof createSupabaseBrowserClient>["channel"]> | null = null;
    let supabase: ReturnType<typeof createSupabaseBrowserClient> | null = null;
    try {
      supabase = createSupabaseBrowserClient();
    } catch {
      return;
    }

    channel = supabase.channel(PRESENCE_CHANNEL, { config: { presence: { key: userKey } } });
    channel
      .on("presence", { event: "sync" }, () => {
        // Presence is keyed by user id, so keys === distinct online users.
        setCount(Object.keys(channel?.presenceState() ?? {}).length);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel?.track({ at: Date.now() });
        }
      });

    return () => {
      if (channel && supabase) void supabase.removeChannel(channel);
    };
  }, [userKey]);

  return count;
}
