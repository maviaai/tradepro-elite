import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AuthFrame, Field, PasswordField, inputClass } from "@/components/auth-frame";
import { confirmPasswordReset, requestPasswordReset } from "@/lib/api";
import { passwordError } from "@/lib/format";

export const Route = createFileRoute("/forgot")({ component: ForgotPage });

function ForgotPage() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [issued, setIssued] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function requestCode(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = await requestPasswordReset({ data: { email } });
      setNote(result.message);
      setIssued(result.code);
      if (result.code) setCode(result.code);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start reset");
    } finally {
      setPending(false);
    }
  }

  async function reset(event: FormEvent) {
    event.preventDefault();
    const problem = passwordError(password) || (password !== confirm ? "Passwords do not match" : null);
    if (problem) {
      setError(problem);
      return;
    }
    setPending(true);
    setError(null);
    try {
      await confirmPasswordReset({ data: { email, code, password } });
      toast.success("Password updated. Sign in with the new one.");
      setPassword("");
      setConfirm("");
      setIssued(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthFrame
      title="Reset password"
      subtitle="No mail server is configured, so a reset code is shown here instead of emailed. It expires in 15 minutes."
    >
      <form className="space-y-3" onSubmit={requestCode}>
        <Field label="Email">
          <input className={inputClass} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <button type="submit" disabled={pending} className="h-11 w-full rounded-md border border-line font-medium hover:bg-raised disabled:opacity-60">
          {pending ? "Checking…" : "Show reset code"}
        </button>
      </form>
      {note && <p className="mt-3 text-sm text-muted">{note}</p>}
      {issued && (
        <p className="num mt-2 rounded-md bg-bg px-3 py-2 text-lg text-gold">
          {issued}
        </p>
      )}
      <form className="mt-4 space-y-3" onSubmit={reset}>
        <Field label="8-digit code">
          <input className={inputClass} inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} required />
        </Field>
        <PasswordField label="New password" value={password} onChange={setPassword} autoComplete="new-password" />
        <PasswordField label="Confirm password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
        {error && <p className="text-sm text-down">{error}</p>}
        <button type="submit" disabled={pending} className="h-11 w-full rounded-md bg-gold font-semibold text-bg disabled:opacity-60">
          Update password
        </button>
      </form>
      <p className="mt-4 text-sm text-muted">
        <Link to="/login" className="text-fg">Back to sign in</Link>
        {" · "}
        <Link to="/welcome" className="text-fg">Welcome</Link>
      </p>
    </AuthFrame>
  );
}
