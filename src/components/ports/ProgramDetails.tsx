import { ReactNode } from "react";
import { Container as ContainerIcon, Copy, ExternalLink, FolderOpen, Info, Lock, Search, Square, Zap } from "lucide-react";
import { Button } from "../Button";
import { formatWhen } from "../../lib/time";
import { addressOf, browserUrl, formatBytes, formatCpu, osName, reachText, type Os, type Program } from "../../lib/portsModel";

export interface DetailActions {
  end: (force: boolean) => void;
  stopContainer: (project: boolean) => void;
  copy: (text: string, what: string) => void;
  open: (url: string) => void;
  reveal: (path: string) => void;
  openRepo: (path: string) => void;
  search: () => void;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-zinc-500">{label}</dt>
      <dd className="min-w-0 text-zinc-300 break-words">{children}</dd>
    </>
  );
}

function Mini({ onClick, title, children }: { onClick: () => void; title: string; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-zinc-400 hover:bg-zinc-700/60 hover:text-zinc-100 cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
    >
      {children}
    </button>
  );
}

/**
 * Everything known about one program, under its row when it is opened: each
 * port and who can reach it, where the program and its folder are, why it
 * can't be ended from here and what to run instead, and its actions.
 */
export function ProgramDetails({
  p,
  os,
  busy,
  failed,
  act,
}: {
  p: Program;
  os: Os | undefined;
  busy: boolean;
  failed: boolean;
  act: DetailActions;
}) {
  const f = p.first;
  const when = f.started_at ? formatWhen(f.started_at) : null;
  const canEnd = p.section === "app" && f.killable && f.pid !== null;
  const hint = f.admin_hint;
  // Where Windows hides a service's process, its registration still says where its program is.
  const services = f.services ?? [];
  const serviceExe = services.length === 1 ? services[0].exe : null;
  const exe = f.exe ?? serviceExe;
  return (
    <div className="grid gap-x-6 gap-y-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]" onClick={(e) => e.stopPropagation()}>
      <section aria-label={`Ports of ${p.title}`}>
        <h4 className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-zinc-500">
          {p.ports.length === 1 ? "Port" : `${p.ports.length} ports`}
        </h4>
        <ul className="space-y-1">
          {p.ports.map((v) => {
            const reach = reachText(v);
            return (
              <li key={`${v.proto}:${v.port}`} className="flex items-center gap-2 text-xs min-w-0">
                <span className="w-24 shrink-0 font-mono text-zinc-200">
                  {v.proto.toUpperCase()} {v.port}
                  {v.containerPort !== null && v.containerPort !== v.port && <span className="text-zinc-500"> → {v.containerPort}</span>}
                </span>
                <span className="min-w-0 flex-1 truncate text-zinc-400" title={`${reach.long} (${v.addresses.join(", ")})`}>
                  {reach.short}
                </span>
                {v.proto === "tcp" && (
                  <Mini onClick={() => act.open(browserUrl(v))} title={`Open ${browserUrl(v)} in your browser`}>
                    <ExternalLink size={12} />
                    Open
                  </Mini>
                )}
                <Mini onClick={() => act.copy(addressOf(v), "Address")} title={`Copy ${addressOf(v)}`}>
                  <Copy size={12} />
                  Copy
                </Mini>
              </li>
            );
          })}
        </ul>
        {p.guess && <p className="mt-2 text-xs text-zinc-400">Port {f.port} is usually {p.guess}.</p>}
      </section>

      <section aria-label={`About ${p.title}`} className="min-w-0">
        <h4 className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-zinc-500">About</h4>
        <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
          {f.container ? (
            <>
              <Row label="Container">
                {f.container.name}
                {f.container.service && <span className="text-zinc-500"> · service {f.container.service}</span>}
              </Row>
              {f.container.project && <Row label="Compose project">{f.container.project}</Row>}
              {f.container.working_dir && (
                <Row label="Folder">
                  <span className="mr-1">{f.container.working_dir}</span>
                  <Mini onClick={() => act.reveal(f.container!.working_dir!)} title="Show the folder">
                    <FolderOpen size={12} />
                    Show
                  </Mini>
                </Row>
              )}
            </>
          ) : (
            <>
              {f.pid !== null && (
                <Row label="Program">
                  {exe ? (
                    <>
                      <span className="mr-1 font-mono text-[11px]">{exe}</span>
                      <Mini onClick={() => act.reveal(exe)} title="Show the program file in its folder">
                        <FolderOpen size={12} />
                        Show
                      </Mini>
                    </>
                  ) : (
                    <span className="text-zinc-500">
                      {f.name ?? "unknown"} — {os === "windows" ? "Windows shows its location only to an administrator" : "its location is hidden"}
                    </span>
                  )}
                </Row>
              )}
              {f.cwd && (
                <Row label="Runs in">
                  <span className="mr-1">{f.cwd}</span>
                  <Mini onClick={() => act.reveal(f.cwd!)} title="Show the folder">
                    <FolderOpen size={12} />
                    Show
                  </Mini>
                </Row>
              )}
            </>
          )}
          {f.clone && (
            <Row label="Repository">
              <span className="mr-1">
                {f.clone.name} · {f.clone.profile_name}
                {f.copy && (
                  <span className="text-zinc-500" title={`The other ${f.copy.of === 2 ? "copy" : "copies"} of this project: ${f.copy.others.join(", ")}`}>
                    {" "}
                    · copy {f.copy.rank} of {f.copy.of}
                  </span>
                )}
              </span>
              <Mini onClick={() => act.openRepo(f.clone!.path)} title="Open this repository in GitSwitch">
                <ExternalLink size={12} />
                Open in GitSwitch
              </Mini>
            </Row>
          )}
          {services.length > 0 && (
            <Row label={services.length === 1 ? "Service" : "Services"}>
              {services.map((s) => (s.display === s.name ? s.display : `${s.display} (${s.name})`)).join(", ")}
            </Row>
          )}
          {f.publisher && <Row label="Publisher">{f.publisher}</Row>}
          {when && (
            <Row label="Started">
              <span title={when.title}>{when.text}</span>
            </Row>
          )}
          {f.user && <Row label="User">{f.user}</Row>}
          {f.pid !== null && <Row label="PID">{f.pid}</Row>}
          {(f.memory !== null || f.cpu !== null) && (
            <Row label="Memory · CPU">
              {formatBytes(f.memory)} · {formatCpu(f.cpu)}
            </Row>
          )}
          {f.ours && <Row label="Started from">a GitSwitch terminal</Row>}
        </dl>

        {!canEnd && f.why_not && p.section !== "container" && (
          <div className="mt-3 rounded-lg border border-zinc-700/60 bg-zinc-800/40 p-2.5 text-xs">
            <p className="flex items-start gap-1.5 text-zinc-300">
              <Lock size={13} className="mt-0.5 shrink-0 text-zinc-500" />
              <span>{f.why_not}</span>
            </p>
            {hint && (
              <div className="mt-2 space-y-1">
                <p className="text-zinc-400">
                  {hint.action === "identify" ? "To see which program it is, run this in " : "To end it anyway, run this in "}
                  {hint.shell}:
                </p>
                <div className="flex items-center gap-2 min-w-0">
                  <code className="min-w-0 flex-1 truncate rounded bg-zinc-950 px-2 py-1 font-mono text-[11px] text-emerald-300" title={hint.command}>
                    {hint.command}
                  </code>
                  <Mini onClick={() => act.copy(hint.command, "Command")} title="Copy the command">
                    <Copy size={12} />
                    Copy
                  </Mini>
                </div>
                {os === "windows" && hint.command.startsWith("net stop") && (
                  <p className="text-zinc-500">A stopped service starts again when Windows restarts, unless its startup type is changed in Services.</p>
                )}
              </div>
            )}
            {p.section === "system" && (
              <p className="mt-1.5 text-zinc-500">It belongs to {osName(os)}; ending it could make the system unstable.</p>
            )}
          </div>
        )}
        {p.tip && (
          <p className="mt-3 flex items-start gap-1.5 rounded-lg border border-sky-500/20 bg-sky-500/5 p-2.5 text-xs text-sky-200/90">
            <Info size={13} className="mt-0.5 shrink-0" />
            <span>{p.tip}</span>
          </p>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-2 lg:col-span-2">
        {canEnd && (
          <Button size="sm" variant="danger" disabled={busy} onClick={() => act.end(false)}>
            <Square size={13} />
            End task
          </Button>
        )}
        {canEnd && failed && (
          <Button size="sm" variant="danger" disabled={busy} onClick={() => act.end(true)}>
            <Zap size={13} />
            Force end
          </Button>
        )}
        {f.container && (
          <>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => act.stopContainer(false)}>
              <ContainerIcon size={13} />
              Stop container
            </Button>
            {f.container.project && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => act.stopContainer(true)}>
                Stop project {f.container.project}
              </Button>
            )}
          </>
        )}
        {f.pid !== null && !f.container && (
          <Button size="sm" variant="ghost" onClick={act.search} title="Search the web for what this program is">
            <Search size={13} />
            Search online
          </Button>
        )}
      </div>
    </div>
  );
}
