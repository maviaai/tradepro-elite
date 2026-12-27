import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Mark } from "@/components/auth-frame";
import { saveExperience } from "@/lib/api";
import { applyExperience, landingFor, type Experience } from "@/lib/experience";
import { LOCALES, type LocaleId } from "@/lib/i18n";

export const Route = createFileRoute("/setup")({ component: SetupPage });

const MARKETS = [
  ["forex", "Forex"],
  ["gold", "Gold"],
  ["crypto", "Cryptocurrency"],
  ["indices", "Global indices"],
  ["commodities", "Commodities"],
] as const;

function SetupPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [markets, setMarkets] = useState<string[]>(["forex", "gold"]);
  const [mode, setMode] = useState<Experience["mode"]>("professional");
  const [locale, setLocale] = useState<LocaleId>("en");
  const [timezone, setTimezone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const [density, setDensity] = useState<Experience["density"]>("comfortable");
  const [font, setFont] = useState<Experience["font"]>("md");
  const [pending, setPending] = useState(false);

  function toggle(id: string) {
    setMarkets((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  async function finish(skipped: boolean) {
    setPending(true);
    const landing = landingFor(mode, markets);
    const next: Partial<Experience> = {
      markets,
      mode,
      locale,
      timezone,
      density,
      font,
      motion: "full",
      onboarded: true,
      tourDone: skipped,
      landing,
    };
    try {
      await saveExperience({ data: next });
      applyExperience(next);
      if (landing === "/trade/XAUUSD") await navigate({ to: "/trade/$symbol", params: { symbol: "XAUUSD" } });
      else if (skipped) await navigate({ to: "/dashboard" });
      else await navigate({ to: landing as "/dashboard" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the setup");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="auth-stage text-fg">
      <section className="flex min-h-screen items-center px-4 py-10">
        <div className="mx-auto w-full max-w-lg">
          <div className="flex items-center gap-3">
            <Mark />
            <p className="text-sm">TradePro Elite</p>
          </div>
          <p className="kicker mt-8">Setup {step + 1} of 4</p>
          {step === 0 && (
            <>
              <h1 className="mt-3 text-4xl">What do you follow?</h1>
              <p className="mt-2 text-sm text-muted">This chooses the first cards on your desk. You can change them later. Nothing here is hidden from you.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {MARKETS.map(([id, label]) => (
                  <button key={id} type="button" onClick={() => toggle(id)} className={markets.includes(id) ? "h-11 rounded-full bg-gold px-4 text-sm text-bg" : "h-11 rounded-full border border-line px-4 text-sm"}>
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <h1 className="mt-3 text-4xl">How should the desk feel?</h1>
              <div className="mt-4 grid gap-2">
                {(["beginner", "professional", "advanced"] as const).map((item) => (
                  <button key={item} type="button" onClick={() => setMode(item)} className={mode === item ? "h-12 rounded-md bg-raised px-3 text-left text-sm" : "h-12 rounded-md border border-line px-3 text-left text-sm text-muted"}>
                    {item === "beginner" ? "Beginner — land on the market overview" : item === "advanced" ? "Advanced — land on the gold chart" : "Professional — land on the account"}
                  </button>
                ))}
              </div>
            </>
          )}
          {step === 2 && (
            <>
              <h1 className="mt-3 text-4xl">Language and clock</h1>
              <p className="mt-2 text-sm text-muted">Navigation and the welcome screen follow this language. Charts and tickets stay in English. Urdu and Arabic reverse the page direction.</p>
              <select value={locale} onChange={(event) => setLocale(event.target.value as LocaleId)} className="mt-4 h-11 w-full rounded-md border border-line bg-surface px-3">
                {LOCALES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
              <input value={timezone} onChange={(event) => setTimezone(event.target.value)} className="mt-2 h-11 w-full rounded-md border border-line bg-surface px-3" aria-label="Timezone" />
            </>
          )}
          {step === 3 && (
            <>
              <h1 className="mt-3 text-4xl">Appearance</h1>
              <div className="mt-4 flex gap-2">
                {(["comfortable", "compact"] as const).map((item) => (
                  <button key={item} type="button" onClick={() => setDensity(item)} className={density === item ? "h-11 rounded-full bg-gold px-4 text-sm text-bg" : "h-11 rounded-full border border-line px-4 text-sm"}>{item}</button>
                ))}
              </div>
              <div className="mt-3 flex gap-2">
                {(["sm", "md", "lg"] as const).map((item) => (
                  <button key={item} type="button" onClick={() => setFont(item)} className={font === item ? "h-11 rounded-full bg-raised px-4 text-sm" : "h-11 rounded-full border border-line px-4 text-sm text-muted"}>{item === "sm" ? "Smaller type" : item === "lg" ? "Larger type" : "Default type"}</button>
                ))}
              </div>
            </>
          )}
          <div className="mt-8 flex flex-wrap gap-3">
            {step > 0 && <button type="button" className="h-11 rounded-full border border-line px-4 text-sm" onClick={() => setStep((value) => value - 1)}>Back</button>}
            {step < 3 && <button type="button" className="h-11 rounded-full bg-gold px-4 text-sm text-bg" onClick={() => setStep((value) => value + 1)}>Next</button>}
            {step === 3 && <button type="button" disabled={pending} className="h-11 rounded-full bg-gold px-4 text-sm text-bg disabled:opacity-60" onClick={() => void finish(false)}>{pending ? "Saving…" : "Finish"}</button>}
            <button type="button" className="h-11 px-2 text-sm text-muted" disabled={pending} onClick={() => void finish(true)}>Skip setup</button>
          </div>
        </div>
      </section>
    </main>
  );
}
