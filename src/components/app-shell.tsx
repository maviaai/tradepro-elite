import { Link, useRouterState } from "@tanstack/react-router";
import {
  CandlestickChart,
  LayoutDashboard,
  LineChart,
  ListOrdered,
  Shield,
  UserRound,
  Wallet,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { getDashboard } from "@/lib/api";
import { RedirectToSignIn, UserButton } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/format";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/markets", label: "Markets", icon: LineChart },
  { to: "/wallet", label: "Wallet", icon: Wallet },
  { to: "/orders", label: "Orders", icon: ListOrdered },
  { to: "/profile", label: "Profile", icon: UserRound },
] as const;

function Mark() {
  return (
    <span className="grid h-8 w-8 place-items-center rounded-md bg-gold text-bg" aria-hidden="true">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
        <path d="M7 16V8M12 18V6M17 14V10" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export function AppShell({
  children,
  requireAuth = false,
}: {
  children: ReactNode;
  requireAuth?: boolean;
}) {
  const { user, isPending } = useCurrentUserState();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const [equity, setEquity] = useState<number | null>(null);
  const [role, setRole] = useState<"user" | "admin" | null>(null);
  const [more, setMore] = useState(false);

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
    return (
      <div className="grid min-h-screen place-items-center bg-bg text-muted">
        <p>Loading your desk…</p>
      </div>
    );
  }
  if (requireAuth && !user) return <RedirectToSignIn />;

  const active = (to: string) => path === to;
  const tradeActive = path.startsWith("/trade");

  return (
    <div className="min-h-screen bg-bg text-fg">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-bg/95 px-3 backdrop-blur">
        <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <Mark />
          <span>TradePro</span>
        </Link>
        <nav className="hidden items-center gap-1 lg:flex">
          {NAV.slice(0, 2).map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                "rounded-md px-3 py-2 text-sm text-muted hover:bg-raised hover:text-fg",
                active(item.to) && "bg-raised text-fg",
              )}
            >
              {item.label}
            </Link>
          ))}
          <Link
            to="/trade/$symbol"
            params={{ symbol: "BTCUSDT" }}
            className={cn(
              "rounded-md px-3 py-2 text-sm text-muted hover:bg-raised hover:text-fg",
              tradeActive && "bg-raised text-fg",
            )}
          >
            Trade
          </Link>
          {NAV.slice(2).map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                "rounded-md px-3 py-2 text-sm text-muted hover:bg-raised hover:text-fg",
                active(item.to) && "bg-raised text-fg",
              )}
            >
              {item.label}
            </Link>
          ))}
          {role === "admin" && (
            <Link
              to="/admin"
              className={cn(
                "rounded-md px-3 py-2 text-sm text-muted hover:bg-raised hover:text-fg",
                path === "/admin" && "bg-raised text-fg",
              )}
            >
              Admin
            </Link>
          )}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          {equity != null && (
            <span className="num hidden text-sm text-muted sm:inline">
              <span className="text-fg">{fmt(equity)}</span> USDT
            </span>
          )}
          {isPending ? (
            <span className="h-8 w-24 animate-pulse rounded-md bg-raised" />
          ) : user ? (
            <UserButton />
          ) : (
            <Link to="/login" className="rounded-md bg-gold px-3 py-2 text-sm font-semibold text-bg">
              Sign in
            </Link>
          )}
        </div>
      </header>
      <p className="border-b border-line bg-surface px-3 py-2 text-xs text-muted">
        Paper trading only. Balances are virtual. Orders are never sent to an exchange. Deposits and withdrawals are simulated.
      </p>
      <main className="mx-auto w-full max-w-screen-2xl px-3 py-4 pb-24 lg:pb-8">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-bg lg:hidden">
        {NAV.slice(0, 2).map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                "flex h-14 flex-col items-center justify-center gap-1 text-xs text-muted",
                active(item.to) && "text-gold",
              )}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
        <Link
          to="/trade/$symbol"
          params={{ symbol: "BTCUSDT" }}
          className={cn(
            "flex h-14 flex-col items-center justify-center gap-1 text-xs text-muted",
            tradeActive && "text-gold",
          )}
        >
          <CandlestickChart className="h-4 w-4" />
          Trade
        </Link>
        <Link
          to="/wallet"
          className={cn(
            "flex h-14 flex-col items-center justify-center gap-1 text-xs text-muted",
            active("/wallet") && "text-gold",
          )}
        >
          <Wallet className="h-4 w-4" />
          Wallet
        </Link>
        <button
          type="button"
          className="flex h-14 flex-col items-center justify-center gap-1 text-xs text-muted"
          onClick={() => setMore((open) => !open)}
        >
          <ListOrdered className="h-4 w-4" />
          More
        </button>
      </nav>
      {more && (
        <div className="fixed inset-x-3 bottom-16 z-40 rounded-lg border border-line bg-surface p-2 shadow-lg lg:hidden">
          <Link to="/orders" className="block rounded-md px-3 py-3 text-sm hover:bg-raised" onClick={() => setMore(false)}>
            Orders
          </Link>
          <Link to="/profile" className="block rounded-md px-3 py-3 text-sm hover:bg-raised" onClick={() => setMore(false)}>
            Profile
          </Link>
          {role === "admin" && (
            <Link to="/admin" className="flex items-center gap-2 rounded-md px-3 py-3 text-sm hover:bg-raised" onClick={() => setMore(false)}>
              <Shield className="h-4 w-4" /> Admin
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
