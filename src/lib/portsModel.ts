/**
 * The Ports page's model: the backend lists one row per listening port; the
 * page shows one row per program, as a task manager does — its ports
 * together, in groups (apps, containers, services, the system), sortable, and
 * named the way people know them. Pure functions, so the harness can prove them.
 */
import type { Listener, PortsReport } from "./api";

export type Os = PortsReport["os"];
export type SectionId = "app" | "container" | "service" | "system";
export type SortKey = "name" | "port" | "pid" | "memory" | "cpu" | "started";
export interface SortState {
  key: SortKey;
  dir: "asc" | "desc";
}

export const SECTIONS: SectionId[] = ["app", "container", "service", "system"];

/** Groups open the first time the page is seen: the system's own parts start folded, as in Task Manager. */
export const DEFAULT_COLLAPSED: Record<SectionId, boolean> = { app: false, container: false, service: false, system: true };

export function osName(os: Os | undefined): string {
  return os === "macos" ? "macOS" : os === "windows" ? "Windows" : os === "linux" ? "Linux" : "the system";
}

export function machineWord(os: Os | undefined): string {
  return os === "macos" ? "Mac" : os === "windows" ? "PC" : "computer";
}

export function sectionTitle(id: SectionId, os: Os | undefined): { title: string; hint: string } {
  switch (id) {
    case "app":
      return { title: "Apps", hint: "you can end these" };
    case "container":
      return { title: "Docker containers", hint: "stopped through Docker" };
    case "service":
      return os === "windows"
        ? { title: "Services", hint: "ending them needs an administrator" }
        : { title: "Services and other users' programs", hint: "ending them needs an administrator" };
    case "system":
      return { title: osName(os), hint: "part of the system, not to be ended" };
  }
}

/** One listening port of a program, as the page shows it. */
export interface PortView {
  key: string;
  proto: "tcp" | "udp";
  port: number;
  scope: Listener["scope"];
  addresses: string[];
  /** The port inside the container, for a port Docker publishes. */
  containerPort: number | null;
}

/** One program: a process (or a container) with every port it listens on. */
export interface Program {
  key: string;
  section: SectionId;
  /** The first row: what is known about the process is the same in all of them. */
  first: Listener;
  rows: Listener[];
  ports: PortView[];
  /** The name people know it by. */
  title: string;
  /** Its file name (or container project), when the title is something else. */
  subtitle: string | null;
  /** A tip for a program people often trip over (macOS's AirPlay Receiver on 5000). */
  tip: string | null;
  /** What it is usually, for a port the OS names no program for. */
  guess: string | null;
}

/** A program's identity across refreshes: the container, the process, or the lone socket. */
export function programKey(r: Listener): string {
  if (r.container) return `c:${r.container.id}`;
  if (r.pid !== null) return `p:${r.pid}`;
  return `k:${r.key}`;
}

export function sectionOf(r: Pick<Listener, "kind" | "container" | "killable">): SectionId {
  // A listing without kinds (an older backend) is grouped by what it does say.
  if (!r.kind) return r.container ? "container" : r.killable ? "app" : "service";
  switch (r.kind) {
    case "app":
    case "gitswitch":
      return "app";
    case "container":
      return "container";
    case "system":
      return "system";
    default:
      // "service", "unknown"
      return "service";
  }
}

interface Known {
  title: string;
  tip?: string;
}

/** Programs people meet on a port list, by process name (lowercase, without .exe). */
const KNOWN: Record<string, Known> = {
  // Windows
  system: { title: "Windows (kernel)", tip: "Windows itself: file and printer sharing (ports 139 and 445), network discovery and other built-in services." },
  svchost: { title: "Service host" },
  lsass: { title: "Windows sign-in security (LSASS)" },
  wininit: { title: "Windows start-up" },
  services: { title: "Windows service manager" },
  spoolsv: { title: "Print spooler" },
  csrss: { title: "Windows client/server runtime" },
  winlogon: { title: "Windows sign-in" },
  msedgewebview2: { title: "Microsoft Edge WebView2" },
  // Servers and databases
  httpd: { title: "Apache web server" },
  apache2: { title: "Apache web server" },
  nginx: { title: "Nginx web server" },
  caddy: { title: "Caddy web server" },
  postgres: { title: "PostgreSQL database" },
  mysqld: { title: "MySQL database" },
  mariadbd: { title: "MariaDB database" },
  mongod: { title: "MongoDB database" },
  "redis-server": { title: "Redis" },
  memcached: { title: "Memcached" },
  sqlservr: { title: "SQL Server" },
  "rabbitmq-server": { title: "RabbitMQ" },
  sshd: { title: "SSH server" },
  ollama: { title: "Ollama" },
  // Runtimes a dev server runs in
  node: { title: "Node.js" },
  deno: { title: "Deno" },
  bun: { title: "Bun" },
  python: { title: "Python" },
  python3: { title: "Python" },
  pythonw: { title: "Python" },
  java: { title: "Java" },
  javaw: { title: "Java" },
  php: { title: "PHP" },
  "php-fpm": { title: "PHP" },
  ruby: { title: "Ruby" },
  dotnet: { title: ".NET" },
  code: { title: "Visual Studio Code" },
  cloudflared: { title: "Cloudflare Tunnel" },
  // Docker
  "com.docker.backend": { title: "Docker Desktop" },
  "com.docker.vpnkit": { title: "Docker Desktop" },
  vpnkit: { title: "Docker Desktop" },
  "docker-proxy": { title: "Docker" },
  dockerd: { title: "Docker" },
  // macOS
  controlcenter: {
    title: "AirPlay Receiver (Control Center)",
    tip: "macOS's AirPlay Receiver listens on ports 5000 and 7000. To free them: System Settings → General → AirDrop & Handoff → turn off AirPlay Receiver.",
  },
  rapportd: { title: "Continuity (Handoff, Universal Clipboard)" },
  sharingd: { title: "Sharing (AirDrop)" },
  mdnsresponder: { title: "Bonjour (finds devices on your network)" },
  launchd: { title: "macOS service launcher" },
  // Linux
  "systemd-resolve": { title: "DNS resolver (systemd-resolved)" },
  "systemd-resolved": { title: "DNS resolver (systemd-resolved)" },
  cupsd: { title: "Printing (CUPS)" },
  "avahi-daemon": { title: "Bonjour / mDNS (Avahi)" },
  dnsmasq: { title: "DNS and DHCP (dnsmasq)" },
};

/** What a well-known port usually is — for a port whose program the OS won't name. */
const PORT_HINTS: Record<number, string> = {
  22: "SSH",
  25: "mail (SMTP)",
  53: "DNS",
  80: "a web server (HTTP)",
  110: "mail (POP3)",
  135: "Windows RPC",
  137: "Windows file sharing (NetBIOS)",
  138: "Windows file sharing (NetBIOS)",
  139: "Windows file sharing (NetBIOS)",
  143: "mail (IMAP)",
  443: "a web server (HTTPS)",
  445: "Windows file sharing (SMB)",
  631: "printing (CUPS)",
  1433: "SQL Server",
  1900: "network discovery (SSDP)",
  3000: "a dev server",
  3306: "MySQL",
  3389: "Remote Desktop",
  4200: "an Angular dev server",
  5000: "a dev server — or AirPlay on a Mac",
  5173: "a Vite dev server",
  5353: "Bonjour / mDNS",
  5355: "name lookup (LLMNR)",
  5432: "PostgreSQL",
  5672: "RabbitMQ",
  6379: "Redis",
  7000: "AirPlay on a Mac",
  8000: "a dev server",
  8080: "a web server",
  8443: "a web server (HTTPS)",
  9200: "Elasticsearch",
  11211: "Memcached",
  11434: "Ollama",
  27017: "MongoDB",
};

export function portHint(port: number): string | null {
  return PORT_HINTS[port] ?? null;
}

function bare(name: string): string {
  return name.trim().replace(/\.exe$/i, "").toLowerCase();
}

/** Letters and digits only: "Visual Studio Code" and "visualstudiocode" say the same. */
function squash(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** The name a program is shown by, the file name beside it, and a tip when there is one. */
export function nameOf(first: Listener): { title: string; subtitle: string | null; tip: string | null; guess: string | null } {
  if (first.container) {
    const c = first.container;
    const where = [c.project, c.service].filter(Boolean).join(" · ");
    return { title: c.name, subtitle: where || null, tip: null, guess: null };
  }
  if (first.pid === null) {
    const guess = portHint(first.port);
    return { title: "Unknown program", subtitle: "another user's", tip: null, guess };
  }
  const name = first.name?.trim() || "unknown";
  const known = KNOWN[bare(name)];
  const svcs = first.services ?? [];
  // A Windows service host is known by what it hosts, as Task Manager shows it.
  if (bare(name) === "svchost" && svcs.length > 0) {
    const more = svcs.length > 1 ? ` + ${svcs.length - 1} more` : "";
    return { title: `Service host: ${svcs[0].display}${more}`, subtitle: name, tip: null, guess: null };
  }
  const desc = first.description?.trim();
  if (desc && squash(desc) !== squash(name)) return { title: desc, subtitle: name, tip: known?.tip ?? null, guess: null };
  if (known && squash(known.title) !== squash(name)) return { title: known.title, subtitle: name, tip: known.tip ?? null, guess: null };
  return { title: name, subtitle: null, tip: known?.tip ?? null, guess: null };
}

function portOrder(a: PortView, b: PortView): number {
  if (a.proto !== b.proto) return a.proto === "tcp" ? -1 : 1;
  return a.port - b.port;
}

/** Rows (one per port) → programs (one per process or container), in the backend's order. */
export function groupPrograms(rows: Listener[]): Program[] {
  const byKey = new Map<string, Listener[]>();
  for (const r of rows) {
    const k = programKey(r);
    const list = byKey.get(k);
    if (list) list.push(r);
    else byKey.set(k, [r]);
  }
  const out: Program[] = [];
  for (const [key, list] of byKey) {
    const first = list[0];
    const seen = new Set<string>();
    const ports: PortView[] = [];
    for (const r of list) {
      const id = `${r.proto}:${r.port}`;
      if (seen.has(id)) continue;
      seen.add(id);
      ports.push({ key: r.key, proto: r.proto, port: r.port, scope: r.scope, addresses: r.addresses, containerPort: r.container?.container_port ?? null });
    }
    ports.sort(portOrder);
    const { title, subtitle, tip, guess } = nameOf(first);
    out.push({ key, section: sectionOf(first), first, rows: list, ports, title, subtitle, tip, guess });
  }
  return out;
}

/** Everything a search may match: names, numbers, folders, services, containers. */
export function programMatches(p: Program, needle: string): boolean {
  const n = needle.trim().toLowerCase();
  if (!n) return true;
  const f = p.first;
  const hay: (string | null | undefined)[] = [
    p.title,
    p.subtitle,
    f.name,
    f.description,
    f.publisher,
    f.pid !== null ? String(f.pid) : null,
    f.exe,
    f.cwd,
    f.user,
    f.clone?.name,
    f.clone?.path,
    f.clone?.profile_name,
    f.container?.name,
    f.container?.project,
    f.container?.service,
    p.guess,
    ...(f.services ?? []).flatMap((s) => [s.name, s.display]),
    ...p.ports.flatMap((x) => [String(x.port), `${x.proto} ${x.port}`, `:${x.port}`]),
  ];
  return hay.some((h) => !!h && h.toLowerCase().includes(n));
}

function lowestPort(p: Program): number {
  return p.ports.reduce((m, x) => Math.min(m, x.port), Number.POSITIVE_INFINITY);
}

/** The value a column sorts by; null sorts last whichever the direction. */
function sortValue(p: Program, key: SortKey): string | number | null {
  switch (key) {
    case "name":
      return p.title.toLowerCase();
    case "port":
      return lowestPort(p);
    case "pid":
      return p.first.pid;
    case "memory":
      return p.first.memory;
    case "cpu":
      return p.first.cpu;
    case "started": {
      const t = p.first.started_at ? Date.parse(p.first.started_at) : NaN;
      return Number.isNaN(t) ? null : t;
    }
  }
}

export function sortPrograms(list: Program[], sort: SortState): Program[] {
  const sign = sort.dir === "asc" ? 1 : -1;
  return [...list].sort((a, b) => {
    const va = sortValue(a, sort.key);
    const vb = sortValue(b, sort.key);
    if (va === null && vb !== null) return 1;
    if (vb === null && va !== null) return -1;
    if (va !== null && vb !== null && va !== vb) return (va < vb ? -1 : 1) * sign;
    // Ties: by name, then by port, so the order never shuffles between refreshes.
    const t = a.title.toLowerCase().localeCompare(b.title.toLowerCase());
    return t !== 0 ? t : lowestPort(a) - lowestPort(b) || a.key.localeCompare(b.key);
  });
}

/** The direction a column starts in when first clicked: biggest first for the numbers people hunt. */
export function firstDir(key: SortKey): "asc" | "desc" {
  return key === "memory" || key === "cpu" || key === "started" ? "desc" : "asc";
}

export function formatBytes(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const kb = n / 1024;
  if (kb < 1024) return `${Math.max(0, Math.round(kb))} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
  return `${(mb / 1024).toFixed(1)} GB`;
}

export function formatCpu(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return "—";
  if (p < 0.05) return "0%";
  if (p < 10) return `${p.toFixed(1)}%`;
  return `${Math.round(p)}%`;
}

/** "just now", "12 min ago", "3 h ago", "2 d ago". */
export function sinceShort(iso: string | null | undefined, now: number = Date.now()): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const s = Math.round((now - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

/** Who can reach a port, in plain words. */
export function reachText(v: Pick<PortView, "scope" | "addresses">): { short: string; long: string } {
  if (v.scope === "loopback") return { short: "This computer only", long: "Only programs on this computer can connect." };
  if (v.scope === "all") return { short: "Open to your network", long: "Other devices on your network can connect too." };
  const where = v.addresses.join(", ");
  return { short: `On ${where}`, long: `Listening on ${where}: devices that reach that address can connect.` };
}

/** The address a browser opens, or a person copies: localhost unless it only listens on one network address. */
export function addressOf(v: Pick<PortView, "scope" | "addresses" | "port">): string {
  let host = "localhost";
  if (v.scope === "lan") {
    const a = v.addresses.find((x) => x && x !== "*");
    if (a) host = a.includes(":") ? `[${a}]` : a;
  }
  return `${host}:${v.port}`;
}

export function browserUrl(v: Pick<PortView, "scope" | "addresses" | "port">): string {
  const secure = v.port === 443 || v.port === 8443;
  return `${secure ? "https" : "http"}://${addressOf(v)}`;
}

/** The ports in a few words: "3000, 3001 and 2 more". */
export function portsText(ports: PortView[], max = 3): string {
  const label = (x: PortView) => (x.proto === "udp" ? `${x.port} (UDP)` : String(x.port));
  if (ports.length <= max) return ports.map(label).join(", ");
  return `${ports.slice(0, max).map(label).join(", ")} and ${ports.length - max} more`;
}

/** What a web search should look for to tell someone what a program is. */
export function searchQuery(p: Program, os: Os | undefined): string {
  const f = p.first;
  const file = f.name ? (os === "windows" && !/\.exe$/i.test(f.name) ? `${f.name}.exe` : f.name) : p.title;
  return `${file} process ${osName(os)}`;
}
