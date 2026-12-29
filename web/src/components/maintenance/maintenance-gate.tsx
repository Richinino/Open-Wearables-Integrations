"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSWRConfig } from "swr";

import { fetchServerUp, nextCheckMs, nextServerState, SERVER_UP } from "@/lib/server-status";

/**
 * Covers any page with a notice while owi is down, usually for an update, and lifts it by itself.
 * The page underneath stays mounted, so a half-written entry survives the restart.
 */
export function MaintenanceGate() {
  const [down, setDown] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const { mutate } = useSWRConfig();

  useEffect(() => {
    let state = SERVER_UP;
    let timer: number | undefined;
    let stopped = false;
    let checking = false;

    const check = async () => {
      if (checking || stopped) return;
      checking = true;
      window.clearTimeout(timer);
      // A hidden page waits for visibilitychange instead of asking all day.
      if (document.visibilityState === "visible") {
        const before = state;
        state = nextServerState(state, await fetchServerUp());
        if (!stopped && state.down !== before.down) {
          setDown(state.down);
          if (!state.down) {
            // Pages rendered during the outage and failed requests get a fresh start.
            router.refresh();
            void mutate(() => true);
          }
        }
        if (!stopped) timer = window.setTimeout(check, nextCheckMs(state));
      }
      checking = false;
    };

    document.addEventListener("visibilitychange", check);
    void check();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [router, mutate]);

  useEffect(() => {
    if (down) dialog.current?.showModal();
    else dialog.current?.close();
  }, [down]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="maintenance-title"
      aria-describedby="maintenance-text"
      onCancel={(event) => event.preventDefault()}
      onClose={() => {
        // Browsers let a second Escape through, whatever onCancel says.
        if (down) dialog.current?.showModal();
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none place-items-center bg-bg px-4 text-ink open:grid"
    >
      <div className="glass w-full max-w-[440px] p-7 sm:p-9">
        <p className="eyebrow">Zdravie</p>
        <h1 id="maintenance-title" className="figure mt-3 text-4xl">
          Prebieha aktualizácia
        </h1>
        <p id="maintenance-text" className="mt-4 text-[15px] text-ink2">
          Server sa práve aktualizuje alebo reštartuje. Zvyčajne to trvá pár minút. Uložené dáta ostávajú v bezpečí.
        </p>
        <p className="mt-6 flex items-center gap-3 text-sm text-muted">
          <span aria-hidden className="size-2.5 rounded-full bg-accent motion-safe:animate-pulse" />
          Stránka sa obnoví sama.
        </p>
      </div>
    </dialog>
  );
}
