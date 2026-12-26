import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/legal")({ component: LegalPage });

function LegalPage() {
  return (
    <main className="mx-auto min-h-screen max-w-2xl px-4 py-10 text-fg">
      <Link to="/welcome" className="text-sm text-gold">TradePro Elite</Link>
      <h1 className="mt-4 text-3xl font-semibold">Terms and privacy</h1>
      <div className="mt-6 space-y-4 text-sm leading-6 text-muted">
        <p>TradePro Elite is a paper-trading desk. Balances, orders, and profit figures are simulated. They are not bank deposits, not broker positions, and not an offer to trade real markets.</p>
        <p>You are responsible for the password on your account. Do not reuse a password from a real brokerage. Optional authenticator codes stay on this server only so the desk can check them. They are not sent to a phone network.</p>
        <p>The desk stores your name, username, email, optional phone, country, and the paper book attached to that account. Other users cannot read that book. There is no outbound mail server in this deployment, so verification and reset codes are shown on screen to the person who requested them.</p>
        <p>Market prices come from public feeds and can be delayed or missing. A missing quote is shown as missing. The desk does not invent a price.</p>
        <p>You can delete the account from Profile. That removes the paper book tied to it. The first account is an administrator. The last administrator cannot be deleted until another administrator exists.</p>
      </div>
      <p className="mt-8 text-sm">
        <Link to="/register" className="text-gold">Back to create account</Link>
      </p>
    </main>
  );
}
