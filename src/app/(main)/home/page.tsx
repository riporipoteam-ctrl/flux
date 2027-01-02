"use client";

import Link from "next/link";
import { CalendarDays, ChevronRight, Heart, Home as HomeIcon, Megaphone, MessageCircle, RefreshCw, Share2 } from "lucide-react";
import { toast } from "sonner";
import { cheerPhoto } from "@/services/photo-social";
import { assetUrl } from "@/lib/asset-url";
import { useCallback, useEffect, useRef, useState } from "react";
import type { QueryDocumentSnapshot } from "firebase/firestore";
import { useAuth } from "@/contexts/auth-context";
import { ComposeBox } from "@/components/posts/compose-box";
import { PostCard } from "@/components/posts/post-card";
import { getForYouFeed, getFollowingFeed } from "@/services/posts";
import type { PostWithAuthor } from "@/types";
import { SafeImg } from "@/components/shared/safe-img";
import {
  fetchFluxRecRooms,
  fetchPublicPhotoFeed,
  formatCompact,
  type FluxRecPhoto,
  type FluxRecRoom,
} from "@/data/flux-rec-rooms";
import { photoPath, profilePath, roomPath } from "@/lib/routes";
import {
  PHOTO_FEED_SIZES,
  PHOTO_FEED_SRCSET,
  photoSrcSet,
  photoVariant,
} from "@/lib/photo-url";

type FeedTab = "foryou" | "following";
type FeedCache = { posts: PostWithAuthor[]; savedAt: number };

function cacheKey(uid: string, tab: FeedTab): string {
  return `flux-feed-cache-v2-${uid}-${tab}`;
}

function readCache(uid: string, tab: FeedTab): FeedCache | null {
  try {
    return JSON.parse(
      sessionStorage.getItem(cacheKey(uid, tab)) || "null",
    ) as FeedCache | null;
  } catch {
    return null;
  }
}

function saveCache(uid: string, tab: FeedTab, posts: PostWithAuthor[]): void {
  try {
    sessionStorage.setItem(
      cacheKey(uid, tab),
      JSON.stringify({ posts: posts.slice(0, 80), savedAt: Date.now() }),
    );
  } catch {
    /* private browsing */
  }
}

async function withTimeout<T>(
  promise: Promise<T>,
  milliseconds: number,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Feed loading timed out")),
          milliseconds,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export default function HomePage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<FeedTab>("foryou");
  const [posts, setPosts] = useState<PostWithAuthor[]>([]);
  // Public in-game camera photos, merged into For You by date: marking
  // a photo Public + Save in game posts it here with its caption.
  const [gamePhotos, setGamePhotos] = useState<FluxRecPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchPublicPhotoFeed(20)
      .then((list) => alive && list && setGamePhotos(list))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const cursorRef = useRef<QueryDocumentSnapshot | null>(null);
  const hasMoreRef = useRef(true);
  const loadingMoreRef = useRef(false);
  const moreErrorRef = useRef(false);
  // A slower request from another tab must never replace the active feed.
  const requestIdRef = useRef(0);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [rooms, setRooms] = useState<FluxRecRoom[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchFluxRecRooms()
      .then((list) => {
        if (!cancelled) setRooms(list || []);
      })
      .catch(() => {
        if (!cancelled) setRooms([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(
    async (force = false) => {
      if (!user) {
        // Public home like rec.net: feed is public-read, no composer.
        setLoading(true);
        setError(null);
        try {
          const page = await withTimeout(getForYouFeed(null, 20), 12_000);
          setPosts(page.posts);
          cursorRef.current = page.lastDoc;
          hasMoreRef.current = page.hasMore;
        } catch (cause) {
          // Honest error state — a swallowed failure looked like an
          // empty feed with no way to retry.
          console.error(cause);
          setPosts([]);
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not load the timeline",
          );
        } finally {
          setLoading(false);
        }
        return;
      }
      requestIdRef.current += 1;
      const requestId = requestIdRef.current;
      const isCurrent = () => requestId === requestIdRef.current;
      loadingMoreRef.current = false;
      moreErrorRef.current = false;
      setLoadingMore(false);
      setMoreError(null);
      const cached = readCache(user.uid, tab);
      if (cached?.posts.length && !force) {
        setPosts(cached.posts);
        setLoading(false);
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      hasMoreRef.current = true;
      cursorRef.current = null;

      try {
        if (tab === "following") {
          const data = await withTimeout(getFollowingFeed(user.uid), 12_000);
          if (!isCurrent()) return;
          setPosts(data);
          saveCache(user.uid, tab, data);
          hasMoreRef.current = false;
        } else {
          const page = await withTimeout(getForYouFeed(user.uid, 20), 12_000);
          if (!isCurrent()) return;
          setPosts(page.posts);
          saveCache(user.uid, tab, page.posts);
          cursorRef.current = page.lastDoc;
          hasMoreRef.current = page.hasMore;
        }
      } catch (cause) {
        if (!isCurrent()) return;
        console.error(cause);
        if (!cached?.posts.length) setPosts((current) => current);
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not load the timeline",
        );
      } finally {
        if (isCurrent()) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [tab, user],
  );

  const loadMore = useCallback(async () => {
    if (
      !user ||
      tab !== "foryou" ||
      loadingMoreRef.current ||
      moreErrorRef.current ||
      !hasMoreRef.current ||
      !cursorRef.current
    )
      return;
    const requestId = requestIdRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await withTimeout(
        getForYouFeed(user.uid, 20, cursorRef.current),
        12_000,
      );
      if (requestId !== requestIdRef.current) return;
      cursorRef.current = page.lastDoc;
      hasMoreRef.current = page.hasMore;
      setPosts((current) => {
        const known = new Set(current.map((post) => post.id));
        const next = [
          ...current,
          ...page.posts.filter((post) => !known.has(post.id)),
        ];
        saveCache(user.uid, tab, next);
        return next;
      });
    } catch (cause) {
      if (requestId === requestIdRef.current) {
        moreErrorRef.current = true;
        setMoreError(
          cause instanceof Error ? cause.message : "Could not load more posts",
        );
      }
    } finally {
      if (requestId === requestIdRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [tab, user]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const target = sentinelRef.current;
    if (!target || tab !== "foryou") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMore();
      },
      { rootMargin: "700px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [loadMore, tab]);

  const setPostList: React.Dispatch<React.SetStateAction<PostWithAuthor[]>> = (
    update,
  ) =>
    setPosts((previous) => {
      const next =
        typeof update === "function"
          ? (update as (p: PostWithAuthor[]) => PostWithAuthor[])(previous)
          : update;
      if (user) saveCache(user.uid, tab, next);
      return next;
    });

  const featuredRooms = (rooms || [])
    .filter((room) => !room.isPrivate)
    .slice()
    .sort((a, b) => b.visits - a.visits)
    .slice(0, 6);
  const heroRoom = featuredRooms[0] || null;

  return (
    <div className="rn-home">
      {/* 3 hero/banner cards, rec.net home structure */}
      <section className="rn-hero-row" aria-label="Highlights">
        {/* Local poster fallbacks: hero cards must render on phone even
            when the rooms feed is slow or remote room art fails. */}
        <Link href="/creators" className="rn-hero-card">
          <SafeImg
            src={featuredRooms[1]?.imageUrl || assetUrl("/game-thumbs/DormRoomBucket.png")}
            fallbackSrc={assetUrl("/game-thumbs/DormRoomBucket.png")}
            alt=""
            loading="eager"
            className="rn-hero-art"
          />
          <span className="rn-hero-label">
            <b>View Creator Hub</b> <ChevronRight size={18} />
          </span>
        </Link>
        <Link href="/download/" className="rn-hero-card">
          <SafeImg
            src={heroRoom?.imageUrl || assetUrl("/game-thumbs/FluxRecPoster.jpg")}
            fallbackSrc={assetUrl("/game-thumbs/FluxRecPoster.jpg")}
            alt=""
            loading="eager"
            className="rn-hero-art"
            fetchPriority="high"
          />
          <span className="rn-hero-label">
            <b>Download For Free</b> <ChevronRight size={18} />
          </span>
        </Link>
        <Link href="/events" className="rn-hero-card">
          <SafeImg
            src={featuredRooms[2]?.imageUrl || assetUrl("/game-thumbs/DefaultRoomImage.png")}
            fallbackSrc={assetUrl("/game-thumbs/DefaultRoomImage.png")}
            alt=""
            loading="eager"
            className="rn-hero-art"
          />
          <span className="rn-hero-label">
            <b>Flux Rec Events</b> <ChevronRight size={18} />
          </span>
        </Link>
      </section>

      {/* News / Events / Rooms section pills */}
      <nav className="rn-section-pills" aria-label="Sections">
        <Link href="/news"><Megaphone size={18} /> News</Link>
        <Link href="/events"><CalendarDays size={18} /> Events</Link>
        <Link href="/rooms"><HomeIcon size={18} /> Rooms</Link>
      </nav>

      <div className="rn-home-cols">
        {/* Left: Featured Rooms (real game-backend rooms + visits/cheers) */}
        <section aria-label="Featured Rooms" className="rn-featured-panel">
          <h2 className="rn-col-title">Featured Rooms</h2>
          <hr className="rn-divider" />
          {rooms === null ? (
            <div className="rn-room-stack" aria-label="Loading rooms">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="rn-skel-card" aria-hidden="true">
                  <div className="rn-skel-media" />
                  <div className="rn-skel-line" style={{ width: "55%" }} />
                  <div className="rn-skel-line" style={{ width: "35%" }} />
                </div>
              ))}
            </div>
          ) : featuredRooms.length === 0 ? (
            <div className="rn-empty">
              <h3>No rooms yet</h3>
              <p>Rooms from Flux Rec will show up here.</p>
            </div>
          ) : (
            <div className="rn-room-stack">
              {featuredRooms.map((room) => (
                <Link
                  key={room.id}
                  href={roomPath(room.name)}
                  className="rn-room-card"
                >
                  <SafeImg
                    src={room.imageUrl || assetUrl("/game-thumbs/DefaultRoomImage.png")}
                    fallbackSrc="/game-thumbs/DefaultRoomImage.png"
                    alt=""
                  />
                  <span className="rn-room-foot">
                    <b>^{room.name}</b>
                    <small>
                      {room.creatorName ? `@${room.creatorName} · ` : ""}
                      {formatCompact(room.visits)} visits · {formatCompact(room.cheers)} cheers
                    </small>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Right: photo/post feed */}
        <section aria-label="Feed" id="rn-feed">
          <div className="rn-feed-head">
            <h2>Take A Look At What&apos;s Happening Right Now In Flux Rec</h2>
            {user ? (<div className="rn-feed-toggle" role="tablist" aria-label="Timeline">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "foryou"}
                className={tab === "foryou" ? "is-active" : ""}
                onClick={() => setTab("foryou")}
              >
                For you
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "following"}
                className={tab === "following" ? "is-active" : ""}
                onClick={() => setTab("following")}
              >
                Following
              </button>
            </div>) : null}
            <button
              type="button"
              className="rn-icon-btn"
              aria-label="Refresh timeline"
              disabled={refreshing || loading}
              onClick={() => void load(true)}
            >
              <RefreshCw size={19} className={refreshing ? "animate-spin" : ""} />
            </button>
          </div>

          {user ? (<section className="rn-composer-card" aria-label="Create a post">
            <ComposeBox
              onOptimistic={(post) =>
                setPosts((current) =>
                  current.some((p) => p.id === post.id) ? current : [post, ...current]
                )
              }
              onPostFailed={(postId) =>
                setPosts((current) => current.filter((p) => p.id !== postId))
              }
              onSuccess={() => void load(false)}
              placeholder="What's happening in Flux Rec?"
            />
          </section>) : null}

          {error ? (
            <div role="alert" className="rn-empty" style={{ marginBottom: 20 }}>
              <h3>Couldn&apos;t load the feed</h3>
              <p>
                {error}. {posts.length ? "Showing your saved timeline." : "Try again."}
              </p>
              <button type="button" className="rn-btn-secondary" onClick={() => void load(true)}>
                Retry
              </button>
            </div>
          ) : null}

          {loading ? (
            <div aria-label="Loading posts">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="rn-skel-card" aria-hidden="true">
                  <div className="rn-skel-line" style={{ width: "38%" }} />
                  <div className="rn-skel-media" />
                  <div className="rn-skel-line" style={{ width: "60%" }} />
                </div>
              ))}
            </div>
          ) : posts.length === 0 && (tab !== "foryou" || gamePhotos.length === 0) ? (
            <div className="rn-empty">
              <h3>
                {tab === "following"
                  ? "Start with a few good subscriptions"
                  : "Your next photo starts here"}
              </h3>
              <p>
                {tab === "following"
                  ? "Subscribe to people and their posts will fill this feed."
                  : "Share a thought or an in-game photo, or explore Flux Rec rooms."}
              </p>
              <Link href="/rooms">Explore Flux Rec rooms</Link>
            </div>
          ) : (
            <div>
              {(tab === "foryou"
                ? mergeFeed(posts, gamePhotos)
                : posts.map((post) => ({ kind: "post" as const, post, at: postTime(post) }))
              ).map((item) =>
                item.kind === "photo" ? (
                  <FeedPhotoCard key={`photo-${item.photo.id}`} photo={item.photo} />
                ) : (
                <PostCard
                  key={item.post.id}
                  post={item.post}
                  onChange={(updated) =>
                    setPostList((previous) =>
                      updated.isDeleted
                        ? previous.filter((item) => item.id !== updated.id)
                        : previous.map((item) =>
                            item.id === updated.id ? updated : item,
                          ),
                    )
                  }
                />
                )
              )}
            </div>
          )}

          <div ref={sentinelRef} className="h-1" aria-hidden="true" />
          {loadingMore ? <p className="rn-search-note">Loading more posts…</p> : null}
          {moreError ? (
            <div className="rn-empty" role="alert">
              <p>We couldn&apos;t load more posts.</p>
              <button
                type="button"
                className="rn-btn-secondary"
                onClick={() => {
                  moreErrorRef.current = false;
                  setMoreError(null);
                  void loadMore();
                }}
              >
                Try again
              </button>
            </div>
          ) : null}
          {refreshing && !loading ? (
            <p className="rn-search-note">Updating timeline…</p>
          ) : null}
        </section>
      </div>
    </div>
  );
}

function postTime(post: PostWithAuthor): number {
  const raw = post.createdAt as unknown;
  if (typeof raw === "number") return raw;
  if (raw && typeof raw === "object" && "toMillis" in raw)
    return (raw as { toMillis: () => number }).toMillis();
  return 0;
}

type FeedItem =
  | { kind: "post"; post: PostWithAuthor; at: number }
  | { kind: "photo"; photo: FluxRecPhoto; at: number };

/** Posts + public in-game photos, newest first; a photo already posted
 *  to the feed from the profile shows once (as the post). */
function mergeFeed(
  posts: PostWithAuthor[],
  photos: FluxRecPhoto[]
): FeedItem[] {
  const postedKeys = new Set(
    posts.flatMap((post) =>
      (post.media ?? []).map((m) => m.url.split("?")[0])
    )
  );
  const items: FeedItem[] = posts.map((post) => ({
    kind: "post",
    post,
    at: postTime(post),
  }));
  for (const photo of photos) {
    if (postedKeys.has(photo.url.split("?")[0])) continue;
    items.push({
      kind: "photo",
      photo,
      at: photo.createdAt ? Date.parse(photo.createdAt) || 0 : 0,
    });
  }
  return items.sort((a, b) => b.at - a.at);
}

function FeedPhotoCard({ photo }: { photo: FluxRecPhoto }) {
  const { user } = useAuth();
  const [cheers, setCheers] = useState<number | null>(
    typeof photo.cheers === "number" ? photo.cheers : null
  );
  const [cheered, setCheered] = useState(false);
  const [cheerBusy, setCheerBusy] = useState(false);
  const onCheer = async () => {
    if (cheerBusy) return;
    if (!user) {
      toast.error("Sign in to cheer this photo");
      return;
    }
    const desired = !cheered;
    setCheered(desired);
    setCheers((n) => Math.max(0, (n ?? 0) + (desired ? 1 : -1)));
    setCheerBusy(true);
    try {
      const result = await cheerPhoto(photo.id);
      setCheered(result.cheered);
      setCheers(result.cheers);
    } catch (error) {
      setCheered(!desired);
      setCheers((n) => (n === null ? n : Math.max(0, n + (desired ? -1 : 1))));
      toast.error(error instanceof Error ? error.message : "Couldn't cheer that photo.");
    } finally {
      setCheerBusy(false);
    }
  };
  const share = async () => {
    const url = `${window.location.origin}${photoPath(photo.id)}`;
    try {
      if (navigator.share) await navigator.share({ title: photo.caption || "Flux Rec photo", url });
      else await navigator.clipboard.writeText(url);
    } catch { /* user dismissed */ }
  };
  return (
    <article className="rn-post">
      <div className="rn-post-head">
        <Link
          href={photo.username ? profilePath(photo.username) : photoPath(photo.id)}
          className="rn-post-avatar"
          aria-label={photo.username ? `${photo.username} profile` : "View photo"}
        >
          <span aria-hidden="true" style={{ display: "grid", placeItems: "center", background: "var(--rn-card-2)", color: "var(--rn-grey)", fontWeight: 700, fontSize: 15 }}>
            {(photo.username || "F").slice(0, 1).toUpperCase()}
          </span>
        </Link>
        <div className="rn-post-who">
          <div className="rn-post-name">
            {photo.username ? (
              <Link href={profilePath(photo.username)}>{photo.username}</Link>
            ) : (
              <span>Flux Rec</span>
            )}
          </div>
          <span className="rn-post-sub">
            {photo.username ? `@${photo.username}` : "In-game photo"}
            {photo.createdAt ? ` · ${new Date(photo.createdAt).toLocaleDateString()}` : ""}
          </span>
        </div>
      </div>
      <div className="rn-post-media">
        <Link href={photoPath(photo.id)} aria-label="View photo">
          <SafeImg
            src={photoVariant(photo.url, 1024)}
            srcSet={photoSrcSet(photo.url, PHOTO_FEED_SRCSET) || undefined}
            sizes={PHOTO_FEED_SIZES}
            alt={photo.caption || "In-game photo"}
            errorLabel="Photo unavailable"
          />
        </Link>
      </div>
      <div className="rn-post-actions">
        <button
          type="button"
          className={`rn-post-act${cheered ? " is-on" : ""}`}
          aria-pressed={cheered}
          aria-label={cheered ? "Remove your cheer" : "Cheer this photo"}
          onClick={() => void onCheer()}
        >
          <Heart fill={cheered ? "currentColor" : "none"} />
          <span className="rn-post-act-label">Cheer</span>
          {cheers !== null && cheers > 0 ? (
            <span className="rn-post-act-count">{cheers}</span>
          ) : null}
        </button>
        <Link href={photoPath(photo.id)} className="rn-post-act" style={{ textDecoration: "none" }}>
          <MessageCircle />
          <span className="rn-post-act-label">Comments</span>
        </Link>
        <button type="button" className="rn-post-act" onClick={() => void share()}>
          <Share2 />
          <span className="rn-post-act-label">Share</span>
        </button>
      </div>
      {(photo.caption || photo.roomName) ? (
        <div className="rn-post-body">
          {photo.caption ? <p className="rn-post-text">{photo.caption}</p> : null}
          {photo.roomName ? (
            <Link href={roomPath(photo.roomName)} className="rn-post-roomchip">
              ^{photo.roomName.replace(/^\^/, "")}
            </Link>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
