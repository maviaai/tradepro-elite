import { getSql } from "@/lib/db";
import { iso } from "@/lib/format";
import { isLocale, type LocaleId } from "@/lib/i18n";
import { EXPERIENCE_DEFAULTS, landingFor, safeLanding, type Experience } from "@/lib/experience";

let schemaReady: Promise<void> | null = null;

function ensureSchema() {
  schemaReady ??= (async () => {
    const sql = await getSql();
    await sql.query(`alter table preferences add column if not exists experience text not null default ''`);
    await sql.query(`
      create table if not exists support_tickets (
        id serial primary key,
        user_id text not null,
        category text not null,
        subject text not null,
        status text not null default 'open',
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )
    `);
    await sql.query(`
      create table if not exists support_messages (
        id serial primary key,
        ticket_id integer not null references support_tickets (id) on delete cascade,
        user_id text not null,
        body text not null,
        created_at timestamptz not null default now()
      )
    `);
  })().catch((err) => {
    schemaReady = null;
    throw err;
  });
  return schemaReady;
}

export function ensureExperienceSchema() {
  return ensureSchema();
}

function parseExperience(raw: string): Experience {
  if (!raw) return { ...EXPERIENCE_DEFAULTS };
  try {
    const body = JSON.parse(raw) as Partial<Experience>;
    const locale: LocaleId = body.locale && isLocale(body.locale) ? body.locale : "en";
    return {
      ...EXPERIENCE_DEFAULTS,
      ...body,
      locale,
      markets: Array.isArray(body.markets) ? body.markets.map(String).slice(0, 8) : [],
      lastPath: typeof body.lastPath === "string" ? body.lastPath.slice(0, 80) : "",
      landing: typeof body.landing === "string" ? body.landing.slice(0, 80) : EXPERIENCE_DEFAULTS.landing,
    };
  } catch {
    return { ...EXPERIENCE_DEFAULTS };
  }
}

async function actor(userId: string) {
  const { ensureAccount } = await import("./engine.server");
  const profile = await ensureAccount(userId);
  if (profile.status === "suspended") throw new Error("This account is suspended");
  return profile;
}

export async function readExperience(userId: string): Promise<Experience> {
  await actor(userId);
  await ensureSchema();
  const sql = await getSql();
  const rows = await sql<{ experience: string }>`select experience from preferences where user_id = ${userId}`;
  return parseExperience(rows[0]?.experience ?? "");
}

export async function writeExperience(userId: string, patch: Partial<Experience>) {
  const profile = await actor(userId);
  await ensureSchema();
  const current = await readExperience(userId);
  const next = parseExperience(JSON.stringify({ ...current, ...patch }));
  if (!next.landing) next.landing = landingFor(next.mode, next.markets);
  const sql = await getSql();
  await sql`
    insert into preferences (user_id, experience) values (${userId}, ${JSON.stringify(next)})
    on conflict (user_id) do update set experience = ${JSON.stringify(next)}, updated_at = now()
  `;
  if (patch.onboarded && patch.markets) {
    const { saveWidgets } = await import("./workspace.server");
    const ids = ["board", "account", "calendar"];
    if (next.markets.includes("forex")) ids.push("watchlist");
    if (next.markets.includes("gold") || next.markets.includes("silver")) ids.push("chart");
    if (next.markets.includes("crypto") || next.markets.includes("indices")) ids.push("screener");
    if (next.mode !== "beginner") ids.push("journal", "alerts");
    await saveWidgets(userId, ids);
  }
  return { experience: next, displayName: profile.displayName };
}

export async function listTickets(userId: string) {
  const profile = await actor(userId);
  await ensureSchema();
  const sql = await getSql();
  const admin = profile.role === "admin";
  const tickets = admin
    ? await sql<{ id: number; user_id: string; category: string; subject: string; status: string; created_at: unknown; display_name: string | null }>`
        select t.id, t.user_id, t.category, t.subject, t.status, t.created_at, p.display_name
        from support_tickets t
        left join profiles p on p.user_id = t.user_id
        order by t.updated_at desc
        limit 40
      `
    : await sql<{ id: number; user_id: string; category: string; subject: string; status: string; created_at: unknown; display_name: string | null }>`
        select t.id, t.user_id, t.category, t.subject, t.status, t.created_at, p.display_name
        from support_tickets t
        left join profiles p on p.user_id = t.user_id
        where t.user_id = ${userId}
        order by t.updated_at desc
        limit 40
      `;
  const messages = await sql<{ id: number; ticket_id: number; body: string; created_at: unknown; display_name: string | null; user_id: string }>`
    select m.id, m.ticket_id, m.body, m.created_at, m.user_id, p.display_name
    from support_messages m
    left join profiles p on p.user_id = m.user_id
    where m.ticket_id in (select id from support_tickets order by updated_at desc limit 40)
    order by m.id asc
  `;
  return {
    canModerate: admin,
    tickets: tickets.map((ticket) => ({
      id: ticket.id,
      category: ticket.category,
      subject: ticket.subject,
      status: ticket.status,
      author: ticket.display_name || "Member",
      mine: ticket.user_id === userId,
      createdAt: iso(ticket.created_at),
      messages: messages
        .filter((message) => message.ticket_id === ticket.id)
        .map((message) => ({
          id: message.id,
          body: message.body,
          author: message.display_name || "Member",
          mine: message.user_id === userId,
          createdAt: iso(message.created_at),
        })),
    })),
  };
}

export async function createTicket(userId: string, category: string, subject: string, body: string) {
  await actor(userId);
  await ensureSchema();
  const cleanSubject = subject.trim().slice(0, 80);
  const cleanBody = body.trim().slice(0, 2000);
  if (cleanSubject.length < 3 || cleanBody.length < 3) throw new Error("Add a subject and a description");
  const allowed = new Set(["account", "charts", "markets", "paper", "other"]);
  const cleanCategory = allowed.has(category) ? category : "other";
  const sql = await getSql();
  const recent = await sql<{ n: string }>`
    select count(*)::text as n from support_tickets where user_id = ${userId} and created_at > now() - interval '1 hour'
  `;
  if (Number(recent[0]?.n ?? 0) >= 5) throw new Error("Five tickets an hour is the limit");
  const created = await sql<{ id: number }>`
    insert into support_tickets (user_id, category, subject) values (${userId}, ${cleanCategory}, ${cleanSubject}) returning id
  `;
  const id = created[0]?.id;
  if (!id) throw new Error("The ticket was not saved");
  await sql`insert into support_messages (ticket_id, user_id, body) values (${id}, ${userId}, ${cleanBody})`;
}

export async function replyTicket(userId: string, ticketId: number, body: string) {
  const profile = await actor(userId);
  await ensureSchema();
  const clean = body.trim().slice(0, 2000);
  if (clean.length < 2) throw new Error("Write a reply");
  const sql = await getSql();
  const rows = await sql<{ user_id: string }>`select user_id from support_tickets where id = ${ticketId}`;
  const owner = rows[0]?.user_id;
  if (!owner) throw new Error("Ticket not found");
  if (owner !== userId && profile.role !== "admin") throw new Error("That ticket is not yours");
  await sql`insert into support_messages (ticket_id, user_id, body) values (${ticketId}, ${userId}, ${clean})`;
  const status = profile.role === "admin" && owner !== userId ? "answered" : "open";
  await sql`update support_tickets set status = ${status}, updated_at = now() where id = ${ticketId}`;
}

export async function setTicketStatus(userId: string, ticketId: number, status: string) {
  const profile = await actor(userId);
  if (profile.role !== "admin") throw new Error("Only an admin can change ticket status");
  if (status !== "open" && status !== "answered" && status !== "closed") throw new Error("Unknown status");
  await ensureSchema();
  const sql = await getSql();
  const rows = await sql`update support_tickets set status = ${status}, updated_at = now() where id = ${ticketId} returning id`;
  if (!rows.length) throw new Error("Ticket not found");
}

export function resumePath(prefs: Experience): string {
  return safeLanding(prefs.lastPath) ?? safeLanding(prefs.landing) ?? "/dashboard";
}
