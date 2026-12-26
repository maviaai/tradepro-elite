import { useEffect, useState, type ReactNode } from "react";
import { APP_VERSION } from "@/lib/identity";

export function BootScreen({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<"boot" | "app">("boot");

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem("tpe-booted") === "1";
    } catch {
      seen = false;
    }
    if (seen) {
      setPhase("app");
      return;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => {
      try {
        sessionStorage.setItem("tpe-booted", "1");
      } catch {
        /* ignore */
      }
      setPhase("app");
    }, reduce ? 350 : 1600);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <>
      {children}
      {phase === "boot" && (
        <div className="boot" role="status" aria-live="polite">
          <div className="boot-mark">TE</div>
          <p className="mt-4 text-xs uppercase tracking-[0.28em] text-gold">TradePro Elite</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">Paper trading terminal</h1>
          <p className="mt-2 text-sm text-muted">Forex, gold, and silver. Virtual funds only.</p>
          <div className="boot-track" aria-hidden>
            <span className="boot-bar" />
          </div>
          <p className="mt-4 text-xs text-faint">Version {APP_VERSION}</p>
          <button
            type="button"
            className="mt-6 text-xs text-muted underline-offset-2 hover:underline"
            onClick={() => {
              try {
                sessionStorage.setItem("tpe-booted", "1");
              } catch {
                /* ignore */
              }
              setPhase("app");
            }}
          >
            Skip
          </button>
        </div>
      )}
    </>
  );
}
