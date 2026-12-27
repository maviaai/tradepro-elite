import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Mark } from "@/components/auth-frame";
import { readLocalExperience } from "@/lib/experience";
import { APP_VERSION } from "@/lib/identity";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/welcome")({ component: WelcomePage });

function WelcomePage() {
  const navigate = useNavigate();
  const [locale, setLocale] = useState("en");
  useEffect(() => {
    const prefs = readLocalExperience();
    if (prefs.locale) setLocale(prefs.locale);
  }, []);

  function browse() {
    try {
      sessionStorage.setItem("tpe-board", "1");
    } catch {
      /* ignore */
    }
    void navigate({ to: "/" });
  }

  return (
    <main className="auth-stage text-fg">
      <section className="auth-brand">
        <div className="vault-rings" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <p className="kicker mb-auto">Version {APP_VERSION}</p>
        <h2>A quieter desk for serious markets.</h2>
      </section>
      <section className="flex items-center px-5 py-12 sm:px-10">
        <div className="mx-auto w-full max-w-md">
          <div className="flex items-center gap-3">
            <Mark />
            <p className="text-sm tracking-wide">TradePro Elite</p>
          </div>
          <h1 className="mt-8 text-5xl sm:text-6xl">{t(locale, "welcomeTitle")}</h1>
          <p className="mt-4 max-w-sm text-sm leading-6 text-muted">{t(locale, "welcomeBody")}</p>
          <div className="mt-8 grid gap-3">
            <Link to="/register" className="inline-flex h-12 items-center justify-center rounded-full bg-gold text-sm font-medium text-bg">
              {t(locale, "createAccount")}
            </Link>
            <Link to="/login" className="inline-flex h-12 items-center justify-center rounded-full border border-line text-sm">
              {t(locale, "signIn")}
            </Link>
          </div>
          <button type="button" onClick={browse} className="mt-5 text-sm text-muted hover:text-fg">
            {t(locale, "browse")}
          </button>
          <p className="mt-6 flex flex-wrap gap-4 text-sm text-muted">
            <Link to="/forgot" className="hover:text-fg">{t(locale, "forgot")}</Link>
            <Link to="/legal" className="hover:text-fg">{t(locale, "terms")}</Link>
            <Link to="/legal" className="hover:text-fg">{t(locale, "privacy")}</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
