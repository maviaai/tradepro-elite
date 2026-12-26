import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AuthFrame, Field, inputClass } from "@/components/auth-frame";
import { GROK_PROVIDERS, authEnabled, signIn } from "@/lib/auth/client";
import { emailAuth } from "@/lib/email-auth";

export const Route = createFileRoute("/login")({ component: LoginPage });

function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      await emailAuth("sign-in/email", { email: email.trim(), password, rememberMe: true });
      toast.success("Signed in");
      await navigate({ to: "/dashboard" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthFrame title="Sign in" subtitle="Email, Google, or X. Paper funds stay on this account and never leave the desk.">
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
            <Field label="Email">
              <input className={inputClass} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label="Password">
              <input className={inputClass} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            {error && <p className="text-sm text-down">{error}</p>}
            <button type="submit" disabled={pending} className="h-11 w-full rounded-md bg-gold font-semibold text-bg disabled:opacity-60">
              {pending ? "Signing in…" : "Sign in"}
            </button>
          </form>
          <p className="flex justify-between text-sm text-muted">
            <Link to="/forgot" className="hover:text-fg">Forgot password</Link>
            <Link to="/register" className="hover:text-fg">Create account</Link>
          </p>
        </div>
      )}
    </AuthFrame>
  );
}
