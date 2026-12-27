import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { getDashboard, submitTransfer } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { fmt, fmtTime } from "@/lib/format";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/wallet")({ component: WalletPage });

function WalletPage() {
  const { user } = useCurrentUserState();
  const book = usePoll(user?.id ?? "wallet", 15000, () => getDashboard());
  const [kind, setKind] = useState<"deposit" | "withdrawal">("deposit");
  const [amount, setAmount] = useState("1000");
  const [pending, setPending] = useState(false);
  const data = book.data;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    try {
      await submitTransfer({ data: { kind, amount: Number(amount) } });
      toast.success(kind === "deposit" ? "Virtual USD credited" : "Virtual withdrawal recorded");
      book.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Transfer failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <AppShell requireAuth>
      <div className="mx-auto max-w-xl space-y-4 px-3 py-4">
        <h1 className="text-2xl font-semibold">Funds</h1>
        <p className="text-sm text-muted">Deposits and withdrawals are simulated. They do not move bank money, crypto, or broker balances.</p>
        {data && (
          <section className="grid grid-cols-3 gap-2">
            <Stat label="Equity" value={fmt(data.equity)} />
            <Stat label="Free" value={fmt(data.freeMargin)} />
            <Stat label="Margin" value={fmt(data.marginUsed)} />
          </section>
        )}
        <form onSubmit={onSubmit} className="space-y-3 rounded-lg border border-line bg-surface p-4">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setKind("deposit")} className={kind === "deposit" ? "h-11 rounded-md bg-raised" : "h-11 rounded-md border border-line"}>Deposit</button>
            <button type="button" onClick={() => setKind("withdrawal")} className={kind === "withdrawal" ? "h-11 rounded-md bg-raised" : "h-11 rounded-md border border-line"}>Withdraw</button>
          </div>
          <label className="block text-sm text-muted">Amount (USD)
            <input value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-3" inputMode="decimal" />
          </label>
          <button type="submit" disabled={pending} className="h-11 rounded-md bg-gold px-4 font-semibold text-bg disabled:opacity-60">
            {pending ? "Working…" : "Record simulated transfer"}
          </button>
        </form>
        <ul className="divide-y divide-line rounded-lg border border-line text-sm">
          {data?.ledger.map((row) => (
            <li key={row.id} className="flex justify-between gap-3 px-3 py-2">
              <span>{row.kind}<span className="block text-xs text-faint">{row.note}</span></span>
              <span className="num text-right">{fmt(row.amount)}<span className="block text-xs text-faint">{fmtTime(row.createdAt)}</span></span>
            </li>
          ))}
        </ul>
      </div>
    </AppShell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-lg border border-line bg-surface p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="num mt-1">{value}</p>
    </article>
  );
}
