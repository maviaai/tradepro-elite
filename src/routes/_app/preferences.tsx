import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { getExperience, saveExperience } from "@/lib/api";
import { applyExperience, EXPERIENCE_DEFAULTS, type Experience } from "@/lib/experience";
import { LOCALES, type LocaleId } from "@/lib/i18n";

export const Route = createFileRoute("/_app/preferences")({ component: PreferencesPage });

function PreferencesPage() {
  const [prefs, setPrefs] = useState<Experience>(EXPERIENCE_DEFAULTS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void getExperience()
      .then((data) => {
        setPrefs(data);
        applyExperience(data);
        setReady(true);
      })
      .catch((err: unknown) => toast.error(err instanceof Error ? err.message : "Could not load preferences"));
  }, []);

  async function save(next: Experience) {
    setPrefs(next);
    applyExperience(next);
    try {
      await saveExperience({ data: next });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    }
  }

  return (
    <AppShell requireAuth>
      <div className="mx-auto max-w-xl space-y-4 px-3 py-5">
        <div>
          <p className="kicker">Preferences</p>
          <h1 className="mt-1 text-4xl">This desk, on your account</h1>
          <p className="mt-2 text-sm text-muted">Saved on the signed-in account and applied in this browser. Restore clears the personal choices. It does not touch the paper book.</p>
        </div>
        {!ready && <p className="text-sm text-muted">Loading your preferences.</p>}
        {ready && (
          <div className="panel space-y-4 p-4">
            <label className="block text-sm">Language
              <select value={prefs.locale} onChange={(event) => void save({ ...prefs, locale: event.target.value as LocaleId })} className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-3">
                {LOCALES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
            <label className="block text-sm">Timezone
              <input value={prefs.timezone} onChange={(event) => setPrefs({ ...prefs, timezone: event.target.value })} onBlur={() => void save(prefs)} className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-3" />
            </label>
            <div className="flex flex-wrap gap-2">
              {(["comfortable", "compact"] as const).map((item) => (
                <button key={item} type="button" onClick={() => void save({ ...prefs, density: item })} className={prefs.density === item ? "h-10 rounded-full bg-gold px-3 text-sm text-bg" : "h-10 rounded-full border border-line px-3 text-sm"}>{item}</button>
              ))}
              {(["sm", "md", "lg"] as const).map((item) => (
                <button key={item} type="button" onClick={() => void save({ ...prefs, font: item })} className={prefs.font === item ? "h-10 rounded-full bg-raised px-3 text-sm" : "h-10 rounded-full border border-line px-3 text-sm text-muted"}>{item}</button>
              ))}
              <button type="button" onClick={() => void save({ ...prefs, motion: prefs.motion === "off" ? "full" : "off" })} className="h-10 rounded-full border border-line px-3 text-sm">{prefs.motion === "off" ? "Motion off" : "Motion on"}</button>
            </div>
            <label className="block text-sm">Landing page
              <select value={prefs.landing} onChange={(event) => void save({ ...prefs, landing: event.target.value })} className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-3">
                <option value="/dashboard">Account</option>
                <option value="/">Board</option>
                <option value="/intel">Intelligence</option>
                <option value="/forex">Forex</option>
                <option value="/gold">Gold</option>
                <option value="/workspace">Workspace</option>
              </select>
            </label>
            <div className="flex flex-wrap gap-3 text-sm">
              <button type="button" className="text-gold" onClick={() => void save({ ...prefs, tourDone: false })}>Show the tour again</button>
              <button type="button" className="text-muted" onClick={() => void save({ ...EXPERIENCE_DEFAULTS, onboarded: true, tourDone: true })}>Restore defaults</button>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
