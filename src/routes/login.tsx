import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AuthFrame, Field, PasswordField, inputClass } from "@/components/auth-frame";
import { GROK_PROVIDERS, authEnabled, signIn } from "@/lib/auth/client";
import { emailAuth } from "@/lib/email-auth";
import { guardLogin, recordFailedLogin, recordSuccessfulLogin, getExperience } from "@/lib/api";
import { applyExperience } from "@/lib/experience";

export const Route = createFileRoute("/login")({ component: LoginPage });

function LoginPage() {
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    let email = identifier.trim();
    try {
      const resolved = await guardLogin({ data: { identifier } });
      email = resolved.email;
      await emailAuth("sign-in/email", { email, password, rememberMe: remember });
      try {
        await recordSuccessfulLogin();
      } catch {
        /* the session is valid even if the audit row fails */
      }
      toast.success("Signed in");
      try {
        const prefs = await getExperience();
        applyExperience(prefs);
        const resume = prefs.onboarded ? prefs.resume : "/setup";
        if (resume === "/setup") await navigate({ to: "/setup" });
        else if (resume === "/") await navigate({ to: "/" });
        else if (resume === "/intel") await navigate({ to: "/intel" });
        else if (resume === "/forex") await navigate({ to: "/forex" });
        else if (resume === "/gold") await navigate({ to: "/gold" });
        else if (resume === "/workspace") await navigate({ to: "/workspace" });
        else if (resume === "/markets") await navigate({ to: "/markets" });
        else if (resume.startsWith("/trade/")) await navigate({ to: "/trade/$symbol", params: { symbol: resume.split("/")[2] || "XAUUSD" } });
        else await navigate({ to: "/dashboard" });
      } catch {
        await navigate({ to: "/dashboard" });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Sign-in failed";
      if (email.includes("@") && !/locked|too many|do not match|enter your/i.test(message)) {
        void recordFailedLogin({ data: { email } }).catch(() => undefined);
      }
      setError(message);
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthFrame title="Sign in" subtitle="Email or username. The paper book stays on this account.">
      {!authEnabled && <p className="text-sm text-muted">Sign-in is disabled.</p>}
      {authEnabled && (
        <div className="space-y-3">
          {GROK_PROVIDERS.map((provider) => (
            <button
              key={provider.providerId}
              type="button"
              className="h-11 w-full rounded-md border border-line bg-bg text-sm font-medium hover:bg-raised"
              onClick={() => {
                void signIn(provider.providerId, { callbackURL: "/dashboard" }).catch((err: unknown) => {
                  toast.error(err instanceof Error ? err.message : "Sign-in failed");
                });
              }}
            >
              Continue with {provider.label}
            </button>
          ))}
          <div className="flex items-center gap-3 text-xs text-faint">
            <span className="h-px flex-1 bg-line" />
            or email
            <span className="h-px flex-1 bg-line" />
          </div>
          <form className="space-y-3" onSubmit={onSubmit}>
            <Field label="Email or username">
              <input className={inputClass} autoComplete="username" required value={identifier} onChange={(e) => setIdentifier(e.target.value)} />
            </Field>
            <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="current-password" />
            <label className="flex items-center gap-2 text-sm text-muted">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              Remember me on this browser
            </label>
            {error && <p className="text-sm text-down">{error}</p>}
            <button type="submit" disabled={pending} className="h-11 w-full rounded-full bg-gold text-sm font-medium text-bg disabled:opacity-60">
              {pending ? "Signing in…" : "Sign in"}
            </button>
          </form>
          <p className="flex justify-between text-sm text-muted">
            <Link to="/forgot" className="hover:text-fg">Forgot password</Link>
            <Link to="/register" className="hover:text-fg">Create account</Link>
          </p>
          <p className="text-sm text-muted">
            <Link to="/welcome" className="hover:text-fg">Back to welcome</Link>
          </p>
        </div>
      )}
    </AuthFrame>
  );
}
