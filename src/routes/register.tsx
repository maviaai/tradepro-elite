import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { emailAuth } from "@/lib/email-auth";
import { passwordError } from "@/lib/format";

export const Route = createFileRoute("/register")({ component: RegisterPage });

function RegisterPage() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const problem =
      (name.trim().length < 2 ? "Enter your name" : null) ||
      passwordError(password) ||
      (password !== confirm ? "Passwords do not match" : null);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setPending(true);
    try {
      // Minimal signup — identity can be completed later in profile
      await emailAuth("sign-up/email", {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
      });
      toast.success("Account created. Welcome to Elite Pro.");
      await navigate({ to: "/" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the account");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="min-h-screen bg-white text-black flex flex-col items-center px-6 pt-16 pb-10">
      <div className="text-4xl font-bold tracking-tight mb-2">EP.</div>
      <h1 className="text-2xl font-semibold mb-10">Create account</h1>

      <form onSubmit={onSubmit} className="w-full max-w-sm space-y-4">
        <input
          type="text"
          placeholder="Full name"
          autoComplete="name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full h-12 rounded-2xl bg-gray-100 px-4 text-base outline-none placeholder:text-gray-400"
        />
        <input
          type="email"
          placeholder="Email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full h-12 rounded-2xl bg-gray-100 px-4 text-base outline-none placeholder:text-gray-400"
        />
        <input
          type="password"
          placeholder="Password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full h-12 rounded-2xl bg-gray-100 px-4 text-base outline-none placeholder:text-gray-400"
        />
        <input
          type="password"
          placeholder="Confirm password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          className="w-full h-12 rounded-2xl bg-gray-100 px-4 text-base outline-none placeholder:text-gray-400"
        />

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={pending}
          className="w-full h-12 rounded-2xl bg-violet-600 text-white font-medium disabled:opacity-60"
        >
          {pending ? "Creating…" : "Create account"}
        </button>
      </form>

      <p className="mt-8 text-sm text-gray-500">
        Already have an account?{" "}
        <Link to="/login" className="text-violet-600 font-medium">Log in</Link>
      </p>
    </main>
  );
}
