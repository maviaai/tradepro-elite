import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { APP_VERSION } from "@/lib/identity";

export function AuthFrame({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <main className="auth-stage text-fg">
      <section className="auth-brand">
        <Link to="/welcome" className="mb-auto flex items-center gap-3">
          <Mark />
          <span className="text-sm tracking-wide">TradePro Elite</span>
        </Link>
        <p className="kicker">Private paper desk</p>
        <h2 className="mt-4">Forex, gold, and silver.</h2>
        <p className="mt-4 max-w-sm text-sm text-muted">Virtual funds only. Published quotes. No order leaves this desk.</p>
        <p className="mt-10 text-xs text-faint">Version {APP_VERSION}</p>
      </section>
      <section className="flex items-center px-4 py-10 sm:px-8">
        <div className="mx-auto w-full max-w-md">
          <Link to="/welcome" className="mb-6 inline-flex items-center gap-2 text-sm lg:hidden">
            <Mark />
            <span>TradePro Elite</span>
          </Link>
          <h1 className="text-4xl">{title}</h1>
          <p className="mt-2 text-sm leading-6 text-muted">{subtitle}</p>
          <div className="mt-6 rounded-lg border border-line p-5">{children}</div>
        </div>
      </section>
    </main>
  );
}

export function Mark() {
  return (
    <svg viewBox="0 0 32 32" className="h-8 w-8 text-gold" aria-hidden>
      <circle cx="16" cy="16" r="14.5" fill="none" stroke="currentColor" strokeWidth="1" />
      <circle cx="16" cy="16" r="10.5" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1" />
      <path d="M11.2 21V11.6h3.05c1.35 0 2.2.72 2.2 1.82s-.85 1.82-2.2 1.82H11.2m3.05 0 2.85 5.76M18.4 21V11.6H22.8M18.4 16.2h3.15" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block text-xs tracking-wide text-muted">{label}</span>
      {children}
    </label>
  );
}

export function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <Field label={label}>
      <div className="relative">
        <input
          className={`${inputClass} pr-16`}
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          required
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted" onClick={() => setShow((v) => !v)}>
          {show ? "Hide" : "Show"}
        </button>
      </div>
    </Field>
  );
}

export const inputClass =
  "h-11 w-full rounded-md border border-line bg-bg px-3 text-fg outline-none placeholder:text-faint";
