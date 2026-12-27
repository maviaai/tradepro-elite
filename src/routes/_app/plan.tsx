import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";

export const Route = createFileRoute("/_app/plan")({ component: PlanPage });

function PlanPage() {
  return (
    <AppShell>
      <div className="mx-auto max-w-xl space-y-4 px-3 py-8">
        <p className="kicker">Membership</p>
        <h1 className="text-4xl">One plan. No card.</h1>
        <p className="text-sm leading-6 text-muted">
          Every signed-in desk is on the free plan. Checkout is not connected, so this page cannot charge a card, start a trial, or renew a subscription. Limits you already have — thirty open alerts, twelve watchlists, six workspaces, twelve chart templates — are product limits, not a paid tier.
        </p>
        <ul className="panel space-y-2 p-4 text-sm">
          <li>Paper book, charts, scanner, and journal are included.</li>
          <li>Premium billing will appear here only after a payment provider is configured.</li>
          <li>Nothing on this screen upgrades or downgrades an account.</li>
        </ul>
        <Link to="/profile" className="text-sm text-gold">Back to profile</Link>
      </div>
    </AppShell>
  );
}
