import { KeyboardEvent as ReactKeyboardEvent, ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type MenuItem =
  | {
      key: string;
      label: string;
      icon?: ReactNode;
      run: () => void;
      danger?: boolean;
      /** Why it can't be used now: shown greyed, with this as its title. */
      why?: string | null;
    }
  | "separator";

/**
 * A program's actions, as a right-click or the row's ⋯ button opens them —
 * Task Manager's context menu. Drawn into <body> so the list's own scrolling
 * box never clips it, kept inside the window, and driven by the keyboard:
 * arrows, Home/End, Enter, Escape (back to where it was opened from).
 */
export function ProgramMenu({
  at,
  label,
  items,
  onClose,
}: {
  /** Where it opens: the pointer, or under the ⋯ button (its right edge). */
  at: { x: number; y: number; alignRight?: boolean };
  label: string;
  items: MenuItem[];
  onClose: (how: "pick" | "escape" | "away") => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // Measured before paint: flipped or pushed so the whole menu stays in the window.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = at.alignRight ? at.x - w : at.x;
    let top = at.y;
    if (left + w > vw - 8) left = vw - 8 - w;
    if (left < 8) left = 8;
    if (top + h > vh - 8) top = Math.max(8, (at.alignRight ? at.y - 36 : at.y) - h);
    setPos({ left, top });
  }, [at.x, at.y, at.alignRight]);

  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) onClose("away");
    };
    const leave = () => onClose("away");
    document.addEventListener("mousedown", away, true);
    window.addEventListener("blur", leave);
    window.addEventListener("resize", leave);
    return () => {
      document.removeEventListener("mousedown", away, true);
      window.removeEventListener("blur", leave);
      window.removeEventListener("resize", leave);
    };
  }, [onClose]);

  // The first item that can be used takes the focus, so the keyboard works at once.
  useEffect(() => {
    if (!pos) return;
    box.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([aria-disabled="true"])')?.focus();
  }, [pos]);

  function onKey(e: ReactKeyboardEvent<HTMLDivElement>) {
    const all = [...(box.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])];
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose("escape");
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      onClose("escape");
      return;
    }
    if (!all.length) return;
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    let next = -1;
    if (e.key === "ArrowDown") next = (at + 1) % all.length;
    else if (e.key === "ArrowUp") next = (at - 1 + all.length) % all.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = all.length - 1;
    if (next >= 0) {
      e.preventDefault();
      e.stopPropagation();
      all[next].focus();
    }
  }

  return createPortal(
    <div
      ref={box}
      role="menu"
      aria-label={label}
      onKeyDown={onKey}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: pos?.left ?? at.x, top: pos?.top ?? at.y, visibility: pos ? "visible" : "hidden" }}
      className="fixed z-50 min-w-[14rem] max-w-[22rem] rounded-lg border border-zinc-700 bg-zinc-900 py-1 shadow-xl shadow-black/40"
    >
      {items.map((it, i) =>
        it === "separator" ? (
          <div key={`sep-${i}`} role="separator" className="my-1 border-t border-zinc-800" />
        ) : (
          <button
            key={it.key}
            type="button"
            role="menuitem"
            aria-disabled={it.why ? "true" : undefined}
            title={it.why ?? undefined}
            onClick={() => {
              if (it.why) return;
              onClose("pick");
              it.run();
            }}
            className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm focus:outline-none ${
              it.why
                ? "text-zinc-600 cursor-not-allowed"
                : it.danger
                  ? "text-red-300 hover:bg-red-500/10 focus:bg-red-500/10 cursor-pointer"
                  : "text-zinc-200 hover:bg-zinc-800 focus:bg-zinc-800 cursor-pointer"
            }`}
          >
            <span className="w-4 shrink-0 inline-flex justify-center text-zinc-400">{it.icon}</span>
            <span className="truncate">{it.label}</span>
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}
