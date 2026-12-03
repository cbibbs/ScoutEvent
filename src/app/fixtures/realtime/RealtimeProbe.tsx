"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

// Fixture only (Feature 012 T1.2). See page.fixture.tsx.
export function RealtimeProbe({ topic, priv }: { topic: string; priv: boolean }) {
  const supabase = useMemo(() => createClient(), []);
  const [status, setStatus] = useState("CONNECTING");
  const [last, setLast] = useState("");
  const channelRef = useRef<RealtimeChannel | null>(null);

  useEffect(() => {
    const channel = supabase
      .channel(topic, { config: { private: priv } })
      .on("broadcast", { event: "*" }, (m) => setLast(`${m.event} ${JSON.stringify(m.payload)}`))
      .subscribe((s) => setStatus(s));
    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [supabase, topic, priv]);

  function send() {
    void channelRef.current?.send({
      type: "broadcast",
      event: "showing",
      payload: { n: 1, text: "héllo" },
    });
  }

  return (
    <main className="p-6">
      <p>
        status: <span data-testid="status">{status}</span>
      </p>
      <p>
        last: <span data-testid="last">{last}</span>
      </p>
      {/* Guarded: enabled only once the channel is SUBSCRIBED. */}
      <button type="button" className="border p-2" disabled={status !== "SUBSCRIBED"} onClick={send}>
        Send
      </button>
      {/* Unguarded, on purpose: the trap of design §1e item 4. */}
      <button type="button" className="ml-2 border p-2" onClick={send}>
        Send unguarded
      </button>
    </main>
  );
}
