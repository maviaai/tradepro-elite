import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { getAccessGate, getDashboard, verifyTotpCode } from "@/lib/api";
import { RedirectToSignIn, UserButton } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/format";
import { INSTRUMENTS, activeSessions, fxMarketOpen } from "@/lib/instruments";

const GROUPS = [
  {
    label: "Desk",
    items: [
      { to: "/", label: "Board" },
      { to: "/dashboard", label: "Account" },
      { to: "/watchlist", label: "Watchlist" },
    ],
  },
  {
    label: "Markets",
    items: [
      { to: "/markets", label: "All markets" },
      { to: "/forex", label: "Forex" },
      { to: "/gold", label: "Gold" },
      { to: "/silver", label: "Silver" },
      { to: "/metals", label: "Metals" },
      { to: "/trade/$symbol", label: "Chart", params: { symbol: "XAUUSD" } },
    ],
  },
  {
    label: "Research",
    items: [
      { to: "/analysis", label: "Analysis" },
      { to: "/calendar", label: "Calendar" },
      { to: "/news", label: "News" },
      { to: "/risk", label: "Calculators" },
      { to: "/journal", label: "Journal" },
    ],
  },
  {
    label: "Book",
    items: [
      { to: "/orders", label: "Blotter" },
      { to: "/wallet", label: "Funds" },
      { to: "/inbox", label: "Inbox" },
      { to: "/profile", label: "Profile" },
    ],
  },
] as const;

function zone(timeZone: string, now: Date) {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(now);
}

function activePath(path: string, to: string) {
  if (to === "/") return path === "/";
  const base = to.split("/$")[0] ?? to;
  return path === base || path.startsWith(`${base}/`);
}

export function AppShell({ children, requireAuth = false }: { children: ReactNode; requireAuth?: boolean }) {
  const { user, isPending } = useCurrentUserState();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const [equity, setEquity] = useState<number | null>(null);
  const [role, setRole] = useState<"user" | "admin" | null>(null);
  const [unread, setUnread] = useState(0);
  const [mfa, setMfa] = useState<boolean | null>(null);
  const [code, setCode] = useState("");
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

  useEffect(() => {
    if (!user) return;
    let cancel = false;
    getAccessGate()
      .then((gate) => {
        if (cancel) return;
        setUnread(gate.unread);
        setMfa(gate.totpEnabled && !gate.mfaFresh);
      })
      .catch(() => {
        if (!cancel) setMfa(false);
      });
    return () => {
      cancel = true;
    };
  }, [user?.id, path]);

  async function submitMfa(event: FormEvent) {
    event.preventDefault();
    try {
      await verifyTotpCode({ data: { code } });
      setCode("");
      setMfa(false);
      toast.success("Authenticator accepted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "That code does not match");
    }
  }

  if (requireAuth && isPending) {
    return <div className="grid min-h-screen place-items-center bg-bg text-muted">Opening the desk…</div>;
  }
  if (requireAuth && !user) return <RedirectToSignIn />;

  const open = fxMarketOpen(now);
  const sessions = activeSessions(now);

  return (
    <div className="desk min-h-screen text-fg">
      <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-screen flex-col border-r border-line bg-bg/80 px-3 py-4 backdrop-blur lg:flex">
          <Link to="/" className="flex items-center gap-2 px-2 font-semibold tracking-tight">
            <Mark />
            <span>TradePro Elite</span>
          </Link>
          <p className="mt-3 px-2 text-xs text-faint">Paper desk. No live orders leave this app.</p>
          <nav className="mt-4 flex-1 space-y-4 overflow-y-auto">
            {GROUPS.map((group) => (
              <div key={group.label}>
                <p className="px-2 text-xs uppercase tracking-wide text-faint">{group.label}</p>
                <div className="mt-1 space-y-0.5">
                  {group.items.map((item) => {
                    const on = activePath(path, item.to);
                    return (
                      <Link
                        key={item.label}
                        to={item.to}
                        params={"params" in item ? item.params : undefined}
                        className={cn("block rounded-md px-2 py-2 text-sm", on ? "bg-raised text-fg" : "text-muted hover:text-fg")}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
            {role === "admin" && (
              <Link to="/admin" className={cn("block rounded-md px-2 py-2 text-sm", path.startsWith("/admin") ? "bg-raised text-gold" : "text-gold")}>
                Admin
              </Link>
            )}
          </nav>
        </aside>
        <div className="min-w-0">
          <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur">
            <div className="flex h-14 items-center gap-2 px-3">
              <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight lg:hidden">
                <Mark />
                <span>TradePro</span>
              </Link>
              <MarketSearch />
              <div className="ml-auto flex items-center gap-2 text-xs text-muted">
                <span className={open ? "text-up" : "text-down"}>{open ? "FX open" : "FX closed"}</span>
                <span className="hidden xl:inline">{sessions.join(" · ") || "—"}</span>
                <span className="hidden num md:inline">LN {zone("Europe/London", now)}</span>
                <span className="num">NY {zone("America/New_York", now)}</span>
                {user && equity != null && <span className="num hidden text-fg sm:inline">{fmt(equity)} USD</span>}
                <ThemeToggle />
                <Link to="/inbox" className="rounded-md border border-line px-2 py-1 text-fg">
                  Inbox{unread > 0 ? ` ${unread}` : ""}
                </Link>
                <UserButton />
              </div>
            </div>
          </header>
          <main className="pb-20 lg:pb-6">
            {requireAuth && mfa ? (
              <form onSubmit={submitMfa} className="mx-auto mt-10 max-w-sm space-y-3 rounded-lg border border-line bg-surface p-4">
                <h1 className="text-xl font-semibold">Authenticator</h1>
                <p className="text-sm text-muted">This account asks for a 6-digit code from the authenticator app before the paper book opens. It is not an SMS code.</p>
                <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" className="h-11 w-full rounded-md border border-line bg-bg px-3" placeholder="6-digit code" />
                <button type="submit" className="h-11 w-full rounded-md bg-gold font-semibold text-bg">Continue</button>
              </form>
            ) : (
              children
            )}
          </main>
        </div>
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-bg lg:hidden">
        {[
          { to: "/markets", label: "Markets" },
          { to: "/forex", label: "Forex" },
          { to: "/trade/$symbol", label: "Chart", params: { symbol: "XAUUSD" } },
          { to: "/gold", label: "Gold" },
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
        <div className="fixed inset-x-3 bottom-16 z-40 max-h-[70vh] overflow-y-auto rounded-lg border border-line bg-surface p-2 lg:hidden">
          {[
            ["/", "Board"],
            ["/silver", "Silver"],
            ["/metals", "Metals"],
            ["/watchlist", "Watchlist"],
            ["/analysis", "Analysis"],
            ["/calendar", "Calendar"],
            ["/news", "News"],
            ["/risk", "Calculators"],
            ["/journal", "Journal"],
            ["/inbox", "Inbox"],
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

function Mark() {
  return (
    <span className="grid h-8 w-8 place-items-center rounded-md bg-gold text-bg" aria-hidden="true">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
        <path d="M4 16V8h4.2c1.7 0 2.8 1 2.8 2.5S9.9 13 8.2 13H4m4.2 0L12 16M14 16V8h6M14 12h4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

function ThemeToggle() {
  const [light, setLight] = useState(false);
  useEffect(() => {
    setLight(document.documentElement.dataset.theme === "light");
  }, []);
  return (
    <button
      type="button"
      className="h-9 rounded-md px-2 text-xs text-muted"
      onClick={() => {
        const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
        if (next === "light") document.documentElement.dataset.theme = "light";
        else delete document.documentElement.dataset.theme;
        localStorage.setItem("tpe-theme", next);
        setLight(next === "light");
      }}
    >
      {light ? "Dark" : "Light"}
    </button>
  );
}

function MarketSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (event.key === "/" && !typing) {
        event.preventDefault();
        setOpen(true);
      }
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const matches = INSTRUMENTS.filter((item) => `${item.display} ${item.name} ${item.symbol}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="hidden h-9 items-center gap-2 rounded-md border border-line bg-surface px-3 text-xs text-muted sm:inline-flex">
        Search markets
        <span className="rounded-sm bg-raised px-1.5 py-0.5 text-faint">/</span>
      </button>
      <button type="button" onClick={() => setOpen(true)} className="h-9 rounded-md px-2 text-xs text-muted sm:hidden">
        Search
      </button>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-start bg-bg/70 px-3 pt-20" onClick={() => setOpen(false)}>
          <div className="panel mx-auto w-full max-w-lg p-3" onClick={(event) => event.stopPropagation()}>
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="EUR, gold, Nikkei…"
              className="h-11 w-full rounded-md border border-line bg-bg px-3"
            />
            <ul className="mt-2">
              {matches.map((item) => (
                <li key={item.symbol}>
                  <Link
                    to="/trade/$symbol"
                    params={{ symbol: item.symbol }}
                    className="flex items-center justify-between rounded-md px-2 py-2 text-sm hover:bg-raised"
                    onClick={() => setOpen(false)}
                  >
                    <span>{item.display}</span>
                    <span className="text-xs text-muted">{item.name}</span>
                  </Link>
                </li>
              ))}
              {matches.length === 0 && <li className="px-2 py-3 text-sm text-muted">No instrument matches.</li>}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
