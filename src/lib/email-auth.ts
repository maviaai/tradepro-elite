const BEARER_KEY = "grok-auth.bearer-token";

type AuthPayload = { message?: string; token?: string };

/** Email/password against this app's Better Auth. Stores the preview bearer token. */
export async function emailAuth(path: "sign-in/email" | "sign-up/email", body: Record<string, unknown>) {
  const res = await fetch(`/api/auth/${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as AuthPayload;
  if (!res.ok) throw new Error(data.message || "Authentication failed");
  const token = res.headers.get("set-auth-token") || data.token || null;
  if (token) {
    try {
      sessionStorage.setItem(BEARER_KEY, token);
    } catch {
      /* ignore private mode */
    }
  }
  try {
    const { authClient } = await import("@/lib/auth/client");
    await authClient.getSession();
  } catch {
    /* the cookie or bearer is still stored; the next load reads it */
  }
  return data;
}
