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
    <main className="grid min-h-screen place-items-center bg-bg px-4 py-12 text-fg">
      <div className="w-full max-w-lg">
        <div className="flex items-center gap-3">
          <Mark />
          <div>
            <p className="text-xs uppercase tracking-[0.22em] text-gold">TradePro Elite</p>
            <p className="text-xs text-faint">Version {APP_VERSION}</p>
          </div>
        </div>
        <h1 className="mt-8 text-4xl font-semibold tracking-tight">A private desk for forex, gold, and silver.</h1>
        <p className="mt-3 text-sm text-muted">
          Create an account to keep a virtual USD book, a watchlist, and a journal. Quotes on the public board stay available without signing in. Nothing here sends a live brokerage order.
        </p>
        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          <Link to="/register" className="inline-flex h-12 items-center justify-center rounded-md bg-gold font-semibold text-bg">
            Create account
          </Link>
          <Link to="/login" className="inline-flex h-12 items-center justify-center rounded-md border border-line font-medium">
            Sign in
          </Link>
        </div>
        <button type="button" onClick={browse} className="mt-4 text-sm text-muted hover:text-fg">
          Browse the public board
        </button>
        <p className="mt-8 text-xs text-faint">
          Already registered? Use Sign in. New here? Create account. Password reset stays on the sign-in screen.
        </p>
      </div>
    </main>
  );
}
