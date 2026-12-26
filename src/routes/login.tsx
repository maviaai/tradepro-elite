import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AuthFrame, Field, PasswordField, inputClass } from "@/components/auth-frame";
import { GROK_PROVIDERS, authEnabled, signIn } from "@/lib/auth/client";
import { emailAuth } from "@/lib/email-auth";
import { guardLogin, recordFailedLogin, recordSuccessfulLogin } from "@/lib/api";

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
      await navigate({ to: "/dashboard" });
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
    <AuthFrame title="Sign in" subtitle="Use the email or username on the account. Paper funds stay on this book and never leave the desk.">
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
            <button type="submit" disabled={pending} className="h-11 w-full rounded-md bg-gold font-semibold text-bg disabled:opacity-60">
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
