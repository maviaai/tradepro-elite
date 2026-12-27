import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Mark } from "@/components/auth-frame";
import { APP_VERSION } from "@/lib/identity";

export const Route = createFileRoute("/welcome")({ component: WelcomePage });

function WelcomePage() {
  const navigate = useNavigate();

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
        <p className="kicker mb-auto">Version {APP_VERSION}</p>
        <h2>A quieter desk for serious markets.</h2>
      </section>
      <section className="flex items-center px-5 py-12 sm:px-10">
        <div className="mx-auto w-full max-w-md">
          <div className="flex items-center gap-3">
            <Mark />
            <p className="text-sm tracking-wide">TradePro Elite</p>
          </div>
          <h1 className="mt-8 text-5xl sm:text-6xl">Forex, gold, and silver.</h1>
          <p className="mt-4 max-w-sm text-sm leading-6 text-muted">
            A private paper book with published quotes. Create an account to keep positions, or read the board without one.
          </p>
          <div className="mt-8 grid gap-3">
            <Link to="/register" className="inline-flex h-12 items-center justify-center rounded-full bg-gold text-sm font-medium text-bg">
              Create account
            </Link>
            <Link to="/login" className="inline-flex h-12 items-center justify-center rounded-full border border-line text-sm">
              Sign in
            </Link>
          </div>
          <button type="button" onClick={browse} className="mt-5 text-sm text-muted hover:text-fg">
            Browse the public board
          </button>
        </div>
      </section>
    </main>
  );
}
