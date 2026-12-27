import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  Bell,
  BookOpen,
  Calculator,
  Calendar,
  CandlestickChart,
  CircleDollarSign,
  ClipboardList,
  Compass,
  FileText,
  FlaskConical,
  Gem,
  Inbox,
  Landmark,
  Layers,
  LayoutGrid,
  LifeBuoy,
  Lightbulb,
  LineChart,
  MessagesSquare,
  Moon,
  Newspaper,
  PanelsTopLeft,
  ScanSearch,
  Settings,
  Shield,
  Star,
  Sun,
  UserRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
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
import { Mark } from "@/components/auth-frame";
import { DeskTour } from "@/components/tour";

const InsideShell = createContext(false);

const ICONS: Record<string, LucideIcon> = {
  Board: LayoutGrid,
  Workspace: PanelsTopLeft,
  Account: Landmark,
  Watchlist: Star,
  "All markets": LineChart,
  Screener: ScanSearch,
  Scanner: Compass,
  Forex: CircleDollarSign,
  Gold: Gem,
  Silver: Gem,
  Metals: Layers,
  Chart: CandlestickChart,
  Analysis: LineChart,
  Intelligence: Compass,
  Timeframes: Layers,
  Lab: FlaskConical,
  Report: FileText,
  Community: MessagesSquare,
  Alerts: Bell,
  Ideas: Lightbulb,
  Calendar: Calendar,
  News: Newspaper,
  Calculators: Calculator,
  Journal: BookOpen,
  Blotter: ClipboardList,
  Holdings: Landmark,
  Funds: Wallet,
  Inbox: Inbox,
  Help: LifeBuoy,
  Preferences: Settings,
  Profile: UserRound,
  Admin: Shield,
};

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

const DOCK = [
  { to: "/markets", label: "Markets" },
  { to: "/forex", label: "Forex" },
  { to: "/trade/$symbol", label: "Chart", params: { symbol: "XAUUSD" } },
  { to: "/gold", label: "Gold" },
] as const;

function zone(timeZone: string, now: Date) {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(now);
}

function activePath(path: string, to: string) {
  if (to === "/") return path === "/";
  const base = to.split("/$")[0] ?? to;
  return path === base || path.startsWith(`${base}/`);
}

function NavIcon({ label }: { label: string }) {
  const Icon = ICONS[label] ?? LayoutGrid;
  return <Icon className="nav-icon" strokeWidth={1.5} aria-hidden />;
}

/** Persistent chrome. Mounted once by the pathless layout so navigation does not rebuild the sidebar. */
export function ShellFrame({ children }: { children: ReactNode }) {
  const { user } = useCurrentUserState();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const [equity, setEquity] = useState<number | null>(null);
  const [role, setRole] = useState<"user" | "admin" | null>(null);
  const [unread, setUnread] = useState(0);
  const [locale, setLocale] = useState("en");
  const [experience, setExperience] = useState<Experience | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [more, setMore] = useState(false);
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const moreRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);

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
      setEquity(null);
      setRole(null);
      setUnread(0);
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
        if (!cancel) setUnread(gate.unread);
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [user?.id, path]);

  useEffect(() => {
    if (!more) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMore(false);
    };
    window.addEventListener("keydown", onKey);
    moreRef.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [more]);

  useEffect(() => {
    setMore(false);
  }, [path]);

  const open = fxMarketOpen(now);
  const sessions = activeSessions(now);
  const activeGroup = GROUPS.find((group) => group.items.some((item) => activePath(path, item.to)))?.label;

  function groupOpen(label: string) {
    if (label in opened) return opened[label];
    return label === activeGroup;
  }

  return (
    <InsideShell.Provider value={true}>
      <div className="desk min-h-screen text-fg">
        <a href="#desk-main" className="skip-link">
          Skip to content
        </a>
        <div className="lg:grid lg:grid-cols-[248px_minmax(0,1fr)] xl:grid-cols-[248px_minmax(0,1fr)]">
          <aside className="sticky top-0 hidden h-screen flex-col border-e border-line bg-bg/80 px-3 py-5 backdrop-blur lg:flex">
            <Link to="/" className="flex items-center gap-2.5 px-2">
              <Mark />
              <span className="text-sm tracking-wide">TradePro Elite</span>
            </Link>
            <p className="mt-3 px-2 text-xs leading-5 text-faint">Paper book. No live order leaves this desk.</p>
            <nav ref={navRef} className="mt-6 flex-1 space-y-4 overflow-y-auto" aria-label="Desk">
              {GROUPS.map((group) => {
                const shown = groupOpen(group.label);
                return (
                  <div key={group.label}>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between px-2 py-1 text-[0.68rem] uppercase tracking-[0.18em] text-faint"
                      aria-expanded={shown}
                      onClick={() => setOpened((current) => ({ ...current, [group.label]: !shown }))}
                    >
                      {group.label}
                      <span aria-hidden>{shown ? "–" : "+"}</span>
                    </button>
                    {shown && (
                      <div className="mt-1 space-y-0.5">
                        {group.items.map((item) => {
                          const on = activePath(path, item.to);
                          return (
                            <Link
                              key={item.label}
                              to={item.to}
                              params={"params" in item ? item.params : undefined}
                              className={cn("nav-link", on && "is-on")}
                              aria-current={on ? "page" : undefined}
                            >
                              <NavIcon label={item.label} />
                              <span>{navLabel(locale, item.label)}</span>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
              {role === "admin" && (
                <Link to="/admin" className={cn("nav-link", path.startsWith("/admin") && "is-on")} aria-current={path.startsWith("/admin") ? "page" : undefined}>
                  <NavIcon label="Admin" />
                  <span>Admin</span>
                </Link>
              )}
            </nav>
          </aside>
          <div className="min-w-0">
            <header className="sticky top-0 z-30 border-b border-line bg-bg/80 backdrop-blur-md">
              <div className="flex h-14 items-center gap-2 px-3 lg:h-16 sm:px-4">
                <Link to="/" className="flex shrink-0 items-center gap-2 lg:hidden" aria-label="TradePro Elite">
                  <Mark />
                </Link>
                <MarketSearch />
                <CommandSearch />
                <div className="ms-auto flex shrink-0 items-center gap-1.5 text-xs text-muted">
                  <span className={cn("meta-pill hidden sm:inline-flex", open ? "text-up" : "text-muted")} title={open ? "FX open" : "FX closed"}>
                    <span className={cn("status-dot", open ? "is-up" : "is-down")} aria-hidden />
                    <span className="hidden lg:inline">{open ? "FX open" : "FX closed"}</span>
                  </span>
                  <span className="status-dot sm:hidden" data-state={open ? "up" : "down"} title={open ? "FX open" : "FX closed"} />
                  <span className="meta-pill hidden xl:inline-flex">{sessions.join(" · ") || "—"}</span>
                  <span className="num hidden lg:inline">LN {zone("Europe/London", now)}</span>
                  <span className="num hidden md:inline">NY {zone("America/New_York", now)}</span>
                  {user && equity != null && <span className="num hidden text-fg md:inline">{fmt(equity)}</span>}
                  <ThemeToggle />
                  <Link to="/inbox" className="meta-pill relative hidden text-fg sm:inline-flex" aria-label={unread > 0 ? `Inbox, ${unread} unread` : "Inbox"}>
                    <Inbox className="h-4 w-4" strokeWidth={1.5} aria-hidden />
                    {unread > 0 && <span className="ms-1 num">{unread}</span>}
                  </Link>
                  <UserButton />
                </div>
              </div>
            </header>
            <main id="desk-main" className="pb-28 lg:pb-10">
              {children}
            </main>
          </div>
        </div>
        <nav className="dock lg:hidden" aria-label="Primary">
          {DOCK.map((item) => {
            const on = activePath(path, item.to);
            return (
              <Link key={item.label} to={item.to} params={"params" in item ? item.params : undefined} aria-current={on ? "page" : undefined} className={on ? "is-on" : undefined}>
                <NavIcon label={item.label === "Markets" ? "All markets" : item.label} />
                <span>{navLabel(locale, item.label)}</span>
              </Link>
            );
          })}
          <button type="button" onClick={() => setMore(true)} aria-expanded={more} aria-haspopup="dialog">
            <Layers className="nav-icon" strokeWidth={1.5} aria-hidden />
            <span>More</span>
          </button>
        </nav>
        {more && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <button type="button" className="absolute inset-0 bg-bg/70" aria-label="Close menu" onClick={() => setMore(false)} />
            <div
              ref={moreRef}
              role="dialog"
              aria-modal="true"
              aria-label="All desks"
              tabIndex={-1}
              className="sheet absolute inset-x-0 bottom-0 max-h-[78vh] overflow-y-auto p-3"
            >
              {GROUPS.map((group) => (
                <div key={group.label} className="mb-3">
                  <p className="px-2 text-[0.68rem] uppercase tracking-[0.18em] text-faint">{group.label}</p>
                  {group.items.map((item) => (
                    <Link
                      key={item.label}
                      to={item.to}
                      params={"params" in item ? item.params : undefined}
                      className="nav-link"
                      onClick={() => setMore(false)}
                    >
                      <NavIcon label={item.label} />
                      {navLabel(locale, item.label)}
                    </Link>
                  ))}
                </div>
              ))}
              {role === "admin" && (
                <Link to="/admin" className="nav-link" onClick={() => setMore(false)}>
                  <NavIcon label="Admin" />
                  Admin
                </Link>
              )}
            </div>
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
    </InsideShell.Provider>
  );
}

export function AppShell({ children, requireAuth = false }: { children: ReactNode; requireAuth?: boolean }) {
  const inside = useContext(InsideShell);
  const gate = (
    <AuthGate requireAuth={requireAuth}>
      {children}
    </AuthGate>
  );
  if (inside) return gate;
  return <ShellFrame>{gate}</ShellFrame>;
}

function AuthGate({ children, requireAuth }: { children: ReactNode; requireAuth: boolean }) {
  const { user, isPending } = useCurrentUserState();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const [mfa, setMfa] = useState<boolean | null>(null);
  const [code, setCode] = useState("");

  useEffect(() => {
    if (!user || !requireAuth) return;
    let cancel = false;
    getAccessGate()
      .then((gate) => {
        if (cancel) return;
        setMfa(gate.totpEnabled && !gate.mfaFresh);
      })
      .catch(() => {
        if (!cancel) setMfa(false);
      });
    return () => {
      cancel = true;
    };
  }, [user?.id, path, requireAuth]);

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
    return <div className="grid min-h-[40vh] place-items-center text-muted">Opening the desk…</div>;
  }
  if (requireAuth && !user) return <RedirectToSignIn />;
  if (requireAuth && mfa) {
    return (
      <form onSubmit={submitMfa} className="panel mx-auto mt-10 max-w-sm space-y-3 p-5">
        <h1>Authenticator</h1>
        <p className="text-sm text-muted">This account asks for a 6-digit code from the authenticator app before the paper book opens. It is not an SMS code.</p>
        <label className="block text-sm">
          <span className="mb-1 block text-xs text-muted">Authenticator code</span>
          <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" className="field" placeholder="6-digit code" />
        </label>
        <button type="submit" className="btn btn-primary w-full">Continue</button>
      </form>
    );
  }
  return children;
}

function ThemeToggle() {
  const [light, setLight] = useState(false);
  useEffect(() => {
    setLight(document.documentElement.dataset.theme === "light");
  }, []);
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={light ? "Switch to dark theme" : "Switch to light theme"}
      onClick={() => {
        const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
        if (next === "light") document.documentElement.dataset.theme = "light";
        else delete document.documentElement.dataset.theme;
        localStorage.setItem("tpe-theme", next);
        setLight(next === "light");
        window.dispatchEvent(new Event("tpe-theme"));
      }}
    >
      {light ? <Moon className="h-4 w-4" strokeWidth={1.5} /> : <Sun className="h-4 w-4" strokeWidth={1.5} />}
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

function useOverlayFocus(open: boolean, inputRef: { current: HTMLInputElement | null }) {
  const last = useRef<HTMLElement | null>(null);
  const was = useRef(false);
  useEffect(() => {
    if (open) {
      was.current = true;
      last.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      inputRef.current?.focus();
      return;
    }
    if (was.current) last.current?.focus?.();
  }, [open, inputRef]);
}

function CommandSearch() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useOverlayFocus(open, inputRef);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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
  const choices: { key: string; label: string; hint: string; run: () => void }[] = [
    ...markets.map((item) => ({
      key: item.symbol,
      label: item.display,
      hint: item.name,
      run: () => {
        setOpen(false);
        void navigate({ to: "/trade/$symbol", params: { symbol: item.symbol } });
      },
    })),
    ...articles.map((article) => ({
      key: article.id,
      label: `Help · ${article.title}`,
      hint: "Help",
      run: () => {
        setOpen(false);
        void navigate({ to: "/help" });
      },
    })),
    ...pages.map((item) => ({
      key: item.to,
      label: item.label,
      hint: "Page",
      run: () => {
        setOpen(false);
        void navigate({ to: item.to });
      },
    })),
  ];

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="hidden h-11 items-center rounded-full border border-line-strong px-3 text-xs text-muted md:inline-flex">
        Jump
        <span className="ms-2 text-faint">⌘K</span>
      </button>
      {open && (
        <div className="overlay" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Jump"
            className="panel mx-auto w-full max-w-lg p-3"
            onClick={(event) => event.stopPropagation()}
          >
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setCursor(0);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") setOpen(false);
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setCursor((value) => Math.min(choices.length - 1, value + 1));
                }
                if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setCursor((value) => Math.max(0, value - 1));
                }
                if (event.key === "Enter" && choices[cursor]) {
                  event.preventDefault();
                  choices[cursor].run();
                }
              }}
              placeholder="Symbol or page"
              className="field"
              aria-activedescendant={choices[cursor] ? `jump-${cursor}` : undefined}
            />
            <ul className="mt-2" role="listbox">
              {!q && recent.slice(0, 4).map((item) => (
                <li key={item} className="px-2 py-1 text-xs text-faint">Recent · {item}</li>
              ))}
              {choices.map((item, index) => (
                <li key={item.key} id={`jump-${index}`} role="option" aria-selected={index === cursor}>
                  <button type="button" className={cn("flex w-full justify-between rounded-md px-2 py-2 text-start text-sm", index === cursor && "bg-raised")} onClick={item.run}>
                    <span>{item.label}</span>
                    <span className="text-xs text-muted">{item.hint}</span>
                  </button>
                </li>
              ))}
              {choices.length === 0 && <li className="px-2 py-3 text-sm text-muted">No match.</li>}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}

function MarketSearch() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useOverlayFocus(open, inputRef);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (event.key === "/" && !typing) {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const matches = INSTRUMENTS.filter((item) => `${item.display} ${item.name} ${item.symbol}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="hidden h-11 items-center gap-2 rounded-xl border border-line-strong bg-surface px-3 text-xs text-muted sm:inline-flex">
        Search markets
        <span className="rounded-md bg-raised px-1.5 py-0.5 text-faint">/</span>
      </button>
      <button type="button" onClick={() => setOpen(true)} className="icon-btn sm:hidden" aria-label="Search markets">
        <ScanSearch className="h-4 w-4" strokeWidth={1.5} />
      </button>
      {open && (
        <div className="overlay" onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="Search markets" className="panel mx-auto w-full max-w-lg p-3" onClick={(event) => event.stopPropagation()}>
            <label className="block text-sm">
              <span className="sr-only">Instrument</span>
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setCursor(0);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setOpen(false);
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setCursor((value) => Math.min(matches.length - 1, value + 1));
                  }
                  if (event.key === "ArrowUp") {
                    event.preventDefault();
                    setCursor((value) => Math.max(0, value - 1));
                  }
                  if (event.key === "Enter" && matches[cursor]) {
                    event.preventDefault();
                    const symbol = matches[cursor].symbol;
                    setOpen(false);
                    void navigate({ to: "/trade/$symbol", params: { symbol } });
                  }
                }}
                placeholder="EUR, gold, Nikkei…"
                className="field"
              />
            </label>
            <ul className="mt-2" role="listbox">
              {matches.map((item, index) => (
                <li key={item.symbol} role="option" aria-selected={index === cursor}>
                  <button
                    type="button"
                    className={cn("flex w-full items-center justify-between rounded-md px-2 py-2 text-start text-sm", index === cursor && "bg-raised")}
                    onClick={() => {
                      setOpen(false);
                      void navigate({ to: "/trade/$symbol", params: { symbol: item.symbol } });
                    }}
                  >
                    <span>{item.display}</span>
                    <span className="text-xs text-muted">{item.name}</span>
                  </button>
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
