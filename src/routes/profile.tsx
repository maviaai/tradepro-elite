import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { confirmEmailCode, getDashboard, sendVerificationCode, updateProfileName } from "@/lib/api";
import { authClient } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { passwordError } from "@/lib/format";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/profile")({ component: ProfilePage });

function ProfilePage() {
  const { user } = useCurrentUserState();
  const book = usePoll(user?.id ?? "profile", 20000, () => getDashboard());
  const profile = book.data?.profile;
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [shown, setShown] = useState<string | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (profile && !name) setName(profile.displayName);
  }, [profile, name]);

  useEffect(() => {
    const stored = sessionStorage.getItem("tradepro.verify-code");
    if (stored) setShown(stored);
  }, []);

  async function saveName(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    try {
      await updateProfileName({ data: { name } });
      toast.success("Profile updated");
      book.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setPending(false);
    }
  }

  async function issue() {
    try {
      const issued = await sendVerificationCode();
      setShown(issued.code);
      sessionStorage.setItem("tradepro.verify-code", issued.code);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not issue a code");
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    try {
      await confirmEmailCode({ data: { code } });
      sessionStorage.removeItem("tradepro.verify-code");
      setShown(null);
      toast.success("Email marked verified");
      book.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Verification failed");
    }
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    const problem = passwordError(next);
    if (problem) {
      toast.error(problem);
      return;
    }
    const result = await authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: false });
    if (result.error) {
      toast.error(result.error.message || "Could not change password. Social accounts have no password.");
      return;
    }
    setCurrent("");
    setNext("");
    toast.success("Password updated");
  }

  return (
    <AppShell requireAuth>
      <div className="rise mx-auto max-w-xl space-y-4">
        <h1 className="text-2xl font-semibold">Profile</h1>
        {profile && (
          <p className="text-sm text-muted">
            {profile.email || "No email"} · {profile.role} · {profile.status}
            {profile.emailVerified ? " · email verified" : " · email not verified"}
          </p>
        )}
        <form onSubmit={saveName} className="space-y-3 rounded-lg border border-line bg-surface p-4">
          <label className="block text-sm text-muted">
            Display name
            <input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-3 text-fg" />
          </label>
          <button type="submit" disabled={pending} className="h-11 rounded-md bg-gold px-4 font-semibold text-bg disabled:opacity-60">
            Save
          </button>
        </form>
        {profile && !profile.emailVerified && profile.email && (
          <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
            <h2 className="font-semibold">Email verification</h2>
            <p className="text-sm text-muted">
              Outbound email is not configured, so the code is shown here instead of sent. It proves you can read this signed-in session.
            </p>
            {shown && <p className="num rounded-md bg-bg px-3 py-2 text-lg text-gold">{shown}</p>}
            <button type="button" onClick={() => void issue()} className="h-11 rounded-md border border-line px-4 text-sm">
              {shown ? "Issue a new code" : "Show verification code"}
            </button>
            <form onSubmit={verify} className="flex gap-2">
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="8-digit code" className="h-11 flex-1 rounded-md border border-line bg-bg px-3" />
              <button type="submit" className="h-11 rounded-md bg-raised px-4 text-sm font-semibold">Verify</button>
            </form>
          </section>
        )}
        <form onSubmit={changePassword} className="space-y-3 rounded-lg border border-line bg-surface p-4">
          <h2 className="font-semibold">Change password</h2>
          <p className="text-xs text-faint">Only for email accounts. The hash is stored by Better Auth, not in plaintext.</p>
          <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="Current password" className="h-11 w-full rounded-md border border-line bg-bg px-3" />
          <input type="password" value={next} onChange={(e) => setNext(e.target.value)} placeholder="New password" className="h-11 w-full rounded-md border border-line bg-bg px-3" />
          <button type="submit" className="h-11 rounded-md bg-raised px-4 font-semibold">Update password</button>
        </form>
      </div>
    </AppShell>
  );
}
