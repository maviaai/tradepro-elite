import { useEffect, useState, type ReactNode } from "react";
import { Mark } from "@/components/auth-frame";
import { getBoard } from "@/lib/api";
import { readLocalExperience } from "@/lib/experience";
import { APP_VERSION } from "@/lib/identity";
import { t } from "@/lib/i18n";

type Stage = { id: string; label: string; state: "wait" | "run" | "ok" | "fail"; detail?: string };

export function BootScreen({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState("en");
  const [phase, setPhase] = useState<"boot" | "app">("boot");
  const [stages, setStages] = useState<Stage[]>([
    { id: "desk", label: "Preparing the workspace", state: "run" },
    { id: "markets", label: "Connecting to market services", state: "wait" },
    { id: "ready", label: "Opening the desk", state: "wait" },
  ]);

  function finish() {
    try {
      sessionStorage.setItem("tpe-booted", "1");
    } catch {
      /* ignore */
    }
    setPhase("app");
  }

  useEffect(() => {
    const prefs = readLocalExperience();
    if (prefs.locale) setLocale(prefs.locale);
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
    let cancelled = false;
    const mark = (id: string, state: Stage["state"], detail?: string) => {
      if (cancelled) return;
      setStages((current) => current.map((stage) => (stage.id === id ? { ...stage, state, detail } : stage)));
    };
    void (async () => {
      mark("desk", "ok");
      mark("markets", "run");
      let failed = false;
      try {
        const board = await Promise.race([
          getBoard(),
          new Promise<never>((_, reject) => {
            window.setTimeout(() => reject(new Error("Market services did not answer in time")), 8000);
          }),
        ]);
        const priced = board.quotes.filter((quote) => quote.mid != null).length;
        mark("markets", "ok", priced ? `${priced} published quotes` : "The board answered with no prices");
      } catch (err) {
        failed = true;
        mark("markets", "fail", err instanceof Error ? err.message : "Market services did not answer");
      }
      mark("ready", failed ? "fail" : "ok");
      if (cancelled || failed) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.setTimeout(() => {
        if (!cancelled) finish();
      }, reduce ? 200 : 450);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const failed = stages.some((stage) => stage.state === "fail");

  return (
    <>
      {children}
      {phase === "boot" && (
        <div className="boot" role="status" aria-live="polite">
          <Mark />
          <p className="kicker mt-6">{t(locale, "bootTitle")}</p>
          <h1 className="mt-3">{t(locale, "bootLead")}</h1>
          <ol className="boot-steps">
            {stages.map((stage) => (
              <li key={stage.id} className={stage.state === "fail" ? "text-down" : stage.state === "ok" ? "text-fg" : "text-muted"}>
                <span>{stage.state === "ok" ? "Ready" : stage.state === "fail" ? "Not ready" : stage.state === "run" ? "Working" : "Waiting"}</span>
                <span>{stage.label}{stage.detail ? ` · ${stage.detail}` : ""}</span>
              </li>
            ))}
          </ol>
          {failed && <p className="mt-3 max-w-sm text-sm text-down">The desk can still open. Prices will show once the feed answers.</p>}
          <p className="mt-4 text-xs tracking-[0.18em] text-faint">VERSION {APP_VERSION}</p>
          <button type="button" className="mt-6 text-xs tracking-wide text-muted" onClick={finish}>
            {failed ? t(locale, "continue") : t(locale, "skip")}
          </button>
        </div>
      )}
    </>
  );
}
