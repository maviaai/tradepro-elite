import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { getAccessGate, getDashboard, getExperience, saveExperience, verifyTotpCode } from "@/lib/api";
import { RedirectToSignIn, UserButton } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { cn } from "@/lib/cn";
import { applyExperience, safeLanding, type Experience } from "@/lib/experience";
import { fmt } from "@/lib/format";
import { HELP } from "@/lib/help";
import { INSTRUMENTS, activeSessions, fxMarketOpen } from "@/lib/instruments";
import { navLabel } from "@/lib/i18n";
import { DeskTour } from "@/components/tour";

const GROUPS = [
  {
    label: "Desk",
    items: [
      { to: "/", label: "Board" },
      { to: "/workspace", label: "Workspace" },
      { to: "/dashboard", label: "Account" },
      { to: "/watchlist", label: "Watchlist" },
    ],
  },
  {
    label: "Markets",
    items: [
      { to: "/markets", label: "All markets" },
      { to: "/screener", label: "Screener" },
      { to: "/scanner", label: "Scanner" },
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
      { to: "/intel", label: "Intelligence" },
      { to: "/mtf", label: "Timeframes" },
      { to: "/lab", label: "Lab" },
      { to: "/report", label: "Report" },
      { to: "/community", label: "Community" },
      { to: "/alerts", label: "Alerts" },
      { to: "/ideas", label: "Ideas" },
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
      { to: "/holdings", label: "Holdings" },
      { to: "/wallet", label: "Funds" },
      { to: "/inbox", label: "Inbox" },
      { to: "/help", label: "Help" },
      { to: "/preferences", label: "Preferences" },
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
  const [locale, setLocale] = useState("en");
  const [experience, setExperience] = useState<Experience | null>(null);
  const [mfa, setMfa] = useState<boolean | null>(null);
  const [code, setCode] = useState("");
  const [now, setNow] = useState(() => new Date());
  const [more, setMore] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const read = () => setLocale(localStorage.getItem("tpe-locale") || "en");
    read();
    window.addEventListener("tpe-experience", read);
    return () => window.removeEventListener("tpe-experience", read);
  }, []);

  useEffect(() => {
    if (!user) {
      setExperience(null);
      return;
    }
    let cancel = false;
    void getExperience()
      .then((prefs) => {
        if (cancel) return;
        setExperience(prefs);
        applyExperience(prefs);
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [user?.id]);

  useEffect(() => {
    if (!user) return;
    const safe = safeLanding(path);
    if (!safe) return;
    try {
      const recent = JSON.parse(sessionStorage.getItem("tpe-recent") || "[]") as string[];
      sessionStorage.setItem("tpe-recent", JSON.stringify([path, ...recent.filter((item) => item !== path)].slice(0, 6)));
    } catch {
      /* ignore */
    }
    const timer = window.setTimeout(() => {
      void saveExperience({ data: { lastPath: safe } }).catch(() => undefined);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [user?.id, path]);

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
        <aside className="sticky top-0 hidden h-screen flex-col border-r border-line bg-bg/70 px-3 py-5 backdrop-blur lg:flex">
          <Link to="/" className="flex items-center gap-2.5 px-2">
            <Mark />
            <span className="text-sm tracking-wide">TradePro Elite</span>
          </Link>
          <p className="mt-3 px-2 text-xs leading-5 text-faint">Paper book. No live order leaves this desk.</p>
          <nav className="mt-6 flex-1 space-y-5 overflow-y-auto">
            {GROUPS.map((group) => (
              <div key={group.label}>
                <p className="px-2 text-[0.65rem] uppercase tracking-[0.18em] text-faint">{group.label}</p>
                <div className="mt-1.5 space-y-0.5">
                  {group.items.map((item) => {
                    const on = activePath(path, item.to);
                    return (
                      <Link
                        key={item.label}
                        to={item.to}
                        params={"params" in item ? item.params : undefined}
                        className={cn("nav-link", on && "is-on")}
                      >
                        {navLabel(locale, item.label)}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
            {role === "admin" && (
              <Link to="/admin" className={cn("nav-link", path.startsWith("/admin") && "is-on text-gold")}>
                Admin
              </Link>
            )}
          </nav>
        </aside>
        <div className="min-w-0">
          <header className="sticky top-0 z-30 border-b border-line bg-bg/75 backdrop-blur-md">
            <div className="flex h-16 items-center gap-2 px-3 sm:px-4">
              <Link to="/" className="flex items-center gap-2 lg:hidden">
                <Mark />
                <span className="text-sm">TradePro</span>
              </Link>
              <MarketSearch />
              <CommandSearch />
              <div className="ml-auto flex items-center gap-2 text-xs text-muted">
                <span className={cn("meta-pill inline-flex", open ? "text-up" : "text-down")}>{open ? "FX open" : "FX closed"}</span>
                <span className="meta-pill hidden xl:inline-flex">{sessions.join(" · ") || "—"}</span>
                <span className="num hidden lg:inline">LN {zone("Europe/London", now)}</span>
                <span className="num hidden sm:inline">NY {zone("America/New_York", now)}</span>
                {user && equity != null && <span className="num hidden text-fg sm:inline">{fmt(equity)}</span>}
                <ThemeToggle />
                <Link to="/inbox" className="meta-pill hidden text-fg sm:inline-flex">
                  Inbox{unread > 0 ? ` ${unread}` : ""}
                </Link>
                <UserButton />
              </div>
            </div>
          </header>
          <main className="pb-28 lg:pb-8">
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
      <nav className="dock flex lg:hidden">
        {[
          { to: "/markets", label: "Markets" },
          { to: "/forex", label: "Forex" },
          { to: "/trade/$symbol", label: "Chart", params: { symbol: "XAUUSD" } },
          { to: "/gold", label: "Gold" },
        ].map((item) => (
          <Link key={item.label} to={item.to} params={"params" in item ? item.params : undefined}>
            {navLabel(locale, item.label)}
          </Link>
        ))}
        <button type="button" onClick={() => setMore((v) => !v)}>
          More
        </button>
      </nav>
      {more && (
        <div className="fixed inset-x-3 bottom-20 z-40 max-h-[70vh] overflow-y-auto rounded-lg border border-line bg-surface p-2 shadow-2xl lg:hidden">
          {[
            ["/", "Board"],
            ["/workspace", "Workspace"],
            ["/screener", "Screener"],
            ["/scanner", "Scanner"],
            ["/alerts", "Alerts"],
            ["/ideas", "Ideas"],
            ["/holdings", "Holdings"],
            ["/silver", "Silver"],
            ["/metals", "Metals"],
            ["/watchlist", "Watchlist"],
            ["/analysis", "Analysis"],
            ["/intel", "Intelligence"],
            ["/lab", "Lab"],
            ["/community", "Community"],
            ["/calendar", "Calendar"],
            ["/news", "News"],
            ["/risk", "Calculators"],
            ["/journal", "Journal"],
            ["/inbox", "Inbox"],
            ["/dashboard", "Account"],
            ["/orders", "Blotter"],
            ["/wallet", "Funds"],
            ["/profile", "Profile"],
            ["/help", "Help"],
            ["/preferences", "Preferences"],
          ].map(([to, label]) => (
            <Link key={to} to={to} className="block rounded-md px-3 py-3 text-sm" onClick={() => setMore(false)}>
              {navLabel(locale, label)}
            </Link>
          ))}
        </div>
      )}
      {experience && !experience.tourDone && (
        <DeskTour
          onDone={() => {
            setExperience({ ...experience, tourDone: true });
            void saveExperience({ data: { tourDone: true } }).catch(() => undefined);
          }}
        />
      )}
    </div>
  );
}

function Mark() {
  return (
    <span className="grid h-8 w-8 place-items-center rounded-full border border-gold/40 text-[0.62rem] tracking-[0.12em] text-gold" aria-hidden>
      TE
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

const PAGES: { to: "/" | "/workspace" | "/dashboard" | "/watchlist" | "/markets" | "/screener" | "/scanner" | "/forex" | "/gold" | "/silver" | "/calendar" | "/news" | "/journal" | "/alerts" | "/ideas" | "/holdings" | "/profile" | "/plan" | "/intel" | "/mtf" | "/lab" | "/report" | "/community" | "/help" | "/preferences"; label: string }[] = [
  { to: "/", label: "Board" },
  { to: "/workspace", label: "Workspace" },
  { to: "/dashboard", label: "Account" },
  { to: "/watchlist", label: "Watchlist" },
  { to: "/markets", label: "Markets" },
  { to: "/screener", label: "Screener" },
  { to: "/scanner", label: "Scanner" },
  { to: "/intel", label: "Intelligence" },
  { to: "/mtf", label: "Timeframes" },
  { to: "/lab", label: "Lab" },
  { to: "/report", label: "Report" },
  { to: "/community", label: "Community" },
  { to: "/forex", label: "Forex" },
  { to: "/gold", label: "Gold" },
  { to: "/silver", label: "Silver" },
  { to: "/calendar", label: "Calendar" },
  { to: "/news", label: "News" },
  { to: "/journal", label: "Journal" },
  { to: "/alerts", label: "Alerts" },
  { to: "/ideas", label: "Ideas" },
  { to: "/holdings", label: "Holdings" },
  { to: "/preferences", label: "Preferences" },
  { to: "/help", label: "Help" },
  { to: "/profile", label: "Profile" },
  { to: "/plan", label: "Plan" },
];

function CommandSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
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

  const q = query.trim().toLowerCase();
  const pages = PAGES.filter((item) => item.label.toLowerCase().includes(q)).slice(0, 6);
  const markets = INSTRUMENTS.filter((item) => `${item.display} ${item.name} ${item.symbol}`.toLowerCase().includes(q)).slice(0, 6);
  const articles = HELP.filter((article) => `${article.title} ${article.body}`.toLowerCase().includes(q)).slice(0, 4);
  const recent = (() => {
    try {
      return JSON.parse(sessionStorage.getItem("tpe-recent") || "[]") as string[];
    } catch {
      return [];
    }
  })();

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="hidden h-9 items-center rounded-full border border-line px-3 text-xs text-muted md:inline-flex">
        Jump
        <span className="ml-2 text-faint">⌘K</span>
      </button>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-start bg-bg/70 px-3 pt-20" onClick={() => setOpen(false)}>
          <div className="panel mx-auto w-full max-w-lg p-3" onClick={(event) => event.stopPropagation()}>
            <input ref={inputRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Symbol or page" className="h-11 w-full rounded-md border border-line bg-bg px-3" />
            <ul className="mt-2">
              {markets.map((item) => (
                <li key={item.symbol}>
                  <Link to="/trade/$symbol" params={{ symbol: item.symbol }} className="flex justify-between rounded-md px-2 py-2 text-sm hover:bg-raised" onClick={() => setOpen(false)}>
                    <span>{item.display}</span>
                    <span className="text-xs text-muted">{item.name}</span>
                  </Link>
                </li>
              ))}
              {articles.map((article) => (
                <li key={article.id}>
                  <Link to="/help" className="block rounded-md px-2 py-2 text-sm text-muted hover:bg-raised hover:text-fg" onClick={() => setOpen(false)}>
                    Help · {article.title}
                  </Link>
                </li>
              ))}
              {!q && recent.slice(0, 4).map((item) => (
                <li key={item} className="px-2 py-1 text-xs text-faint">Recent · {item}</li>
              ))}
              {pages.map((item) => (
                <li key={item.to}>
                  <Link to={item.to} className="block rounded-md px-2 py-2 text-sm text-muted hover:bg-raised hover:text-fg" onClick={() => setOpen(false)}>
                    {item.label}
                  </Link>
                </li>
              ))}
              {markets.length === 0 && pages.length === 0 && <li className="px-2 py-3 text-sm text-muted">No match.</li>}
            </ul>
          </div>
        </div>
      )}
    </>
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
