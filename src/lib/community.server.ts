import { getSql } from "@/lib/db";
import { iso, num } from "@/lib/format";
import { getInstrument } from "@/lib/instruments";

let schemaReady: Promise<void> | null = null;

export function ensureCommunitySchema() {
  return ensureSchema();
}

function ensureSchema() {
  schemaReady ??= (async () => {
    const sql = await getSql();
    await sql.query(`
      create table if not exists posts (
        id serial primary key,
        user_id text not null,
        symbol text not null,
        title text not null,
        body text not null,
        hidden boolean not null default false,
        created_at timestamptz not null default now()
      )
    `);
    await sql.query(`
      create table if not exists post_comments (
        id serial primary key,
        post_id integer not null references posts (id) on delete cascade,
        user_id text not null,
        body text not null,
        created_at timestamptz not null default now()
      )
    `);
    await sql.query(`
      create table if not exists post_likes (
        post_id integer not null references posts (id) on delete cascade,
        user_id text not null,
        primary key (post_id, user_id)
      )
    `);
    await sql.query(`
      create table if not exists post_reports (
        id serial primary key,
        post_id integer not null,
        user_id text not null,
        reason text not null,
        created_at timestamptz not null default now()
      )
    `);
  })().catch((err) => {
    schemaReady = null;
    throw err;
  });
  return schemaReady;
}

async function actor(userId: string) {
  const { ensureAccount } = await import("./engine.server");
  const profile = await ensureAccount(userId);
  if (profile.status === "suspended") throw new Error("This account is suspended");
  return profile;
}

export async function listPosts(userId: string | null) {
  await ensureSchema();
  const sql = await getSql();
  const posts = await sql<{
    id: number;
    user_id: string;
    symbol: string;
    title: string;
    body: string;
    created_at: unknown;
    display_name: string | null;
    likes: string;
  }>`
    select p.id, p.user_id, p.symbol, p.title, p.body, p.created_at, pr.display_name,
           (select count(*)::text from post_likes l where l.post_id = p.id) as likes
    from posts p
    left join profiles pr on pr.user_id = p.user_id
    where p.hidden = false
    order by p.id desc
    limit 40
  `;
  const comments = await sql<{ id: number; post_id: number; body: string; created_at: unknown; display_name: string | null }>`
    select c.id, c.post_id, c.body, c.created_at, pr.display_name
    from post_comments c
    left join profiles pr on pr.user_id = c.user_id
    where c.post_id in (select id from posts where hidden = false order by id desc limit 40)
    order by c.id asc
  `;
  const liked = userId
    ? await sql<{ post_id: number }>`select post_id from post_likes where user_id = ${userId}`
    : [];
  const likedSet = new Set(liked.map((row) => row.post_id));
  let canModerate = false;
  if (userId) {
    const profile = await actor(userId);
    canModerate = profile.role === "admin";
  }
  return {
    canModerate,
    posts: posts.map((post) => ({
      id: post.id,
      symbol: post.symbol,
      display: getInstrument(post.symbol)?.display ?? post.symbol,
      title: post.title,
      body: post.body,
      author: post.display_name || "Member",
      mine: userId != null && post.user_id === userId,
      likes: num(post.likes),
      liked: likedSet.has(post.id),
      createdAt: iso(post.created_at),
      comments: comments
        .filter((comment) => comment.post_id === post.id)
        .map((comment) => ({
          id: comment.id,
          body: comment.body,
          author: comment.display_name || "Member",
          createdAt: iso(comment.created_at),
        })),
    })),
  };
}

export async function createPost(userId: string, symbol: string, title: string, body: string) {
  const profile = await actor(userId);
  await ensureSchema();
  const inst = getInstrument(symbol);
  if (!inst) throw new Error("Unknown market");
  const cleanTitle = title.trim().slice(0, 80);
  const cleanBody = body.trim().slice(0, 2000);
  if (cleanTitle.length < 3 || cleanBody.length < 3) throw new Error("Write a title and a note");
  const sql = await getSql();
  const recent = await sql<{ n: string }>`
    select count(*)::text as n from posts where user_id = ${userId} and created_at > now() - interval '1 hour'
  `;
  if (num(recent[0]?.n) >= 6) throw new Error("Six posts an hour is the limit");
  await sql`
    insert into posts (user_id, symbol, title, body) values (${userId}, ${inst.symbol}, ${cleanTitle}, ${cleanBody})
  `;
  return profile.displayName;
}

export async function commentPost(userId: string, postId: number, body: string) {
  await actor(userId);
  await ensureSchema();
  const clean = body.trim().slice(0, 500);
  if (clean.length < 2) throw new Error("Write a comment");
  const sql = await getSql();
  const posts = await sql`select id from posts where id = ${postId} and hidden = false`;
  if (!posts.length) throw new Error("That note is not available");
  await sql`insert into post_comments (post_id, user_id, body) values (${postId}, ${userId}, ${clean})`;
}

export async function toggleLike(userId: string, postId: number) {
  await actor(userId);
  await ensureSchema();
  const sql = await getSql();
  const existing = await sql`select post_id from post_likes where post_id = ${postId} and user_id = ${userId}`;
  if (existing.length) {
    await sql`delete from post_likes where post_id = ${postId} and user_id = ${userId}`;
    return;
  }
  await sql`insert into post_likes (post_id, user_id) values (${postId}, ${userId})`;
}

export async function reportPost(userId: string, postId: number, reason: string) {
  await actor(userId);
  await ensureSchema();
  const clean = reason.trim().slice(0, 200);
  if (clean.length < 3) throw new Error("Say why you are reporting it");
  const sql = await getSql();
  await sql`insert into post_reports (post_id, user_id, reason) values (${postId}, ${userId}, ${clean})`;
}

export async function hidePost(userId: string, postId: number) {
  const profile = await actor(userId);
  if (profile.role !== "admin") throw new Error("Only an admin can hide a post");
  await ensureSchema();
  const sql = await getSql();
  const rows = await sql`update posts set hidden = true where id = ${postId} returning id`;
  if (!rows.length) throw new Error("Post not found");
}

export async function deleteOwnPost(userId: string, postId: number) {
  await actor(userId);
  await ensureSchema();
  const sql = await getSql();
  const rows = await sql`delete from posts where id = ${postId} and user_id = ${userId} returning id`;
  if (!rows.length) throw new Error("That post is not yours");
}
