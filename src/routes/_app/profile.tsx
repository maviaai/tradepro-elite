import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import {
  beginTotp,
  confirmEmailChange,
  confirmEmailCode,
  confirmTotpSetup,
  deleteAccount,
  exportAccount,
  disableTotpSetup,
  getDashboard,
  getSessions,
  notePasswordChanged,
  requestEmailChange,
  revokeOwnSession,
  sendVerificationCode,
  updateIdentity,
} from "@/lib/api";
import { authClient, signOut } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { passwordError, fmtTime } from "@/lib/format";
import { COUNTRIES, countryError, phoneError, usernameError } from "@/lib/identity";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/profile")({ component: ProfilePage });

function ProfilePage() {
  const navigate = useNavigate();
  const { user } = useCurrentUserState();
  const book = usePoll(user?.id ?? "profile", 20000, () => getDashboard());
  const sessions = usePoll(user?.id ?? "sessions", 30000, () => getSessions());
  const profile = book.data?.profile;
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("");
  const [avatar, setAvatar] = useState("");
  const [code, setCode] = useState("");
  const [shown, setShown] = useState<string | null>(null);
  const [nextEmail, setNextEmail] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [emailShown, setEmailShown] = useState<string | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [totp, setTotp] = useState<{ secret: string; uri: string } | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [phrase, setPhrase] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!profile) return;
    if (!name) setName(profile.displayName);
    if (!username && profile.username) setUsername(profile.username);
    if (!phone && profile.phone) setPhone(profile.phone);
    if (!country) setCountry(profile.country || "United States");
    if (!avatar && profile.avatar) setAvatar(profile.avatar);
  }, [profile, name, username, phone, country, avatar]);

  useEffect(() => {
    const stored = sessionStorage.getItem("tradepro.verify-code");
    if (stored) setShown(stored);
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    const problem = usernameError(username) || phoneError(phone) || (country ? countryError(country) : null);
    if (problem) {
      toast.error(problem);
      return;
    }
    setPending(true);
    try {
      await updateIdentity({ data: { name, username, phone, country, avatar } });
      toast.success("Profile updated");
      book.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setPending(false);
    }
  }

  function onAvatar(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Use an image");
      return;
    }
    if (file.size > 80_000) {
      toast.error("Use an image under 80 KB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setAvatar(String(reader.result ?? ""));
    reader.readAsDataURL(file);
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
    try {
      await notePasswordChanged();
    } catch {
      /* password already changed */
    }
    toast.success("Password updated");
  }

  async function sendEmailCode(event: FormEvent) {
    event.preventDefault();
    try {
      const issued = await requestEmailChange({ data: { email: nextEmail } });
      setEmailShown(issued.code);
      toast.message("The change code is shown here. No email was sent.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not start the change");
    }
  }

  async function applyEmail(event: FormEvent) {
    event.preventDefault();
    try {
      await confirmEmailChange({ data: { email: nextEmail, code: emailCode } });
      setEmailShown(null);
      toast.success("Email updated. Verify the new address.");
      book.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Email change failed");
    }
  }

  async function startTotp() {
    try {
      setTotp(await beginTotp());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not start authenticator setup");
    }
  }

  async function finishTotp(event: FormEvent) {
    event.preventDefault();
    try {
      await confirmTotpSetup({ data: { code: totpCode } });
      setTotp(null);
      setTotpCode("");
      toast.success("Authenticator is on");
      book.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "That code does not match");
    }
  }

  async function turnOff(event: FormEvent) {
    event.preventDefault();
    try {
      await disableTotpSetup({ data: { code: totpCode } });
      setTotpCode("");
      toast.success("Authenticator is off");
      book.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not turn it off");
    }
  }

  async function removeAccount(event: FormEvent) {
    event.preventDefault();
    try {
      await deleteAccount({ data: { phrase, code: totpCode } });
      await signOut();
      toast.success("Account deleted");
      await navigate({ to: "/welcome" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete the account");
    }
  }

  return (
    <AppShell requireAuth>
      <div className="rise mx-auto max-w-xl space-y-4 px-3 py-5">
        <h1 className="text-2xl font-semibold">Profile</h1>
        <div className="flex flex-wrap gap-2 text-sm">
          <button
            type="button"
            className="h-10 rounded-full border border-line px-3"
            onClick={() => {
              void exportAccount()
                .then((data) => {
                  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
                  const link = document.createElement("a");
                  link.href = URL.createObjectURL(blob);
                  link.download = "tradepro-account.json";
                  link.click();
                  URL.revokeObjectURL(link.href);
                })
                .catch((err: unknown) => toast.error(err instanceof Error ? err.message : "Could not export"));
            }}
          >
            Download my data
          </button>
          <Link to="/plan" className="inline-flex h-10 items-center rounded-full border border-line px-3">Plan</Link>
        </div>
        {profile && (
          <div className="flex items-center gap-3 text-sm text-muted">
            {profile.avatar ? (
              <img src={profile.avatar} alt="" className="h-12 w-12 rounded-full object-cover" />
            ) : (
              <span className="grid h-12 w-12 place-items-center rounded-full bg-raised font-semibold text-fg">{profile.displayName.slice(0, 1).toUpperCase()}</span>
            )}
            <p>
              {profile.email || "No email"} · {profile.role} · {profile.status}
              {profile.emailVerified ? " · email verified" : " · email not verified"}
              <span className="block text-xs text-faint">Opened {fmtTime(profile.createdAt)}</span>
            </p>
          </div>
        )}
        <form onSubmit={save} className="space-y-3 rounded-lg border border-line bg-surface p-4">
          <label className="block text-sm text-muted">
            Display name
            <input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-3 text-fg" />
          </label>
          <label className="block text-sm text-muted">
            Username
            <input value={username} onChange={(e) => setUsername(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-3 text-fg" />
          </label>
          <label className="block text-sm text-muted">
            Phone
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-3 text-fg" />
          </label>
          <label className="block text-sm text-muted">
            Country
            <select value={country} onChange={(e) => setCountry(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-3 text-fg">
              {COUNTRIES.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm text-muted">
            Picture
            <input type="file" accept="image/*" className="mt-1 block w-full text-xs" onChange={(e) => onAvatar(e.target.files?.[0])} />
          </label>
          <button type="submit" disabled={pending} className="h-11 rounded-md bg-gold px-4 font-semibold text-bg disabled:opacity-60">
            Save
          </button>
        </form>
        {profile && !profile.emailVerified && profile.email && (
          <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
            <h2 className="font-semibold">Email verification</h2>
            <p className="text-sm text-muted">Outbound email is not configured, so the code is shown here instead of sent.</p>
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
        <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
          <h2 className="font-semibold">Change email</h2>
          <p className="text-xs text-faint">The new address is not active until you enter the on-screen code. It is not emailed.</p>
          <form onSubmit={sendEmailCode} className="flex gap-2">
            <input type="email" value={nextEmail} onChange={(e) => setNextEmail(e.target.value)} placeholder="New email" className="h-11 flex-1 rounded-md border border-line bg-bg px-3" />
            <button type="submit" className="h-11 rounded-md border border-line px-3 text-sm">Code</button>
          </form>
          {emailShown && <p className="num rounded-md bg-bg px-3 py-2 text-lg text-gold">{emailShown}</p>}
          <form onSubmit={applyEmail} className="flex gap-2">
            <input value={emailCode} onChange={(e) => setEmailCode(e.target.value)} placeholder="8-digit code" className="h-11 flex-1 rounded-md border border-line bg-bg px-3" />
            <button type="submit" className="h-11 rounded-md bg-raised px-4 text-sm font-semibold">Update email</button>
          </form>
        </section>
        <form onSubmit={changePassword} className="space-y-3 rounded-lg border border-line bg-surface p-4">
          <h2 className="font-semibold">Change password</h2>
          <p className="text-xs text-faint">Only for email accounts. The hash is stored by Better Auth, not in plaintext.</p>
          <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="Current password" className="h-11 w-full rounded-md border border-line bg-bg px-3" />
          <input type="password" value={next} onChange={(e) => setNext(e.target.value)} placeholder="New password" className="h-11 w-full rounded-md border border-line bg-bg px-3" />
          <button type="submit" className="h-11 rounded-md bg-raised px-4 font-semibold">Update password</button>
        </form>
        <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
          <h2 className="font-semibold">Authenticator</h2>
          <p className="text-sm text-muted">
            Optional. Add the secret to any TOTP app. This desk does not send SMS. If you lose the app, an administrator has to clear it.
          </p>
          {profile?.totpEnabled ? (
            <form onSubmit={turnOff} className="space-y-2">
              <input value={totpCode} onChange={(e) => setTotpCode(e.target.value)} placeholder="Current 6-digit code" className="h-11 w-full rounded-md border border-line bg-bg px-3" />
              <button type="submit" className="h-11 rounded-md border border-line px-4 text-sm">Turn off</button>
            </form>
          ) : (
            <>
              <button type="button" onClick={() => void startTotp()} className="h-11 rounded-md border border-line px-4 text-sm">Start setup</button>
              {totp && (
                <form onSubmit={finishTotp} className="space-y-2">
                  <p className="break-all rounded-md bg-bg px-3 py-2 font-mono text-sm text-gold">{totp.secret}</p>
                  <p className="break-all text-xs text-faint">{totp.uri}</p>
                  <input value={totpCode} onChange={(e) => setTotpCode(e.target.value)} placeholder="6-digit code" className="h-11 w-full rounded-md border border-line bg-bg px-3" />
                  <button type="submit" className="h-11 rounded-md bg-gold px-4 font-semibold text-bg">Confirm</button>
                </form>
              )}
            </>
          )}
        </section>
        <section className="rounded-lg border border-line bg-surface p-4">
          <h2 className="font-semibold">Sessions</h2>
          <ul className="mt-2 divide-y divide-line text-sm">
            {(sessions.data ?? []).map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-3 py-2">
                <span>
                  {row.agent}
                  <span className="block text-xs text-faint">{row.ip || "IP unpublished"} · {fmtTime(row.createdAt)}</span>
                </span>
                <button type="button" className="text-xs text-down" onClick={() => void revokeOwnSession({ data: { id: row.id } }).then(() => sessions.reload()).catch((err: unknown) => toast.error(err instanceof Error ? err.message : "Could not revoke"))}>
                  Revoke
                </button>
              </li>
            ))}
            {sessions.data && sessions.data.length === 0 && <li className="py-2 text-muted">No server session is stored for this sign-in.</li>}
          </ul>
        </section>
        <form onSubmit={removeAccount} className="space-y-3 rounded-lg border border-down/40 p-4">
          <h2 className="font-semibold">Delete account</h2>
          <p className="text-sm text-muted">This removes the paper book on this account. Type DELETE to confirm. The last administrator cannot be deleted.</p>
          <input value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder="DELETE" className="h-11 w-full rounded-md border border-line bg-bg px-3" />
          <button type="submit" className="h-11 rounded-md border border-down/50 px-4 text-sm text-down">Delete account</button>
        </form>
      </div>
    </AppShell>
  );
}
