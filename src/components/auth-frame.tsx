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
    <main className="grid min-h-screen place-items-center bg-bg px-4 py-10 text-fg">
      <div className="w-full max-w-md">
        <Link to="/welcome" className="inline-flex items-center gap-2 text-sm font-semibold tracking-tight">
          <Mark />
          <span className="text-gold">TradePro Elite</span>
        </Link>
        <h1 className="mt-4 text-2xl font-semibold">{title}</h1>
        <p className="mt-1 text-sm text-muted">{subtitle}</p>
        <div className="mt-6 rounded-lg border border-line bg-surface p-4">{children}</div>
        <p className="mt-4 text-xs text-faint">Paper desk · version {APP_VERSION}</p>
      </div>
    </main>
  );
}

export function Mark() {
  return (
    <span className="grid h-8 w-8 place-items-center rounded-md bg-gold text-xs font-semibold text-bg">TE</span>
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
      <span className="mb-1 block text-muted">{label}</span>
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
        <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted" onClick={() => setShow((v) => !v)}>
          {show ? "Hide" : "Show"}
        </button>
      </div>
    </Field>
  );
}

export const inputClass =
  "h-11 w-full rounded-md border border-line bg-bg px-3 text-fg outline-none placeholder:text-faint";
