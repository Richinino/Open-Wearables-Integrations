"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { logoutAccount } from "@/lib/account-actions";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { EmptyState } from "@/components/ui/parts";
import { todayIn } from "@/lib/dates";
import { formatDayLong, formatRelative } from "@/lib/format";
import { dataStatus } from "@/lib/data-status";
import type { Dataset } from "@/lib/types";
import { useDataset } from "@/lib/use-dataset";
import { useAccount } from "@/lib/account-context";
import { exitView } from "@/app/(app)/admin/actions";
import { ActionForm } from "@/components/admin/form";
import { accountName } from "@/components/admin/helpers";
import { useLeague } from "@/lib/use-league";
import { isActive, LEAGUE_NAV, phoneTabs, PRIMARY_NAV, ROUTES, TILE_ONLY_NAV, visibleDetailNav } from "./nav";

/** Current time, refreshed every minute so relative labels and the day mode stay honest. */
export function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Half gold, half violet: the day and the night, the two subjects of the site. */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="block shrink-0 rounded-full"
      style={{ width: size, height: size, background: "linear-gradient(90deg, var(--accent) 50%, var(--sleep) 50%)" }}
    />
  );
}

/** The two soft background glows of the artboards; the calendar mirrors them. */
export function Glows({ mirrored = false }: { mirrored?: boolean }) {
  const blob = (color: string, size: number, place: React.CSSProperties) => (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute rounded-full"
      style={{
        width: size,
        height: size,
        background: `radial-gradient(closest-side, color-mix(in oklab, ${color} 60%, transparent), transparent)`,
        opacity: "var(--glow)",
        ...place,
      }}
    />
  );
  return mirrored ? (
    <>
      {blob("var(--sleep)", 900, { right: -300, top: -420 })}
      {blob("var(--accent)", 900, { left: -320, top: 520 })}
    </>
  ) : (
    <>
      {blob("var(--accent)", 900, { left: -260, top: -380 })}
      {blob("var(--sleep)", 1000, { right: -340, top: 420 })}
    </>
  );
}

/** Closes a popup on a press outside `ref`, and on Escape with focus back on `trigger`. */
function useDismiss(
  open: boolean,
  close: () => void,
  ref: React.RefObject<HTMLElement | null>,
  trigger?: React.RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      close();
      trigger?.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close, ref, trigger]);
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform 180ms var(--ease-out)" }}>
      <path d="m2.5 4.5 3.5 3.5 3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const POPUP = "glass absolute z-40 p-2 shadow-[0_18px_50px_rgba(0,0,0,0.28)]";
const POPUP_STYLE: React.CSSProperties = {
  borderRadius: 22,
  // Opaque: the header is its own layer, so a blur behind the menu would not reach the tiles.
  background: "var(--surface)",
};

/** "Detaily" in the header: the detail pages in a small menu. */
function DetailMenu({ pathname }: { pathname: string }) {
  const context = useAccount();
  const details = visibleDetailNav(context?.dataAccount.has_samsung ?? false, context?.viewOnly ?? false);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const current = [...details, ...TILE_ONLY_NAV].find((item) => isActive(pathname, item.href));
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, ref, button);

  return (
    <div ref={ref} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
        className="pill"
        style={current ? { background: "var(--ink)", color: "var(--bg)" } : undefined}
      >
        {current ? current.label : "Detaily"}
        <Chevron open={open} />
      </button>
      {(
        <div id={id} className={`${POPUP} popup top-[52px] left-0 w-[290px]`} style={{ ...POPUP_STYLE, transformOrigin: "top left" }} data-open={open} inert={!open}>
          <ul>
            {details.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  aria-current={isActive(pathname, item.href) ? "page" : undefined}
                  className="row-link !m-0 flex flex-col !px-3.5 !py-2.5 aria-[current=page]:bg-track"
                >
                  <span className="text-[15px] font-semibold">{item.label}</span>
                  <span className="text-[12px] text-ink2">{item.note}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * Age of the data in the header. While a refresh runs, a thin arc turns around the dot;
 * the page itself stays as it is (it used to dim, every minute while the data was old).
 */
function SyncStatus({ dataset, now, failed, busy }: { dataset: Dataset; now: Date; failed: boolean; busy: boolean }) {
  const status = dataStatus(dataset, now, failed);
  const stale = status.warning;
  return (
    <div
      className="flex items-center gap-2"
      title={status.title}
    >
      <span aria-hidden="true" data-busy={busy} className="sync-dot size-1.5 rounded-full" style={{ background: stale ? "var(--warn)" : "var(--good)", transition: "background-color 300ms ease" }} />
      {busy && <span className="sr-only">Obnovujem dáta. </span>}
      <span>
        {stale ? "pozor · " : <span className="sr-only">Prepočítané </span>}
        {formatRelative(dataset.synced_at, now)}
      </span>
    </div>
  );
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const TAB_ICONS: Record<string, string> = {
  [ROUTES.overview]: "M4 19V10m5.3 9V5m5.4 14v-6M20 19V8",
  [ROUTES.calendar]: "M4 9h16M8 3v4m8-4v4M5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-12A1.5 1.5 0 0 1 5.5 5Z",
  [ROUTES.sleep]: "M19.5 14.2A7.8 7.8 0 0 1 9.8 4.5a7.8 7.8 0 1 0 9.7 9.7Z",
  [ROUTES.workouts]: "M3 12h4l2.5-6 4 12 2.5-6h5",
  [ROUTES.league]: "m4 8 4 4 4-7 4 7 4-4-1.6 9H5.6L4 8Zm2 12h12",
};

/** Phone navigation: four tabs and "Viac" with the rest and the logout. */
function TabBar({ pathname, league }: { pathname: string; league: boolean }) {
  const context = useAccount();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const id = useId();
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, ref, more);
  const tabs = phoneTabs(league);
  const extra = [...visibleDetailNav(context?.dataAccount.has_samsung ?? false, context?.viewOnly ?? false).filter((item) => !tabs.includes(item)), ...TILE_ONLY_NAV];
  const moreActive = extra.some((item) => isActive(pathname, item.href));

  const tab = (active: boolean) =>
    `flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${active ? "text-ink" : "text-ink2"}`;
  const icon = (path: string, active: boolean) => (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.2 : 1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );

  return (
    <nav
      ref={ref}
      aria-label="Hlavná navigácia"
      className="fixed inset-x-3 bottom-3 z-30 sm:hidden"
      style={{ marginBottom: "env(safe-area-inset-bottom)" }}
    >
      {(
        <div id={id} className={`${POPUP} popup popup-up right-0 bottom-[70px] left-0`} style={{ ...POPUP_STYLE, transformOrigin: "bottom right" }} data-open={open} inert={!open}>
          <ul className="grid grid-cols-2 gap-1">
            {extra.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  aria-current={isActive(pathname, item.href) ? "page" : undefined}
                  className="row-link !m-0 flex min-h-11 items-center !px-3.5 text-[15px] font-semibold aria-[current=page]:bg-track"
                >
                  {item.label}
                </Link>
              </li>
            ))}
            <li><Link href="/ucet" onClick={close} className="row-link !m-0 flex min-h-11 items-center !px-3.5 text-[15px] font-semibold">Nastavenia účtu</Link></li>
            <li><Link href="/nastavenia" onClick={close} className="row-link !m-0 flex min-h-11 items-center !px-3.5 text-[15px] font-semibold">Nastavenia</Link></li>
          </ul>
        </div>
      )}
      <div className="glass flex px-1" style={{ borderRadius: 24, background: "color-mix(in oklab, var(--surface) 88%, transparent)" }}>
        {tabs.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={tab(active)}>
              {icon(TAB_ICONS[item.href], active)}
              {item.label}
            </Link>
          );
        })}
        <button
          ref={more}
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((value) => !value)}
          className={tab(moreActive || open)}
        >
          {icon("M5 12h.01M12 12h.01M19 12h.01", moreActive || open)}
          Viac
        </button>
      </div>
    </nav>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const context = useAccount();
  const pathname = usePathname();
  const { dataset, error, isValidating } = useDataset();
  const league = useLeague().available === true;
  const now = useNow();
  const today = dataset ? todayIn(dataset.timezone, now) : null;

  return (
    <div className="relative min-h-dvh overflow-clip">
      <Glows mirrored={pathname.startsWith(ROUTES.calendar)} />
      <div className="relative mx-auto flex max-w-[1360px] flex-col gap-[18px] px-[clamp(16px,3vw,40px)] pt-5 pb-28 sm:pt-7 sm:pb-12">
        {/* Above the page: the header is its own layer (view transitions), so its menus must stack over the tiles. */}
        <header className="relative z-30 flex flex-wrap items-center justify-between gap-3 px-1 pb-2" style={{ viewTransitionName: "site-header" }}>
          <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
            <Link href="/" className="flex items-center gap-3 no-underline">
              <Mark />
              <span className="text-[19px] font-semibold tracking-[-0.01em]">Zdravie</span>
            </Link>
            <nav aria-label="Hlavná navigácia" className={`${context?.account.status === "pending" ? "hidden" : "hidden sm:flex"} gap-1.5`}>
              {PRIMARY_NAV.map((item) => (
                <Link key={item.href} href={item.href} aria-current={isActive(pathname, item.href) ? "page" : undefined} className="pill">
                  {item.label}
                </Link>
              ))}
              <DetailMenu pathname={pathname} />
              {/* Last, so nothing in the menu moves when the answer about the league arrives. */}
              {league && (
                <Link href={LEAGUE_NAV.href} aria-current={isActive(pathname, LEAGUE_NAV.href) ? "page" : undefined} className="pill">
                  {LEAGUE_NAV.label}
                </Link>
              )}
            </nav>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <div className="mono flex items-center gap-5 text-[12px] tracking-[0.04em] text-ink2 uppercase">
              {today && <div className="hidden md:block">{capitalize(formatDayLong(today).replace(/\s\d{4}$/, ""))}</div>}
              {dataset && <SyncStatus dataset={dataset} now={now} failed={Boolean(error)} busy={isValidating} />}
            </div>
            <div className="hidden sm:block">
              <ThemeToggle />
            </div>
            <div className="sm:hidden">
              <ThemeToggle compact />
            </div>
            <AccountMenu />
          </div>
        </header>

        {context?.viewOnly && <aside role="status" aria-label="Prezeranie cudzieho účtu" className="flex min-w-0 flex-col gap-3 rounded-2xl border border-warn bg-warn-bg p-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="break-words font-semibold">Prezeráš účet {accountName(context.dataAccount)}</p><p className="text-sm text-ink2">Iba na čítanie · zmeny a zápisy sú zamknuté.</p></div><ActionForm action={exitView} submit="Späť na môj účet" /></aside>}
        <main className="flex min-w-0 flex-col gap-[18px]">{children}</main>
      </div>
      {context?.account.status !== "pending" && <TabBar pathname={pathname} league={league} />}
    </div>
  );
}

function AccountMenu() {
  const context = useAccount();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, ref, button);
  if (!context) return null;
  return <div ref={ref} className="relative"><button ref={button} type="button" className="pill pill-outline max-w-[160px]" aria-expanded={open} aria-controls={id} onClick={() => setOpen((value) => !value)}><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="shrink-0"><circle cx="12" cy="8" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></svg><span className="truncate">{context.account.first_name}</span><span className="sr-only"> · Menu účtu</span></button>{<div id={id} className={`${POPUP} popup right-0 top-[52px] w-[min(290px,calc(100vw-32px))]`} style={{ ...POPUP_STYLE, transformOrigin: "top right" }} data-open={open} inert={!open}><p className="px-3.5 py-2 text-xs text-ink2">{context.account.role === "admin" ? "Administrátor" : "Používateľ"}</p><ul><li><Link className="row-link !m-0 block !px-3.5 !py-3 font-semibold" href="/ucet" onClick={close}>Nastavenia účtu</Link></li>{context.account.status === "active" && <li><Link className="row-link !m-0 block !px-3.5 !py-3 font-semibold" href="/nastavenia" onClick={close}>Nastavenia</Link></li>}{context.account.role === "admin" && context.account.status === "active" && !context.viewOnly && <><li><Link className="row-link !m-0 block !px-3.5 !py-3 font-semibold" href="/admin/ucty" onClick={close}>Prepnúť účet</Link></li><li><Link className="row-link !m-0 block !px-3.5 !py-3 font-semibold" href="/admin" onClick={close}>Admin panel</Link></li></>}<li><ActionForm action={logoutAccount} submit="Odhlásiť sa" /></li></ul></div>}</div>;
}

/** One skeleton tile: a label line, a large figure, a note, then a chart block. */
function SkeletonTile({ height, chart = true, className = "" }: { height: number; chart?: boolean; className?: string }) {
  return (
    <div className={`glass flex min-w-0 flex-col gap-3 p-6 ${className}`} style={{ borderRadius: 28, minHeight: height }}>
      <span className="skel h-3 w-28" />
      <span className="skel mt-2 h-12 w-3/5" style={{ borderRadius: 14 }} />
      <span className="skel h-3 w-2/5" />
      {chart && <span className="skel mt-auto h-24 w-full" style={{ borderRadius: 14 }} />}
    </div>
  );
}

/**
 * The page in outline while the data loads: tiles where tiles will be, so nothing jumps
 * and the wait reads as loading rather than as an empty page.
 */
function LoadingSkeleton({ overview }: { overview: boolean }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-[18px]">
      <span className="sr-only">Načítavam dáta…</span>
      {overview ? (
        <>
          <div className="grid gap-[18px] md:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)] xl:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)_minmax(0,1fr)]">
            <SkeletonTile height={460} />
            <div className="flex min-w-0 flex-col gap-[18px]">
              <SkeletonTile height={300} />
              <div className="grid grid-cols-3 gap-[18px]">
                <SkeletonTile height={142} chart={false} />
                <SkeletonTile height={142} chart={false} />
                <SkeletonTile height={142} chart={false} />
              </div>
            </div>
            <div className="hidden min-w-0 flex-col gap-[18px] xl:flex">
              <SkeletonTile height={240} />
              <SkeletonTile height={202} chart={false} />
            </div>
          </div>
          <SkeletonTile height={200} chart={false} />
        </>
      ) : (
        <>
          <div className="flex flex-col gap-3 px-1">
            <span className="skel h-3 w-32" />
            <span className="skel h-14 w-72 max-w-full" style={{ borderRadius: 16 }} />
            <span className="skel h-3 w-80 max-w-full" />
          </div>
          <div className="grid gap-[18px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
            <SkeletonTile height={380} />
            <SkeletonTile height={380} />
          </div>
          <SkeletonTile height={300} />
        </>
      )}
    </div>
  );
}

/**
 * Loads the data once for a page and covers the states around it: first load,
 * nothing to show, and a source that has gone quiet.
 */
export function WithData({ children }: { children: (dataset: Dataset, now: Date) => React.ReactNode }) {
  const { dataset, error } = useDataset();
  const now = useNow();
  const pathname = usePathname();
  // The content blurs into focus only when it replaces a skeleton, not on every visit.
  const [waited, setWaited] = useState(false);
  if (!dataset && !error && !waited) setWaited(true);

  if (!dataset) {
    if (error) {
      return (
        <EmptyState title="Dáta sú teraz nedostupné">
          Zdroj dát je vypnutý alebo sa k nemu nedá pripojiť. Stránka to skúsi znova sama.
        </EmptyState>
      );
    }
    return <LoadingSkeleton overview={pathname === ROUTES.overview} />;
  }
  if (dataset.days.length === 0) {
    return (
      <EmptyState title="Zatiaľ tu nič nie je">
        Program owi ešte nespočítal žiadny deň. Dáta sa objavia po prvej synchronizácii.
      </EmptyState>
    );
  }

  const status = dataStatus(dataset, now, Boolean(error));
  const stale = status.warning;
  return (
    <div className={`flex flex-col gap-[18px] ${waited ? "data-in" : ""}`}>
      {stale && (
        <p
          role="status"
          className="glass flex items-start gap-3 px-5 py-4 text-[14px]"
          style={{ borderRadius: 20, borderColor: "color-mix(in oklab, var(--warn) 55%, transparent)" }}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" className="mt-0.5 shrink-0" aria-hidden="true">
            <path d="M8 1.5 15 14H1L8 1.5Z" fill="var(--warn)" />
            <path d="M8 6v4m0 2v.5" stroke="var(--bg)" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          <span>
            <strong className="font-semibold">{status.title}</strong> {status.detail} Posledný prepočet{" "}
            {formatRelative(dataset.synced_at, now)}.
          </span>
        </p>
      )}
      {children(dataset, now)}
    </div>
  );
}
