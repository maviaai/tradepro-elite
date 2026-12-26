import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AuthFrame, Field, inputClass } from "@/components/auth-frame";
import { sendVerificationCode } from "@/lib/api";
import { emailAuth } from "@/lib/email-auth";
import { passwordError } from "@/lib/format";

export const Route = createFileRoute("/register")({ component: RegisterPage });

function RegisterPage() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const problem = passwordError(password);
    if (name.trim().length < 2) {
      setError("Enter your name");
      return;
    }
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setPending(true);
    try {
      await emailAuth("sign-up/email", { name: name.trim(), email: email.trim(), password });
      try {
        const issued = await sendVerificationCode();
        sessionStorage.setItem("tradepro.verify-code", issued.code);
      } catch {
        /* account exists even if the code could not be issued */
      }
      toast.success("Account created. 100,000 virtual USD is on the book.");
      await navigate({ to: "/profile" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the account");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthFrame
      title="Create your desk"
      subtitle="Passwords are hashed by Better Auth and never stored in plaintext. You start with virtual funds only."
    >
      <form className="space-y-3" onSubmit={onSubmit}>
        <Field label="Name">
          <input className={inputClass} required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </Field>
        <Field label="Email">
          <input className={inputClass} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </Field>
        <Field label="Password">
          <input className={inputClass} type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        </Field>
        <p className="text-xs text-faint">At least 8 characters, with a letter and a number.</p>
        {error && <p className="text-sm text-down">{error}</p>}
        <button type="submit" disabled={pending} className="h-11 w-full rounded-md bg-gold font-semibold text-bg disabled:opacity-60">
          {pending ? "Creating…" : "Create account"}
        </button>
      </form>
      <p className="mt-4 text-sm text-muted">
        Already registered? <Link to="/login" className="text-fg">Sign in</Link>
      </p>
    </AuthFrame>
  );
}
