import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { getDashboard, submitTransfer } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmt, fmtTime } from "@/lib/format";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/wallet")({ component: WalletPage });

function WalletPage() {
  const { user } = useCurrentUserState();
  const book = usePoll(user?.id ?? "wallet", 12000, () => getDashboard());
  const [kind, setKind] = useState<"deposit" | "withdrawal">("deposit");
  const [amount, setAmount] = useState("1000");
  const [pending, setPending] = useState(false);
  const data = book.data;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    try {
      await submitTransfer({ data: { kind, amount: Number(amount) } });
      toast.success(kind === "deposit" ? "Simulated deposit credited" : "Simulated withdrawal recorded");
      book.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Transfer failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <AppShell requireAuth>
      <div className="rise space-y-4">
        <div>
          <h1 className="text-2xl font-semibold">Wallet</h1>
          <p className="text-sm text-muted">Virtual balances only. A deposit here does not receive crypto or fiat.</p>
        </div>
        {book.error && <p className="text-sm text-down">{book.error}</p>}
        {data && (
          <>
            <section className="grid gap-3 sm:grid-cols-3">
              <article className="rounded-lg border border-line bg-surface p-4">
                <p className="text-xs text-muted">Total assets</p>
                <p className="num mt-1 text-xl">{fmt(data.equity)} USDT</p>
              </article>
              <article className="rounded-lg border border-line bg-surface p-4">
                <p className="text-xs text-muted">Available</p>
                <p className="num mt-1 text-xl">{fmt(data.availableValue)} USDT</p>
              </article>
              <article className="rounded-lg border border-line bg-surface p-4">
                <p className="text-xs text-muted">Locked in orders</p>
                <p className="num mt-1 text-xl">{fmt(data.lockedValue)} USDT</p>
              </article>
            </section>
            <div className="grid gap-3 lg:grid-cols-[1fr_20rem]">
              <section className="overflow-x-auto rounded-lg border border-line">
                <table className="w-full text-left text-sm">
                  <thead className="bg-surface text-xs text-muted">
                    <tr>
                      <th className="px-3 py-3 font-medium">Asset</th>
                      <th className="px-3 py-3 font-medium">Available</th>
                      <th className="px-3 py-3 font-medium">Locked</th>
                      <th className="px-3 py-3 font-medium">Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.holdings.map((holding) => (
                      <tr key={holding.asset} className="border-t border-line">
                        <td className="px-3 py-3">{holding.asset}</td>
                        <td className="num px-3 py-3">{fmt(holding.available, holding.asset === "USDT" ? 2 : 6)}</td>
                        <td className="num px-3 py-3">{fmt(holding.locked, holding.asset === "USDT" ? 2 : 6)}</td>
                        <td className="num px-3 py-3">{fmt(holding.value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
              <form onSubmit={onSubmit} className="rounded-lg border border-line bg-surface p-4">
                <h2 className="font-semibold">Simulated transfer</h2>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {(["deposit", "withdrawal"] as const).map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setKind(item)}
                      className={kind === item ? "h-11 rounded-md bg-gold text-sm font-semibold capitalize text-bg" : "h-11 rounded-md border border-line text-sm capitalize"}
                    >
                      {item}
                    </button>
                  ))}
                </div>
                <label className="mt-3 block text-sm text-muted">
                  Amount (USDT)
                  <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-3 text-fg" />
                </label>
                <p className="mt-2 text-xs text-faint">Between 10 and 1,000,000 USDT. Marked simulated in history.</p>
                <button type="submit" disabled={pending} className="mt-3 h-11 w-full rounded-md bg-raised font-semibold disabled:opacity-60">
                  {pending ? "Working…" : kind === "deposit" ? "Credit virtual USDT" : "Record virtual withdrawal"}
                </button>
              </form>
            </div>
            <section className="rounded-lg border border-line bg-surface p-4">
              <h2 className="font-semibold">Deposit and withdrawal history</h2>
              <ul className="mt-3 divide-y divide-line text-sm">
                {data.recentLedger.filter((row) => row.kind === "deposit" || row.kind === "withdrawal" || row.kind === "seed").map((row) => (
                  <li key={row.id} className="flex items-center justify-between py-2">
                    <div>
                      <p className="capitalize">{row.kind}</p>
                      <p className="text-xs text-faint">{row.note}</p>
                    </div>
                    <div className="text-right">
                      <p className="num">{fmt(row.amount)} {row.asset}</p>
                      <p className="text-xs text-faint">{row.simulated ? "Simulated · " : ""}{fmtTime(row.createdAt)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
