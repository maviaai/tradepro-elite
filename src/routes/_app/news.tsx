import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { getNews } from "@/lib/api";
import { usePoll } from "@/lib/use-poll";

export const Route = createFileRoute("/_app/news")({ component: NewsPage });

const TOPICS = [
  { id: "all", label: "All" },
  { id: "forex", label: "Forex" },
  { id: "gold", label: "Gold" },
  { id: "silver", label: "Silver" },
  { id: "central-bank", label: "Central banks" },
  { id: "macro", label: "Macro" },
] as const;

function NewsPage() {
  const news = usePoll("news", 10 * 60_000, () => getNews());
  const [topic, setTopic] = useState<(typeof TOPICS)[number]["id"]>("all");
  const items = (news.data?.items ?? []).filter((item) => topic === "all" || item.topic === topic);

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-3 px-3 py-4">
        <h1 className="text-2xl font-semibold">News</h1>
        <p className="text-sm text-muted">Headlines are fetched from the publisher’s feed and link back to the original story. This desk does not rewrite them.</p>
        <div className="flex flex-wrap gap-1">
          {TOPICS.map((item) => (
            <button key={item.id} type="button" onClick={() => setTopic(item.id)} className={topic === item.id ? "h-9 rounded-md bg-raised px-3 text-sm" : "h-9 rounded-md px-3 text-sm text-muted"}>
              {item.label}
            </button>
          ))}
        </div>
        {news.error && <p className="text-sm text-down">{news.error}</p>}
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {items.map((item) => (
            <li key={item.link} className="px-4 py-3">
              <a href={item.link} target="_blank" rel="noreferrer" className="font-medium hover:text-gold">{item.title}</a>
              <p className="mt-1 text-xs text-faint">{item.source} · {item.publishedAt.slice(0, 16).replace("T", " ")} UTC · {item.topic}</p>
            </li>
          ))}
        </ul>
        {news.data && <p className="text-xs text-faint">Fetched {news.data.fetchedAt}. Sources: Federal Reserve press feed, Yahoo Finance headlines, BBC Business.</p>}
      </div>
    </AppShell>
  );
}
