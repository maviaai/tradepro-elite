import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { GROK_PROVIDERS, authEnabled, signIn } from "@/lib/auth/client";
import { emailAuth } from "@/lib/email-auth";
import { guardLogin, recordFailedLogin, recordSuccessfulLogin, getExperience } from "@/lib/api";
import { applyExperience } from "@/lib/experience";

export const Route = createFileRoute("/login")({ component: LoginPage });

function LoginPage() {
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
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
      await emailAuth("sign-in/email", { email, password, rememberMe: true });
      try {
        await recordSuccessfulLogin();
      } catch {
        /* ignore audit failure */
      }
      toast.success("Signed in");
      try {
        const prefs = await getExperience();
        applyExperience(prefs);
        await navigate({ to: prefs.onboarded ? "/" : "/setup" });
      } catch {
        await navigate({ to: "/" });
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
    <main className="min-h-screen bg-white text-black flex flex-col items-center px-6 pt-16 pb-10">
      {/* Logo matching mockup */}
      <div className="text-4xl font-bold tracking-tight mb-2">EP.</div>
      <h1 className="text-2xl font-semibold mb-10">Welcome to Elite Pro</h1>

      <form onSubmit={onSubmit} className="w-full max-w-sm space-y-4">
        <input
          type="text"
          placeholder="Email or username"
          autoComplete="username"
          required
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          className="w-full h-12 rounded-2xl bg-gray-100 px-4 text-base outline-none placeholder:text-gray-400"
        />
        <input
          type="password"
          placeholder="Password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full h-12 rounded-2xl bg-gray-100 px-4 text-base outline-none placeholder:text-gray-400"
        />

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={pending}
          className="w-full h-12 rounded-2xl bg-black text-white font-medium disabled:opacity-60"
        >
          {pending ? "Signing in…" : "Log in"}
        </button>
      </form>

      <Link
        to="/register"
        className="mt-4 w-full max-w-sm h-12 rounded-2xl bg-violet-600 text-white font-medium flex items-center justify-center"
      >
        Create account
      </Link>

      {authEnabled && (
        <div className="mt-6 w-full max-w-sm space-y-3">
          {GROK_PROVIDERS.map((provider) => (
            <button
              key={provider.providerId}
              type="button"
              className="w-full h-12 rounded-2xl bg-gray-100 text-black font-medium"
              onClick={() => {
                void signIn(provider.providerId, { callbackURL: "/" }).catch((err: unknown) => {
                  toast.error(err instanceof Error ? err.message : "Sign-in failed");
                });
              }}
            >
              Continue with {provider.label}
            </button>
          ))}
        </div>
      )}

      <p className="mt-8 text-sm text-gray-500">
        <Link to="/forgot" className="underline">Forgot password?</Link>
      </p>
    </main>
  );
}
