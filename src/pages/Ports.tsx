import { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { openUrl, revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  AppWindow,
  ArrowDown,
  ArrowUp,
  ChevronRight,
  CircleQuestionMark,
  Container as ContainerIcon,
  Copy,
  Ellipsis,
  ExternalLink,
  FolderOpen,
  Loader2,
  Lock,
  Monitor,
  Pause,
  Play,
  Search,
  Server,
  Square,
  SquareTerminal,
  X,
  Zap,
} from "lucide-react";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Modal } from "../components/Modal";
import { RefreshButton } from "../components/RefreshButton";
import { useToast } from "../components/Toast";
import { ProgramMenu, type MenuItem } from "../components/ports/ProgramMenu";
import { ProgramDetails } from "../components/ports/ProgramDetails";
import { useRefreshOnFocus } from "../lib/focus";
import { handOff, usePersistedState } from "../lib/persist";
import {
  DEFAULT_COLLAPSED,
  SECTIONS,
  addressOf,
  browserUrl,
  firstDir,
  formatBytes,
  formatCpu,
  groupPrograms,
  machineWord,
  osName,
  portsText,
  programMatches,
  searchQuery,
  sectionTitle,
  sinceShort,
  sortPrograms,
  type Program,
  type SectionId,
  type SortKey,
  type SortState,
} from "../lib/portsModel";
import * as api from "../lib/api";

/** How often the list is read again while the page is on screen. */
const TICK_MS = 5000;

/** The columns, one template for the header and every row so they line up; fewer on narrower windows. */
const COLS =
  "grid grid-cols-[minmax(0,1fr)_8.75rem] md:grid-cols-[minmax(0,1fr)_8rem_8.75rem] lg:grid-cols-[minmax(0,1fr)_8rem_5rem_4rem_8.75rem] xl:grid-cols-[minmax(0,1fr)_8.5rem_4.5rem_5rem_4rem_6.5rem_8.75rem] gap-x-3 items-center";

type Confirm = { kind: "end"; p: Program; force: boolean } | { kind: "container"; p: Program; project: boolean };

const cleanErr = (e: unknown) => String(e).replace(/^(Error: )?Command execution error: /, "");

function KindIcon({ p }: { p: Program }) {
  const cls = "shrink-0";
  switch (p.first.kind) {
    case "container":
      return <ContainerIcon size={15} className={`${cls} text-sky-400`} aria-hidden="true" />;
    case "service":
      return <Server size={15} className={`${cls} text-amber-400/80`} aria-hidden="true" />;
    case "system":
      return <Monitor size={15} className={`${cls} text-zinc-500`} aria-hidden="true" />;
    case "gitswitch":
      return <SquareTerminal size={15} className={`${cls} text-emerald-400`} aria-hidden="true" />;
    case "unknown":
      return <CircleQuestionMark size={15} className={`${cls} text-zinc-500`} aria-hidden="true" />;
    default:
      return <AppWindow size={15} className={`${cls} text-emerald-400`} aria-hidden="true" />;
  }
}

/** The short word a row shows where its End task would be, when it has none. */
function lockedWord(p: Program, os: api.PortsReport["os"] | undefined): string {
  switch (p.first.kind) {
    case "gitswitch":
      return p.first.why_not?.includes("shell") ? "Terminal" : "GitSwitch";
    case "system":
      return osName(os);
    case "unknown":
      return "Hidden";
    default:
      return "Admin";
  }
}

/**
 * Every program listening on a port of this machine, as a task manager shows
 * them: one row per program with its ports, grouped into apps (which the
 * person can end), Docker containers, services (which need an administrator)
 * and the system's own parts; sortable by name, port, PID, memory, CPU or
 * start; searchable; each row opens to its ports and details, and has its
 * actions on a right-click or its ⋯ button.
 */
export function Ports() {
  const toast = useToast();
  const navigate = useNavigate();
  const [report, setReport] = useState<api.PortsReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [filter, setFilter] = usePersistedState<string>("ports.filter", "");
  // null: not chosen yet — decided from the first listing (on when any row
  // belongs to one of the person's repositories, else off).
  const [onlyMine, setOnlyMine] = usePersistedState<boolean | null>("ports.onlyMine", null);
  const [sort, setSort] = usePersistedState<SortState>("ports.sort", { key: "name", dir: "asc" });
  const [collapsed, setCollapsed] = usePersistedState<Record<SectionId, boolean>>("ports.collapsed", DEFAULT_COLLAPSED);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  /** The row (program key) or group (`s:<id>`) the keyboard is on. */
  const [navKey, setNavKey] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [menu, setMenu] = useState<{ key: string; x: number; y: number; alignRight?: boolean } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  /** Programs whose End task did not end them: Force end is offered. */
  const [failedKeys, setFailedKeys] = useState<Set<string>>(new Set());
  const runSeq = useRef(0);
  const inFlight = useRef(false);
  const grid = useRef<HTMLDivElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  /** Polling holds while paused, a menu is open or a question is asked: rows don't move under the pointer. */
  const holding = useRef(false);
  holding.current = paused || !!confirm || !!menu;

  // Opened from a repository's workspace line: "?clone=<folder>" becomes the
  // filter, once, and the address is left clean.
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const clone = params.get("clone");
    if (!clone) return;
    setFilter(clone);
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function load() {
    // One listing at a time: a slow answer skips ticks instead of stacking them.
    if (inFlight.current) return;
    const seq = ++runSeq.current;
    inFlight.current = true;
    setLoading(true);
    try {
      const r = await api.portsList();
      if (runSeq.current !== seq) return;
      setReport(r);
      setError(null);
      setUpdatedAt(new Date());
      if (onlyMine === null) setOnlyMine(r.rows.some((x) => x.clone !== null));
    } catch (e) {
      if (runSeq.current === seq) setError(cleanErr(e));
    } finally {
      inFlight.current = false;
      if (runSeq.current === seq) setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible" && !holding.current) void load();
    }, TICK_MS);
    return () => {
      window.clearInterval(id);
      runSeq.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useRefreshOnFocus(() => {
    if (!holding.current) void load();
  });

  const rows = report?.rows ?? [];
  const os = report?.os;
  const mac = machineWord(os);
  const programs = useMemo(() => groupPrograms(rows), [rows]);
  const anyMine = programs.some((p) => p.first.clone !== null);
  const mine = onlyMine === true;
  const searching = filter.trim() !== "";
  const visible = useMemo(() => programs.filter((p) => (!mine || p.first.clone !== null) && programMatches(p, filter)), [programs, mine, filter]);
  const bySection = useMemo(() => {
    const m = new Map<SectionId, Program[]>();
    for (const id of SECTIONS) m.set(id, sortPrograms(visible.filter((p) => p.section === id), sort));
    return m;
  }, [visible, sort]);
  const byKey = useMemo(() => new Map(programs.map((p) => [p.key, p])), [programs]);
  // A program gone from the list (a refresh by F5) takes its open menu with it,
  // or the updates would stay held for a menu nobody sees.
  useEffect(() => {
    if (menu && !byKey.has(menu.key)) setMenu(null);
  }, [menu, byKey]);
  const portCount = programs.reduce((n, p) => n + p.ports.length, 0);
  const endable = programs.filter((p) => p.section === "app" && p.first.killable).length;
  const isOpen = (id: SectionId) => searching || !collapsed[id];

  /** What the keyboard walks through, top to bottom: each shown group, then its rows when it is open. */
  const navOrder = useMemo(() => {
    const out: string[] = [];
    for (const id of SECTIONS) {
      const list = bySection.get(id) ?? [];
      if (!list.length) continue;
      out.push(`s:${id}`);
      if (searching || !collapsed[id]) out.push(...list.map((p) => p.key));
    }
    return out;
  }, [bySection, collapsed, searching]);
  const tabStop = navKey && navOrder.includes(navKey) ? navKey : (navOrder[0] ?? null);

  function focusNav(key: string | null | undefined) {
    if (!key) return;
    setNavKey(key);
    const el = grid.current?.querySelector<HTMLElement>(`[data-nav="${CSS.escape(key)}"]`);
    el?.focus();
    el?.scrollIntoView({ block: "nearest" });
  }

  function toggleExpanded(key: string, open?: boolean) {
    setExpanded((s) => {
      const n = new Set(s);
      const want = open ?? !n.has(key);
      if (want) n.add(key);
      else n.delete(key);
      return n;
    });
  }

  function toggleSection(id: SectionId, open?: boolean) {
    if (searching) return; // every group shows its matches while searching
    setCollapsed({ ...collapsed, [id]: open === undefined ? !collapsed[id] : !open });
  }

  function clickSort(key: SortKey) {
    setSort(sort.key === key ? { key, dir: sort.dir === "asc" ? "desc" : "asc" } : { key, dir: firstDir(key) });
  }

  // --- actions ------------------------------------------------------------

  const copy = useCallback(
    (text: string, what: string) => {
      navigator.clipboard
        .writeText(text)
        .then(() => toast.success(`${what} copied: ${text}`))
        .catch(() => toast.error("Could not copy to the clipboard"));
    },
    [toast],
  );

  const openInBrowser = useCallback(
    (url: string) => {
      openUrl(url).catch((e) => toast.error(`Could not open ${url}: ${cleanErr(e)}`));
    },
    [toast],
  );

  const reveal = useCallback(
    (path: string) => {
      revealItemInDir(path).catch((e) => toast.error(`Could not show ${path}: ${cleanErr(e)}`));
    },
    [toast],
  );

  function openRepo(path: string) {
    handOff("changes", path);
    navigate("/repo/changes");
  }

  function searchOnline(p: Program) {
    openInBrowser(`https://www.google.com/search?q=${encodeURIComponent(searchQuery(p, os))}`);
  }

  function askEnd(p: Program, force: boolean) {
    if (p.section !== "app" || !p.first.killable || p.first.pid === null) return;
    setMenu(null);
    setConfirm({ kind: "end", p, force });
  }

  async function runEnd(p: Program, force: boolean) {
    const pid = p.first.pid;
    if (pid === null) return;
    setBusyKey(p.key);
    setConfirm(null);
    try {
      const o = await api.portsKill(pid, force, p.first.name ?? "");
      if (o.ended) {
        toast.success(o.message);
        setFailedKeys((s) => {
          const n = new Set(s);
          n.delete(p.key);
          return n;
        });
      } else {
        toast.info(o.message);
        setFailedKeys((s) => new Set(s).add(p.key));
      }
    } catch (e) {
      toast.error(cleanErr(e));
    } finally {
      setBusyKey(null);
      void load();
    }
  }

  async function runContainerStop(p: Program, project: boolean) {
    const c = p.first.container;
    if (!c) return;
    setBusyKey(p.key);
    setConfirm(null);
    try {
      const o = await api.portsContainerStop(c.id, project ? c.project : null);
      toast.success(o.message);
    } catch (e) {
      toast.error(cleanErr(e));
    } finally {
      setBusyKey(null);
      void load();
    }
  }

  function menuItems(p: Program): MenuItem[] {
    const f = p.first;
    const items: MenuItem[] = [];
    const canEnd = p.section === "app" && f.killable && f.pid !== null;
    if (canEnd) {
      items.push({ key: "end", label: "End task…", icon: <Square size={13} />, danger: true, run: () => askEnd(p, false) });
      if (failedKeys.has(p.key)) items.push({ key: "force", label: "Force end…", icon: <Zap size={13} />, danger: true, run: () => askEnd(p, true) });
    } else if (f.container) {
      items.push({ key: "stop-c", label: "Stop container…", icon: <ContainerIcon size={13} />, run: () => setConfirm({ kind: "container", p, project: false }) });
      if (f.container.project) items.push({ key: "stop-p", label: `Stop project ${f.container.project}…`, run: () => setConfirm({ kind: "container", p, project: true }) });
    } else {
      items.push({ key: "end", label: "End task…", icon: <Lock size={13} />, why: f.why_not ?? "GitSwitch can't end this one.", run: () => undefined });
    }
    items.push("separator");
    const tcp = p.ports.filter((v) => v.proto === "tcp").slice(0, 3);
    for (const v of tcp) items.push({ key: `open-${v.port}`, label: `Open ${addressOf(v)} in browser`, icon: <ExternalLink size={13} />, run: () => openInBrowser(browserUrl(v)) });
    if (p.ports[0]) items.push({ key: "copy-addr", label: `Copy ${addressOf(p.ports[0])}`, icon: <Copy size={13} />, run: () => copy(addressOf(p.ports[0]), "Address") });
    if (f.pid !== null) items.push({ key: "copy-pid", label: `Copy PID ${f.pid}`, icon: <Copy size={13} />, run: () => copy(String(f.pid), "PID") });
    if (f.admin_hint) items.push({ key: "copy-cmd", label: f.admin_hint.action === "identify" ? "Copy the command that finds it" : "Copy the administrator command", icon: <Copy size={13} />, run: () => copy(f.admin_hint!.command, "Command") });
    items.push("separator");
    const svcs = f.services ?? [];
    const exe = f.exe ?? (svcs.length === 1 ? svcs[0].exe : null);
    if (exe) items.push({ key: "reveal", label: "Show program file", icon: <FolderOpen size={13} />, run: () => reveal(exe) });
    const dir = f.container?.working_dir ?? f.cwd;
    if (dir) items.push({ key: "reveal-dir", label: "Show its folder", icon: <FolderOpen size={13} />, run: () => reveal(dir) });
    if (f.clone) items.push({ key: "repo", label: `Open ${f.clone.name} in GitSwitch`, icon: <ExternalLink size={13} />, run: () => openRepo(f.clone!.path) });
    if (f.pid !== null && !f.container) items.push({ key: "search", label: "Search online", icon: <Search size={13} />, run: () => searchOnline(p) });
    // No two separators in a row, none at the ends.
    return items.filter((it, i, all) => it !== "separator" || (i > 0 && i < all.length - 1 && all[i - 1] !== "separator"));
  }

  function openMenuAt(p: Program, e: { clientX: number; clientY: number } | HTMLElement) {
    setNavKey(p.key);
    if (e instanceof HTMLElement) {
      const r = e.getBoundingClientRect();
      setMenu({ key: p.key, x: r.right, y: r.bottom + 4, alignRight: true });
    } else {
      setMenu({ key: p.key, x: e.clientX, y: e.clientY });
    }
  }

  function closeMenu(how: "pick" | "escape" | "away") {
    const key = menu?.key;
    setMenu(null);
    // Escape goes back to the row it came from; a pick leaves the focus to what it opened.
    if (how === "escape" && key) window.setTimeout(() => focusNav(key), 0);
  }

  // --- keyboard -----------------------------------------------------------

  function onGridKey(e: ReactKeyboardEvent<HTMLDivElement>) {
    const target = (e.target as HTMLElement).closest<HTMLElement>("[data-nav]");
    if (!target || menu) return;
    const key = target.dataset.nav!;
    const at = navOrder.indexOf(key);
    const section = key.startsWith("s:") ? (key.slice(2) as SectionId) : null;
    const p = section ? null : byKey.get(key);
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        focusNav(navOrder[Math.min(navOrder.length - 1, at + 1)]);
        return;
      case "ArrowUp":
        e.preventDefault();
        focusNav(navOrder[Math.max(0, at - 1)]);
        return;
      case "Home":
        e.preventDefault();
        focusNav(navOrder[0]);
        return;
      case "End":
        e.preventDefault();
        focusNav(navOrder[navOrder.length - 1]);
        return;
      case "ArrowRight":
        e.preventDefault();
        if (section) toggleSection(section, true);
        else if (p) toggleExpanded(p.key, true);
        return;
      case "ArrowLeft":
        e.preventDefault();
        if (section) toggleSection(section, false);
        else if (p && expanded.has(p.key)) toggleExpanded(p.key, false);
        else if (p) focusNav(`s:${p.section}`);
        return;
      case "Enter":
      case " ":
        if (p) {
          e.preventDefault();
          toggleExpanded(p.key);
        }
        return;
      case "Delete":
        if (p) {
          e.preventDefault();
          askEnd(p, false);
        }
        return;
      case "ContextMenu":
        if (p) {
          e.preventDefault();
          openMenuAt(p, target.querySelector<HTMLElement>("[data-more]") ?? target);
        }
        return;
      case "F10":
        if (p && e.shiftKey) {
          e.preventDefault();
          openMenuAt(p, target.querySelector<HTMLElement>("[data-more]") ?? target);
        }
        return;
    }
  }

  // Ctrl+F searches and F5 reads the list again — on this page, not the webview's reload.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (confirm) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        searchBox.current?.focus();
        searchBox.current?.select();
      } else if (e.key === "F5" && !e.ctrlKey) {
        e.preventDefault();
        void load();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirm]);

  // --- drawing ------------------------------------------------------------

  const menuProgram = menu ? byKey.get(menu.key) : undefined;
  const endP = confirm?.kind === "end" ? confirm.p : null;
  const contP = confirm?.kind === "container" ? confirm.p : null;

  function header(label: string, key: SortKey | null, cls = "", align: "left" | "right" = "left") {
    const active = key !== null && sort.key === key;
    const ariaSort = active ? (sort.dir === "asc" ? "ascending" : "descending") : key ? "none" : undefined;
    return (
      <div role="columnheader" aria-sort={ariaSort} className={`${cls} ${align === "right" ? "text-right" : ""}`}>
        {key ? (
          <button
            type="button"
            onClick={() => clickSort(key)}
            title={`Sort by ${label.toLowerCase()}`}
            className={`inline-flex items-center gap-1 rounded px-1 -mx-1 cursor-pointer hover:text-zinc-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${active ? "text-zinc-200" : ""}`}
          >
            {label}
            {active && (sort.dir === "asc" ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
          </button>
        ) : (
          label
        )}
      </div>
    );
  }

  function programRow(p: Program) {
    const f = p.first;
    const open = expanded.has(p.key);
    const busy = busyKey === p.key;
    const failed = failedKeys.has(p.key);
    const canEnd = p.section === "app" && f.killable && f.pid !== null;
    const started = sinceShort(f.started_at);
    const chips = p.ports.slice(0, 2);
    const more = p.ports.length - chips.length;
    return (
      <div key={p.key} role="none" className={open ? "bg-zinc-900/50" : ""}>
        <div
          role="row"
          aria-level={2}
          aria-expanded={open}
          aria-selected={navKey === p.key}
          aria-label={`${p.title}, ${portsText(p.ports)}`}
          data-nav={p.key}
          data-program={p.key}
          tabIndex={tabStop === p.key ? 0 : -1}
          onFocus={() => setNavKey(p.key)}
          onClick={() => {
            setNavKey(p.key);
            toggleExpanded(p.key);
          }}
          onContextMenu={(e: ReactMouseEvent) => {
            e.preventDefault();
            openMenuAt(p, { clientX: e.clientX, clientY: e.clientY });
          }}
          className={`${COLS} scroll-mt-9 px-3 py-1.5 text-sm cursor-default select-none border-t border-zinc-800/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500/60 ${
            navKey === p.key ? "bg-zinc-700/30" : "hover:bg-zinc-800/50"
          }`}
        >
          <div role="gridcell" className="min-w-0 flex items-center gap-2">
            <ChevronRight size={14} aria-hidden="true" className={`shrink-0 text-zinc-500 transition-transform ${open ? "rotate-90" : ""}`} />
            <KindIcon p={p} />
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="truncate text-zinc-100" title={f.exe ?? p.title}>
                  {p.title}
                </span>
                {p.subtitle && <span className="hidden md:inline truncate text-xs text-zinc-500">{p.subtitle}</span>}
                {f.clone && (
                  <span
                    className="shrink-0 rounded-md border border-emerald-500/30 bg-emerald-500/15 px-1.5 py-px text-[11px] text-emerald-300"
                    title={f.copy ? `The other ${f.copy.of === 2 ? "copy" : "copies"} of this project: ${f.copy.others.join(", ")}` : f.clone.path}
                  >
                    {f.clone.name}
                    {f.copy ? ` · copy ${f.copy.rank} of ${f.copy.of}` : ""}
                  </span>
                )}
                {f.ours && <span className="shrink-0 text-[11px] text-emerald-400/80">GitSwitch terminal</span>}
              </div>
              <p className="md:hidden truncate text-xs text-zinc-500">{p.guess ? `Port ${f.port} — usually ${p.guess}` : portsText(p.ports)}</p>
            </div>
          </div>
          <div role="gridcell" className="hidden md:flex items-center gap-1 min-w-0" title={portsText(p.ports, 99)}>
            {chips.map((v) => (
              <span
                key={`${v.proto}:${v.port}`}
                className={`shrink-0 rounded px-1.5 py-px font-mono text-[11px] ${v.proto === "udp" ? "bg-zinc-800 text-zinc-400" : "bg-zinc-700/70 text-zinc-100"}`}
              >
                {v.port}
                {v.proto === "udp" && <span className="text-zinc-500"> udp</span>}
              </span>
            ))}
            {more > 0 && <span className="shrink-0 text-[11px] text-zinc-500">+{more}</span>}
          </div>
          <div role="gridcell" className="hidden xl:block text-right font-mono text-xs text-zinc-400">
            {f.pid ?? "—"}
          </div>
          <div role="gridcell" className="hidden lg:block text-right tabular-nums text-xs text-zinc-300">
            {formatBytes(f.memory)}
          </div>
          <div role="gridcell" className="hidden lg:block text-right tabular-nums text-xs text-zinc-300">
            {formatCpu(f.cpu)}
          </div>
          <div role="gridcell" className="hidden xl:block truncate text-xs text-zinc-400" title={f.started_at ?? undefined}>
            {started ?? "—"}
          </div>
          <div role="gridcell" className="flex items-center justify-end gap-1">
            {canEnd ? (
              <button
                type="button"
                disabled={busy}
                onClick={(e) => {
                  e.stopPropagation();
                  askEnd(p, failed);
                }}
                title={failed ? "It ignored End task: end it at once" : `End ${p.title}`}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-700 px-2 py-0.5 text-xs text-zinc-200 hover:border-red-500/60 hover:bg-red-500/10 hover:text-red-200 disabled:opacity-50 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60"
              >
                {busy ? <Loader2 size={12} className="animate-spin" /> : failed ? <Zap size={12} /> : <Square size={11} />}
                {failed ? "Force end" : "End task"}
              </button>
            ) : f.container ? (
              <button
                type="button"
                disabled={busy}
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirm({ kind: "container", p, project: false });
                }}
                title={`Stop container ${f.container.name}`}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-700 px-2 py-0.5 text-xs text-zinc-200 hover:border-sky-500/60 hover:bg-sky-500/10 disabled:opacity-50 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60"
              >
                {busy ? <Loader2 size={12} className="animate-spin" /> : <ContainerIcon size={12} />}
                Stop
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500" title={f.why_not ?? undefined}>
                <Lock size={11} aria-hidden="true" />
                {lockedWord(p, os)}
              </span>
            )}
            <button
              type="button"
              data-more
              aria-haspopup="menu"
              aria-expanded={menu?.key === p.key}
              aria-label={`More actions for ${p.title}`}
              title="More actions"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                if (menu?.key === p.key) setMenu(null);
                else openMenuAt(p, e.currentTarget);
              }}
              className="rounded-md p-1 text-zinc-500 hover:bg-zinc-700/60 hover:text-zinc-200 cursor-pointer"
            >
              <Ellipsis size={14} />
            </button>
          </div>
        </div>
        {open && (
          <div role="row" aria-level={3} className="px-3 pb-3 pt-1 pl-10">
            <div role="gridcell">
              <ProgramDetails
                p={p}
                os={os}
                busy={busy}
                failed={failed}
                act={{
                  end: (force) => askEnd(p, force),
                  stopContainer: (project) => setConfirm({ kind: "container", p, project }),
                  copy,
                  open: openInBrowser,
                  reveal,
                  openRepo,
                  search: () => searchOnline(p),
                }}
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  const shownCount = visible.length;
  const emptyMine = report && programs.length > 0 && shownCount === 0 && mine && !searching;

  return (
    <div className="flex flex-col gap-4 lg:h-[calc(100vh_-_3rem_-_var(--gs-covered,0px))] lg:min-h-[28rem]">
      <div className="shrink-0 flex items-start justify-between gap-4 flex-wrap">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-zinc-100">Ports</h1>
          <p className="text-sm text-zinc-400 mt-1">
            {report
              ? `${programs.length} ${programs.length === 1 ? "program is" : "programs are"} using ${portCount} ${portCount === 1 ? "port" : "ports"} on this ${mac}` +
                (endable ? ` · you can end ${endable}` : "")
              : `Every program listening on a port of this ${mac}.`}
            {updatedAt && (
              <span className="text-zinc-500">
                {" "}
                · {paused ? "paused" : `updated ${updatedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`}
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            aria-pressed={paused}
            onClick={() => {
              const next = !paused;
              setPaused(next);
              if (!next) void load();
            }}
            title={paused ? "Update the list every 5 seconds again" : "Stop updating the list, so rows stay still while you read"}
          >
            {paused ? <Play size={14} /> : <Pause size={14} />}
            {paused ? "Resume" : "Pause"}
          </Button>
          <RefreshButton onClick={() => void load()} busy={loading} title="Read the ports again (F5)" />
        </div>
      </div>

      <div className="shrink-0 flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[12rem]">
          <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            ref={searchBox}
            aria-label="Search ports"
            placeholder="Search a port, program, PID or folder  (Ctrl+F)"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && filter) {
                e.preventDefault();
                setFilter("");
              } else if (e.key === "ArrowDown" && navOrder.length) {
                e.preventDefault();
                focusNav(navOrder.find((k) => !k.startsWith("s:")) ?? navOrder[0]);
              }
            }}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-800 py-2 pl-9 pr-9 text-sm text-zinc-100 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
          />
          {filter && (
            <button
              type="button"
              aria-label="Clear the search"
              onClick={() => {
                setFilter("");
                searchBox.current?.focus();
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-500 hover:text-zinc-200 cursor-pointer"
            >
              <X size={14} />
            </button>
          )}
        </div>
        {(anyMine || mine) && (
          <button
            type="button"
            aria-pressed={mine}
            onClick={() => setOnlyMine(!mine)}
            className={`rounded-lg border px-3 py-2 text-xs cursor-pointer ${
              mine ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300" : "border-zinc-700 text-zinc-300 hover:bg-zinc-800"
            }`}
            title="Show only what runs from your repositories' folders"
          >
            Only my repositories
          </button>
        )}
        {report && (searching || mine) && (
          <span className="text-xs text-zinc-500">
            {shownCount} of {programs.length} programs
          </span>
        )}
      </div>

      {error && (
        <Card className="shrink-0">
          <p className="text-sm text-red-300 break-words">{error}</p>
          <Button size="sm" variant="secondary" className="mt-2" onClick={() => void load()}>
            Retry
          </Button>
        </Card>
      )}

      {!report && !error && (
        <Card className="shrink-0">
          <p className="flex items-center gap-2 text-sm text-zinc-400">
            <Loader2 size={14} className="animate-spin" /> Reading the ports…
          </p>
        </Card>
      )}

      {report && programs.length === 0 && (
        <Card className="shrink-0">
          <p className="text-sm text-zinc-400">Nothing is listening on this {mac}.</p>
        </Card>
      )}
      {emptyMine && (
        <Card className="shrink-0">
          <p className="text-sm text-zinc-400">Nothing is listening from your repositories' folders.</p>
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => setOnlyMine(false)}>
            Show every program on this {mac} →
          </Button>
        </Card>
      )}
      {report && programs.length > 0 && shownCount === 0 && searching && (
        <Card className="shrink-0">
          <p className="text-sm text-zinc-400">No program, port or folder matches "{filter}".</p>
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => setFilter("")}>
            Clear the search
          </Button>
        </Card>
      )}

      {shownCount > 0 && (
        <div
          ref={grid}
          role="treegrid"
          aria-label="Programs listening on ports"
          aria-rowcount={-1}
          onKeyDown={onGridKey}
          className="rounded-xl border border-zinc-700/50 bg-zinc-800/30 lg:flex-1 lg:min-h-0 lg:overflow-y-auto"
        >
          <div role="row" className={`${COLS} sticky top-0 z-10 rounded-t-xl border-b border-zinc-700/60 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-500`}>
            {header("Name", "name", "pl-11")}
            {header("Ports", "port", "hidden md:block")}
            {header("PID", "pid", "hidden xl:block", "right")}
            {header("Memory", "memory", "hidden lg:block", "right")}
            {header("CPU", "cpu", "hidden lg:block", "right")}
            {header("Started", "started", "hidden xl:block")}
            <div role="columnheader" className="text-right">
              Action
            </div>
          </div>
          {SECTIONS.map((id) => {
            const list = bySection.get(id) ?? [];
            if (!list.length) return null;
            const open = isOpen(id);
            const t = sectionTitle(id, os);
            const sk = `s:${id}`;
            return (
              <div key={id} role="rowgroup">
                <div role="row" aria-level={1} aria-expanded={open}>
                  <button
                    type="button"
                    role="gridcell"
                    data-nav={sk}
                    tabIndex={tabStop === sk ? 0 : -1}
                    onFocus={() => setNavKey(sk)}
                    onClick={() => toggleSection(id)}
                    aria-label={`${t.title}, ${list.length} ${list.length === 1 ? "program" : "programs"}, ${open ? "open" : "folded"}`}
                    className={`scroll-mt-9 flex w-full items-center gap-2 border-t border-zinc-700/60 bg-zinc-800/60 px-3 py-1.5 text-left text-xs cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500/60 ${
                      navKey === sk ? "bg-zinc-700/40" : "hover:bg-zinc-800"
                    }`}
                  >
                    <ChevronRight size={14} aria-hidden="true" className={`text-zinc-400 transition-transform ${open ? "rotate-90" : ""}`} />
                    <span className="font-semibold text-zinc-200">
                      {t.title} ({list.length})
                    </span>
                    <span className="text-zinc-500">— {t.hint}</span>
                  </button>
                </div>
                {open && list.map((p) => programRow(p))}
              </div>
            );
          })}
        </div>
      )}

      {report && report.notes.length > 0 && (
        <ul className="shrink-0 space-y-0.5 text-xs text-zinc-500">
          {report.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      {menu && menuProgram && <ProgramMenu at={menu} label={`Actions for ${menuProgram.title}`} items={menuItems(menuProgram)} onClose={closeMenu} />}

      <Modal open={!!endP} onClose={() => setConfirm(null)} title={endP ? `${confirm?.kind === "end" && confirm.force ? "Force end" : "End"} ${endP.title}?` : ""}>
        {endP && confirm?.kind === "end" && (
          <div className="space-y-3">
            <p className="text-sm text-zinc-300">
              {endP.title}
              {endP.subtitle ? ` (${endP.subtitle})` : ""}, PID {endP.first.pid}, is listening on {endP.ports.length === 1 ? "port" : "ports"} {portsText(endP.ports, 6)}.
            </p>
            <p className="text-sm text-zinc-400">
              {endP.first.clone
                ? `It was started from ${endP.first.clone.name}.`
                : endP.first.cwd
                  ? `It runs in ${endP.first.cwd}.`
                  : `Ending it frees ${endP.ports.length === 1 ? "that port" : "those ports"}.`}
            </p>
            {confirm.force ? (
              <p className="text-sm text-amber-300/90">
                Force end stops it at once (SIGKILL on macOS and Linux, taskkill /F on Windows): whatever it had not saved is lost.
              </p>
            ) : (
              <p className="text-sm text-zinc-400">It is asked to close; anything it has not saved may be lost.</p>
            )}
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
              <Button size="sm" variant="danger" onClick={() => void runEnd(endP, confirm.force)}>
                {confirm.force ? "Force end" : "End task"}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!contP}
        onClose={() => setConfirm(null)}
        title={contP && confirm?.kind === "container" ? (confirm.project ? `Stop project ${contP.first.container?.project}?` : `Stop container ${contP.first.container?.name}?`) : ""}
      >
        {contP && confirm?.kind === "container" && contP.first.container && (
          <div className="space-y-3">
            <p className="text-sm text-zinc-300">
              {confirm.project
                ? `Stop every container of Compose project ${contP.first.container.project}?`
                : `Stop container ${contP.first.container.name}${contP.first.container.project ? ` (project ${contP.first.container.project})` : ""}? Its published ${contP.ports.length === 1 ? "port" : "ports"} ${portsText(contP.ports, 6)} will close.`}
            </p>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
              <Button size="sm" variant="danger" onClick={() => void runContainerStop(contP, confirm.project)}>
                {confirm.project ? "Stop project" : "Stop container"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
