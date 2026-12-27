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
          <div className="boot-mark" aria-hidden />
          <p className="kicker mt-6">TradePro Elite</p>
          <h1 className="mt-3">The desk opens.</h1>
          <p className="mt-3 text-sm text-muted">Forex, gold, and silver. Virtual funds only.</p>
          <div className="boot-track" aria-hidden>
            <span className="boot-bar" />
          </div>
          <p className="mt-4 text-xs tracking-[0.18em] text-faint">VERSION {APP_VERSION}</p>
          <button
            type="button"
            className="mt-6 text-xs tracking-wide text-muted"
            onClick={() => {
              try {
                sessionStorage.setItem("tpe-booted", "1");
              } catch {
                /* ignore */
              }
              setPhase("app");
            }}
          >
            Enter
          </button>
        </div>
      )}
    </>
  );
}
