import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AuthFrame, Field, PasswordField, inputClass } from "@/components/auth-frame";
import { completeIdentity, sendVerificationCode } from "@/lib/api";
import { emailAuth } from "@/lib/email-auth";
import { passwordError } from "@/lib/format";
import { COUNTRIES, countryError, phoneError, usernameError } from "@/lib/identity";

export const Route = createFileRoute("/register")({ component: RegisterPage });

function RegisterPage() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("United States");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const problem =
      (name.trim().length < 2 ? "Enter your full name" : null) ||
      usernameError(username) ||
      phoneError(phone) ||
      countryError(country) ||
      passwordError(password) ||
      (password !== confirm ? "Passwords do not match" : null) ||
      (!terms || !privacy ? "Accept the terms and the privacy notice" : null);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setPending(true);
    try {
      await emailAuth("sign-up/email", { name: name.trim(), email: email.trim(), password });
      await completeIdentity({
        data: { name, username, phone, country, terms, privacy },
      });
      try {
        const issued = await sendVerificationCode();
        sessionStorage.setItem("tradepro.verify-code", issued.code);
      } catch {
        /* the account exists even if the code could not be issued */
      }
      toast.success("Account created. 100,000 virtual USD is on the book.");
      await navigate({ to: "/dashboard" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the account");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthFrame
      title="Create your desk"
      subtitle="Passwords are hashed and never stored in plaintext. You start with virtual funds only. The verification code is shown on your profile because no mail server is configured."
    >
      <form className="space-y-3" onSubmit={onSubmit}>
        <Field label="Full name">
          <input className={inputClass} required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </Field>
        <Field label="Username">
          <input className={inputClass} required value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
        </Field>
        <Field label="Email">
          <input className={inputClass} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </Field>
        <Field label="Phone (optional)">
          <input className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
        </Field>
        <Field label="Country">
          <select className={inputClass} value={country} onChange={(e) => setCountry(e.target.value)}>
            {COUNTRIES.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
        </Field>
        <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="new-password" />
        <PasswordField label="Confirm password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
        <p className="text-xs text-faint">At least 8 characters, with a letter and a number.</p>
        <label className="flex items-start gap-2 text-sm text-muted">
          <input type="checkbox" className="mt-1" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
          <span>I agree to the <Link to="/legal" className="text-fg">terms</Link>.</span>
        </label>
        <label className="flex items-start gap-2 text-sm text-muted">
          <input type="checkbox" className="mt-1" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} />
          <span>I agree to the <Link to="/legal" className="text-fg">privacy notice</Link>.</span>
        </label>
        {error && <p className="text-sm text-down">{error}</p>}
        <button type="submit" disabled={pending} className="h-11 w-full rounded-md bg-gold font-semibold text-bg disabled:opacity-60">
          {pending ? "Creating…" : "Create account"}
        </button>
      </form>
      <p className="mt-4 text-sm text-muted">
        Already have an account? <Link to="/login" className="text-fg">Sign in</Link>
      </p>
    </AuthFrame>
  );
}
