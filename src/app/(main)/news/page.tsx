"use client";

/**
 * News — rec.net /news structure: hero story card + card grid,
 * article view via ?id=. Real data source: Firestore
 * gameAnnouncements (public-read in firestore.rules), written by
 * publishGameAnnouncement. The in-game official announcements API is
 * admin-only, so it is not used here and nothing is faked.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { SafeImg } from "@/components/shared/safe-img";

interface NewsItem {
  id: string;
  title: string;
  text: string;
  youtubeUrls: string[];
  updatedAt: Date | null;
}

function youtubeThumb(url: string): string | null {
  const match =
    /(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/.exec(url);
  return match ? `https://i.ytimg.com/vi/${match[1]}/hqdefault.jpg` : null;
}

export default function NewsPage() {
  const [items, setItems] = useState<NewsItem[] | null>(null);
  const [error, setError] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = () => {
    setError(false);
    setItems(null);
    getDocs(collection(db, "gameAnnouncements"))
      .then((snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            const raw = data.updatedAt as { toDate?: () => Date } | undefined;
            return {
              id: d.id,
              title: String(data.title || "Flux Rec announcement"),
              text: String(data.text || ""),
              youtubeUrls: Array.isArray(data.youtubeUrls)
                ? data.youtubeUrls.filter((u): u is string => typeof u === "string")
                : [],
              updatedAt:
                raw && typeof raw.toDate === "function" ? raw.toDate() : null,
            };
          })
          .filter((item) => item.title || item.text)
          .sort(
            (a, b) =>
              (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0)
          );
        setItems(list);
        const wanted = new URLSearchParams(window.location.search).get("id");
        if (wanted && list.some((i) => i.id === wanted)) setSelectedId(wanted);
      })
      .catch(() => setError(true));
  };

  useEffect(load, []);

  const selected = items?.find((i) => i.id === selectedId) ?? null;
  const hero = items?.[0] ?? null;
  const rest = items?.slice(1) ?? [];

  const dateLabel = (item: NewsItem) =>
    item.updatedAt
      ? item.updatedAt.toLocaleDateString(undefined, {
          year: "numeric",
          month: "long",
          day: "numeric",
        })
      : null;

  return (
    <div className="rn-page">
      <h1 className="rn-page-title">Flux Rec News</h1>

      {error ? (
        <div className="rn-empty" role="alert">
          <h3>Couldn&apos;t load news</h3>
          <p>Check your connection and try again.</p>
          <button type="button" className="rn-btn-secondary" onClick={load}>
            Retry
          </button>
        </div>
      ) : items === null ? (
        <div aria-label="Loading news">
          <div className="rn-skel-card" aria-hidden="true">
            <div className="rn-skel-media" />
            <div className="rn-skel-line" style={{ width: "55%" }} />
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="rn-empty">
          <h3>No news yet</h3>
          <p>Flux Rec announcements will show up here.</p>
          <Link href="/events">See events</Link>
        </div>
      ) : selected ? (
        <article className="rn-news-article">
          <button
            type="button"
            className="rn-btn-secondary rn-btn-small"
            onClick={() => setSelectedId(null)}
          >
            ← All news
          </button>
          <h2>{selected.title}</h2>
          {dateLabel(selected) ? (
            <p className="rn-page-sub">{dateLabel(selected)}</p>
          ) : null}
          {selected.text ? <p className="rn-news-body">{selected.text}</p> : null}
          {selected.youtubeUrls.map((url) => {
            const thumb = youtubeThumb(url);
            return (
              <a
                key={url}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="rn-news-video"
              >
                {thumb ? <SafeImg src={thumb} fallbackSrc="/game-thumbs/FluxRecPoster.png" alt="" /> : null}
                <span>Watch on YouTube</span>
              </a>
            );
          })}
        </article>
      ) : (
        <>
          {hero ? (
            <button
              type="button"
              className="rn-news-hero"
              onClick={() => setSelectedId(hero.id)}
            >
              {hero.youtubeUrls[0] && youtubeThumb(hero.youtubeUrls[0]) ? (
                <SafeImg src={youtubeThumb(hero.youtubeUrls[0])!} fallbackSrc="/game-thumbs/FluxRecPoster.png" alt="" />
              ) : (
                <span className="rn-news-hero-fallback" aria-hidden="true" />
              )}
              <span className="rn-hero-label">
                <b>{hero.title}</b>
                {dateLabel(hero) ? <span>{dateLabel(hero)}</span> : null}
              </span>
            </button>
          ) : null}

          {rest.length > 0 ? (
            <div className="rn-news-grid">
              {rest.map((item) => {
                const thumb = item.youtubeUrls[0]
                  ? youtubeThumb(item.youtubeUrls[0])
                  : null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="rn-news-card"
                    onClick={() => setSelectedId(item.id)}
                  >
                    {thumb ? (
                      <SafeImg src={thumb} fallbackSrc="/game-thumbs/FluxRecPoster.png" alt="" />
                    ) : (
                      <span className="rn-news-card-art" aria-hidden="true" />
                    )}
                    <span className="rn-event-foot">
                      <b>{item.title}</b>
                      {dateLabel(item) ? <small>{dateLabel(item)}</small> : null}
                      {item.text ? (
                        <small className="rn-event-desc">{item.text}</small>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="rn-note">That&apos;s the latest announcement.</p>
          )}
        </>
      )}
    </div>
  );
}
