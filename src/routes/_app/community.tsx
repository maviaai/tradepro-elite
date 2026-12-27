import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { NameDialog } from "@/components/name-dialog";
import { commentPost, createPost, deletePost, getCommunity, getCommunityMine, hidePost, reportPost, togglePostLike } from "@/lib/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { INSTRUMENTS } from "@/lib/instruments";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/community")({ component: CommunityPage });

function CommunityPage() {
  const { user } = useCurrentUserState();
  const feed = usePoll(user?.id ?? "community", 20000, () => (user ? getCommunityMine() : getCommunity()));
  const [symbol, setSymbol] = useState("XAUUSD");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [query, setQuery] = useState("");
  const [reportId, setReportId] = useState<number | null>(null);
  const posts = (feed.data?.posts ?? []).filter((post) => `${post.title} ${post.body} ${post.display} ${post.author}`.toLowerCase().includes(query.trim().toLowerCase()));

  async function publish(event: FormEvent) {
    event.preventDefault();
    try {
      await createPost({ data: { symbol, title, body } });
      setTitle("");
      setBody("");
      toast.success("Posted under your display name");
      await feed.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not post");
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-screen-md space-y-4 px-3 py-5">
        <div>
          <p className="kicker">Community</p>
          <h1 className="mt-1 text-4xl">Notes from members</h1>
          <p className="mt-2 text-sm text-muted">
            A post is text you choose to publish. It does not share your journal, holdings, or paper book. The name shown is the display name on the profile. Email addresses are not shown.
          </p>
        </div>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search notes" className="h-11 w-full rounded-md border border-line bg-surface px-3" />
        {user ? (
          <form onSubmit={publish} className="panel space-y-2 p-4">
            <select value={symbol} onChange={(event) => setSymbol(event.target.value)} className="h-11 w-full rounded-md border border-line bg-bg px-3">
              {INSTRUMENTS.map((item) => <option key={item.symbol} value={item.symbol}>{item.display}</option>)}
            </select>
            <input value={title} onChange={(event) => setTitle(event.target.value)} required placeholder="Title" className="h-11 w-full rounded-md border border-line bg-bg px-3" />
            <textarea value={body} onChange={(event) => setBody(event.target.value)} required rows={4} placeholder="What you are watching. Not a signal unless you say so." className="w-full rounded-md border border-line bg-bg px-3 py-2" />
            <button type="submit" className="h-11 rounded-full bg-gold px-4 text-sm text-bg">Publish</button>
          </form>
        ) : (
          <p className="text-sm text-muted"><Link to="/login" className="text-gold">Sign in</Link> to post, comment, or like.</p>
        )}
        {feed.error && <p className="text-sm text-down">{feed.error}</p>}
        <ul className="space-y-3">
          {posts.map((post) => (
            <li key={post.id} className="panel p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Link to="/trade/$symbol" params={{ symbol: post.symbol }} className="text-xs text-gold">{post.display}</Link>
                  <h2 className="text-lg">{post.title}</h2>
                  <p className="text-xs text-faint">{post.author} · {new Date(post.createdAt).toLocaleString()}</p>
                </div>
                <div className="flex gap-3 text-xs">
                  {user && <button type="button" className={post.liked ? "text-gold" : "text-muted"} onClick={() => void togglePostLike({ data: { id: post.id } }).then(() => feed.reload())}>{post.likes} like</button>}
                  {!user && <span className="text-muted">{post.likes} like</span>}
                  {post.mine && <button type="button" className="text-down" onClick={() => void deletePost({ data: { id: post.id } }).then(() => feed.reload())}>Delete</button>}
                  {feed.data?.canModerate && <button type="button" className="text-down" onClick={() => void hidePost({ data: { id: post.id } }).then(() => feed.reload())}>Hide</button>}
                </div>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm">{post.body}</p>
              <ul className="mt-3 space-y-1 text-sm text-muted">
                {post.comments.map((comment) => (
                  <li key={comment.id}><span className="text-fg">{comment.author}.</span> {comment.body}</li>
                ))}
              </ul>
              {user && <CommentBox id={post.id} onDone={() => feed.reload()} />}
              {user && (
                <button
                  type="button"
                  className="mt-2 text-xs text-faint"
                  onClick={() => setReportId(post.id)}
                >
                  Report
                </button>
              )}
            </li>
          ))}
          {feed.data && posts.length === 0 && <li className="text-sm text-muted">No notes yet.</li>}
        </ul>
        <NameDialog
          open={reportId != null}
          title="Report this note"
          label="Why report this note?"
          confirmLabel="Send"
          onCancel={() => setReportId(null)}
          onSubmit={(reason) => {
            const id = reportId;
            setReportId(null);
            if (id == null) return;
            void reportPost({ data: { id, reason } })
              .then(() => toast.success("Report sent to the admin desk"))
              .catch((err: unknown) => toast.error(err instanceof Error ? err.message : "Could not report"));
          }}
        />
      </div>
    </AppShell>
  );
}

function CommentBox({ id, onDone }: { id: number; onDone: () => void }) {
  const [body, setBody] = useState("");
  return (
    <form
      className="mt-3 flex gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void commentPost({ data: { id, body } })
          .then(() => {
            setBody("");
            onDone();
          })
          .catch((err: unknown) => toast.error(err instanceof Error ? err.message : "Could not comment"));
      }}
    >
      <input value={body} onChange={(event) => setBody(event.target.value)} placeholder="Comment" className="h-10 flex-1 rounded-md border border-line bg-bg px-3 text-sm" />
      <button type="submit" className="h-10 rounded-full border border-line px-3 text-sm">Reply</button>
    </form>
  );
}
