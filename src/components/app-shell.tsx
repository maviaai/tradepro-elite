import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { getDashboard } from "@/lib/api";
import { RedirectToSignIn, UserButton } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/format";
import { activeSessions, fxMarketOpen } from "@/lib/instruments";

const NAV = [
  { to: "/", label: "Board" },
  { to: "/markets", label: "Markets" },
  { to: "/metals", label: "Metals" },
  { to: "/trade/$symbol", label: "Chart", params: { symbol: "XAUUSD" } },
  { to: "/calendar", label: "Calendar" },
  { to: "/news", label: "News" },
  { to: "/analysis", label: "Analysis" },
  { to: "/risk", label: "Risk" },
] as const;

function zone(timeZone: string, now: Date) {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(now);
}

export function AppShell({ children, requireAuth = false }: { children: ReactNode; requireAuth?: boolean }) {
  const { user, isPending } = useCurrentUserState();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const [equity, setEquity] = useState<number | null>(null);
  const [role, setRole] = useState<"user" | "admin" | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [more, setMore] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancel = false;
    getDashboard()
      .then((data) => {
        if (cancel) return;
        setEquity(data.equity);
        setRole(data.profile.role);
      })
      .catch(() => {
        if (!cancel) setEquity(null);
      });
    return () => {
      cancel = true;
    };
  }, [user?.id, path]);

  if (requireAuth && isPending) {
    return <div className="grid min-h-screen place-items-center bg-bg text-muted">Opening the desk…</div>;
  }
  if (requireAuth && !user) return <RedirectToSignIn />;

  const open = fxMarketOpen(now);
  const sessions = activeSessions(now);

  return (
    <div className="min-h-screen bg-bg text-fg">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
        <div className="flex h-14 items-center gap-3 px-3">
          <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="grid h-8 w-8 place-items-center rounded-md bg-gold text-bg" aria-hidden="true">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
                <path d="M4 16V8h4.2c1.7 0 2.8 1 2.8 2.5S9.9 13 8.2 13H4m4.2 0L12 16M14 16V8h6M14 12h4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="hidden sm:inline">TradePro Elite</span>
          </Link>
          <nav className="hidden items-center gap-1 lg:flex">
            {NAV.map((item) => {
              const active = item.to === "/" ? path === "/" : path.startsWith(item.to.split("/$")[0] ?? item.to);
              return (
                <Link
                  key={item.label}
                  to={item.to}
                  params={"params" in item ? item.params : undefined}
                  className={cn("rounded-md px-2 py-2 text-sm", active ? "bg-raised text-fg" : "text-muted hover:text-fg")}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-2 text-xs text-muted">
            <span className={open ? "text-up" : "text-down"}>{open ? "FX open" : "FX closed"}</span>
            <span className="hidden xl:inline">{sessions.join(" · ") || "—"}</span>
            <span className="hidden num md:inline">SY {zone("Australia/Sydney", now)}</span>
            <span className="hidden num lg:inline">TK {zone("Asia/Tokyo", now)}</span>
            <span className="num">LN {zone("Europe/London", now)}</span>
            <span className="num">NY {zone("America/New_York", now)}</span>
            {user && equity != null && <span className="num text-fg">{fmt(equity)} USD</span>}
            {role === "admin" && (
              <Link to="/admin" className="rounded-md px-2 py-2 text-gold">
                Admin
              </Link>
            )}
            <UserButton />
          </div>
        </div>
      </header>
      <main className="pb-20 lg:pb-6">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-bg lg:hidden">
        {[
          { to: "/markets", label: "Markets" },
          { to: "/trade/$symbol", label: "Chart", params: { symbol: "EURUSD" } },
          { to: "/metals", label: "Metals" },
          { to: "/news", label: "News" },
        ].map((item) => (
          <Link key={item.label} to={item.to} params={"params" in item ? item.params : undefined} className="flex-1 py-3 text-center text-xs text-muted">
            {item.label}
          </Link>
        ))}
        <button type="button" className="flex-1 py-3 text-xs text-muted" onClick={() => setMore((v) => !v)}>
          More
        </button>
      </nav>
      {more && (
        <div className="fixed inset-x-3 bottom-16 z-40 rounded-lg border border-line bg-surface p-2 lg:hidden">
          {[
            ["/analysis", "Analysis"],
            ["/risk", "Risk"],
            ["/calendar", "Calendar"],
            ["/journal", "Journal"],
            ["/dashboard", "Account"],
            ["/orders", "Blotter"],
            ["/wallet", "Funds"],
            ["/profile", "Profile"],
          ].map(([to, label]) => (
            <Link key={to} to={to} className="block rounded-md px-3 py-3 text-sm" onClick={() => setMore(false)}>
              {label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
