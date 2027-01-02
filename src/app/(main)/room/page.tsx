"use client";

/**
 * Room page — rec.net /room/{name} structure, static-export-safe as
 * /room/?name=. Full-width banner, ^Name in Flux blue, @creator,
 * description, tag chips, stats row (only real data shown), Play /
 * Cheer / Favourite / Subscribe / share actions, Photos-in-this-room
 * grid (real feed posts tagged with the room), Events section.
 * Cheer writes through cheerRoomByName (publishedRooms); Subscribe is
 * the real follow service; Favourite persists per-device (no backend
 * favourite service exists for game rooms).
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Camera,
  Download,
  Heart,
  Play,
  Share2,
  Star,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/auth-context";
import {
  fetchUnifiedRooms,
  normaliseRoomName,
  type RoomEntry,
} from "@/components/recnet/rooms";
import {
  fetchRoomPhotos,
  formatCompact,
  type FluxRecPhoto,
} from "@/data/flux-rec-rooms";
import {
  PHOTO_FEED_SIZES,
  PHOTO_FEED_SRCSET,
  PHOTO_GRID_SIZES,
  PHOTO_GRID_SRCSET,
  photoSrcSet,
  photoVariant,
} from "@/lib/photo-url";
import { cheerRoomByName } from "@/services/game-rooms";
import { getUserByUsername } from "@/services/users";
import { followUser, isFollowing, unfollowUser } from "@/services/follows";
import { getEvents, type FluxEvent } from "@/services/events";
import { searchPosts } from "@/services/posts";
import type { PostWithAuthor, UserProfile } from "@/types";
import { SafeImg } from "@/components/shared/safe-img";
import { eventPath, photoPath, postPath, profilePath } from "@/lib/routes";

const FAVOURITES_KEY = "fluxrec.favourite-rooms";

function readFavourites(): string[] {
  try {
    const raw = window.localStorage.getItem(FAVOURITES_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export default function RoomPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [room, setRoom] = useState<RoomEntry | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">(
    "loading"
  );
  const [tab, setTab] = useState<"photos" | "events">("photos");
  const [photoSort, setPhotoSort] = useState<"popular" | "new">("popular");
  const [photos, setPhotos] = useState<PostWithAuthor[] | null>(null);
  // Public in-game photos taken in this room (camera Public + Save).
  // null = loading, "error" = feed unreachable (say so, don't fake empty).
  const [gamePhotos, setGamePhotos] = useState<FluxRecPhoto[] | null | "error">(null);
  const [events, setEvents] = useState<FluxEvent[] | null>(null);
  const [creator, setCreator] = useState<UserProfile | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [cheered, setCheered] = useState(false);
  const [favourite, setFavourite] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    const name = new URLSearchParams(window.location.search).get("name")?.trim();
    if (!name) {
      setState("missing");
      return;
    }
    setState("loading");
    fetchUnifiedRooms()
      .then(({ rooms }) => {
        const found = rooms.find(
          (r) => normaliseRoomName(r.name) === normaliseRoomName(name)
        );
        if (!found) {
          setState("missing");
          return;
        }
        setRoom(found);
        setState("ready");
        setFavourite(readFavourites().includes(normaliseRoomName(found.name)));
      })
      .catch(() => setState("error"));
  }, []);

  useEffect(load, [load]);

  useEffect(() => {
    if (!room) return;
    let alive = true;
    // Photos in this room: public in-game camera photos from the game
    // backend (Accessibility=public only) merged with public feed
    // posts that name the room. This used to read ONLY feed posts, so
    // a photo marked Public in game never appeared here.
    if (room.roomId) {
      fetchRoomPhotos(room.roomId)
        .then((list) => alive && setGamePhotos(list ?? "error"))
        .catch(() => alive && setGamePhotos("error"));
    } else {
      setGamePhotos([]);
    }
    searchPosts(room.name, user?.uid ?? null, 30)
      .then((posts) => {
        if (!alive) return;
        const needle = normaliseRoomName(room.name);
        setPhotos(
          posts.filter(
            (p) =>
              p.media.length > 0 &&
              normaliseRoomName(p.text).includes(needle)
          )
        );
      })
      .catch(() => alive && setPhotos([]));
    getEvents(40)
      .then((all) => {
        if (!alive) return;
        const needle = room.name.toLowerCase();
        setEvents(
          all.filter((e) =>
            `${e.title} ${e.description} ${e.location}`
              .toLowerCase()
              .includes(needle)
          )
        );
      })
      .catch(() => alive && setEvents([]));
    if (room.creatorName) {
      getUserByUsername(room.creatorName)
        .then(async (profile) => {
          if (!alive) return;
          setCreator(profile);
          if (profile && user?.uid && profile.uid !== user.uid)
            setSubscribed(await isFollowing(user.uid, profile.uid).catch(() => false));
        })
        .catch(() => alive && setCreator(null));
    }
    return () => {
      alive = false;
    };
  }, [room, user?.uid]);

  const requireSignIn = () => {
    toast.message("Sign in to do that");
    router.push(
      `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`
    );
  };

  const onCheer = async () => {
    if (!room || cheered || busy) return;
    if (!user) return requireSignIn();
    setBusy("cheer");
    try {
      const publishedId = await cheerRoomByName({
        name: room.name,
        description: room.description,
        imageUrl: room.imageUrl,
        authorName: room.creatorName,
        visits: room.visits ?? 0,
        cheers: room.cheers ?? 0,
        tags: room.tags,
        publishedId: room.publishedId,
      });
      setRoom({
        ...room,
        publishedId,
        cheers: (room.cheers ?? 0) + 1,
      });
      setCheered(true);
      toast.success(`Cheered ^${room.name}`);
    } catch {
      toast.error("Couldn't cheer that room — try again in a bit.");
    } finally {
      setBusy(null);
    }
  };

  const onFavourite = () => {
    if (!room) return;
    const key = normaliseRoomName(room.name);
    const next = favourite
      ? readFavourites().filter((x) => x !== key)
      : [...readFavourites(), key];
    window.localStorage.setItem(FAVOURITES_KEY, JSON.stringify(next));
    setFavourite(!favourite);
    toast.success(
      favourite ? `Removed ^${room.name} from favourites` : `Favourited ^${room.name}`
    );
  };

  const onSubscribe = async () => {
    if (!creator || busy) return;
    if (!user) return requireSignIn();
    setBusy("subscribe");
    try {
      if (subscribed) await unfollowUser(user.uid, creator.uid);
      else await followUser(user.uid, creator.uid);
      setSubscribed(!subscribed);
    } catch {
      toast.error("Couldn't update your subscription.");
    } finally {
      setBusy(null);
    }
  };

  const onShare = async () => {
    if (!room) return;
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(
        `Check out ^${room.name} in Flux Rec! ${url}`
      );
      toast.success("Room link copied");
    } catch {
      toast.message(url);
    }
  };

  if (state === "loading") {
    return (
      <div className="rn-page" aria-label="Loading room">
        <div className="rn-skel-card">
          <div className="rn-skel-media" />
          <div className="rn-skel-line" style={{ width: "40%" }} />
          <div className="rn-skel-line" style={{ width: "65%" }} />
        </div>
      </div>
    );
  }
  if (state === "missing" || !room) {
    return (
      <div className="rn-page">
        <div className="rn-empty">
          <h3>Room not found</h3>
          <p>That room doesn&apos;t exist or isn&apos;t public.</p>
          <Link href="/rooms">Browse rooms</Link>
        </div>
      </div>
    );
  }
  if (state === "error") {
    return (
      <div className="rn-page">
        <div className="rn-empty" role="alert">
          <h3>Couldn&apos;t load this room</h3>
          <p>Check your connection and try again.</p>
          <button type="button" className="rn-btn-secondary" onClick={load}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  const stats: { label: string; value: string }[] = [
    { label: "Room Visits", value: room.visits !== null ? room.visits.toLocaleString() : "—" },
    { label: "Published", value: room.publishedLabel || "—" },
    { label: "Capacity", value: room.maxPlayers !== null ? String(room.maxPlayers) : "—" },
    { label: "Cheers", value: room.cheers !== null ? room.cheers.toLocaleString() : "—" },
  ];
  const sortedPhotos = photos
    ? [...photos].sort((a, b) =>
        photoSort === "popular"
          ? b.likesCount - a.likesCount
          : Number(b.createdAt) - Number(a.createdAt),
      )
    : null;
  const sortedGamePhotos =
    gamePhotos && gamePhotos !== "error"
      ? [...gamePhotos].sort((a, b) =>
          photoSort === "popular"
            ? (b.cheers ?? 0) - (a.cheers ?? 0)
            : Date.parse(b.createdAt || "") - Date.parse(a.createdAt || ""),
        )
      : [];
  // A photo posted to the feed from the profile is the same image in
  // both lists — show it once (the game entry links to the photo page).
  const gamePhotoKeys = new Set(
    sortedGamePhotos.map((p) => p.url.split("?")[0])
  );
  const feedOnlyPhotos = (sortedPhotos ?? []).filter(
    (post) => !gamePhotoKeys.has((post.media[0]?.url || "").split("?")[0])
  );
  const photosLoading = photos === null || gamePhotos === null;
  const photosEmpty =
    !photosLoading && sortedGamePhotos.length === 0 && feedOnlyPhotos.length === 0;

  return (
    <div className="rn-room-page">
      <div className="rn-room-top">
        <div className="rn-room-banner">
          {room.imageUrl ? (
            <SafeImg
              src={photoVariant(room.imageUrl, 1024)}
              srcSet={photoSrcSet(room.imageUrl, PHOTO_FEED_SRCSET) || undefined}
              sizes={PHOTO_FEED_SIZES}
              alt=""
              loading="eager"
              errorLabel={`^${room.name}`}
            />
          ) : (
            <span className="rn-room-banner-fallback" aria-hidden="true">
              ^{room.name}
            </span>
          )}
        </div>
        <div className="rn-room-info">
        <h1 className="rn-room-title">^{room.name}</h1>
        {room.creatorName ? (
          <p className="rn-room-creator">
            by{" "}
            {creator ? (
              <Link href={profilePath(creator.username)}>@{creator.username}</Link>
            ) : (
              <>@{room.creatorName}</>
            )}
            {room.isPrivate ? " · Private" : ""}
          </p>
        ) : null}
        {room.description ? <p className="rn-room-about">{room.description}</p> : null}

        {room.tags.length > 0 ? (
          <div className="rn-tag-row" aria-label="Room tags">
            {room.tags.map((t) => (
              <Link key={t} href="/rooms" className="rn-tag-chip">
                #{t}
              </Link>
            ))}
          </div>
        ) : null}

        <div className="rn-room-actions">
          <Link href="/download/" className="rn-btn-primary">
            <Play size={18} /> Play
          </Link>
          <button
            type="button"
            className="rn-btn-secondary"
            disabled={busy === "cheer" || cheered}
            onClick={() => void onCheer()}
          >
            <Heart size={19} fill={cheered ? "currentColor" : "none"} />
            {cheered ? "Cheered" : "Cheer"}
            {room.cheers !== null ? ` · ${formatCompact(room.cheers)}` : ""}
          </button>
          <button type="button" className="rn-btn-secondary" onClick={onFavourite}>
            <Star size={19} fill={favourite ? "currentColor" : "none"} />
            {favourite ? "Favourited" : "Favourite"}
          </button>
          {creator && creator.uid !== user?.uid ? (
            <button
              type="button"
              className="rn-btn-secondary"
              disabled={busy === "subscribe"}
              onClick={() => void onSubscribe()}
            >
              <Users size={19} />
              {subscribed ? "Subscribed" : "Subscribe"}
            </button>
          ) : null}
          {/* No "Message creator": messaging is friends-only. */}
          <button type="button" className="rn-btn-secondary" onClick={() => void onShare()}>
            <Share2 size={19} /> Share
          </button>
        </div>

        </div>
      </div>

      <div className="rn-room-body">
        {stats.length > 0 ? (
          <dl className="rn-stats-row">
            {stats.map((s) => (
              <div key={s.label}>
                <dt>{s.label}</dt>
                <dd>{s.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}

        <div className="rn-profile-tabs rn-room-tabs" role="tablist" aria-label="Room">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "photos"}
            className={tab === "photos" ? "is-active" : ""}
            onClick={() => setTab("photos")}
          >
            <Camera size={18} /> PHOTOS
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "events"}
            className={tab === "events" ? "is-active" : ""}
            onClick={() => setTab("events")}
          >
            <CalendarDays size={18} /> EVENTS
          </button>
        </div>

        {tab === "photos" ? (
          <section className="rn-photos-panel">
            <h2 className="rn-col-title">Photos In This Room</h2>
            <div className="rn-profile-tabs rn-photo-sort" role="tablist" aria-label="Photo sort">
              <button type="button" role="tab" aria-selected={photoSort === "popular"}
                className={photoSort === "popular" ? "is-active" : ""}
                onClick={() => setPhotoSort("popular")}>POPULAR</button>
              <button type="button" role="tab" aria-selected={photoSort === "new"}
                className={photoSort === "new" ? "is-active" : ""}
                onClick={() => setPhotoSort("new")}>NEW</button>
            </div>
            {photosLoading ? (
              <div className="rn-photo-grid" aria-label="Loading photos">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="rn-skel-card" aria-hidden="true">
                    <div className="rn-skel-media" />
                  </div>
                ))}
              </div>
            ) : photosEmpty ? (
              <div className="rn-empty">
                <h3>No photos have been taken in this room yet</h3>
                <p>
                  Take one with the Flux Rec camera, mark it Public and
                  Save — it will show up here with its caption.
                </p>
                {gamePhotos === "error" ? (
                  <p role="alert">
                    The in-game photo feed couldn&apos;t be reached just
                    now, so game photos may be missing from this list.
                  </p>
                ) : null}
              </div>
            ) : (
              <>
                {gamePhotos === "error" ? (
                  <p className="rn-search-note" role="alert">
                    In-game photos couldn&apos;t load — showing feed posts
                    only.
                  </p>
                ) : null}
                <div className="rn-photo-grid">
                  {sortedGamePhotos.map((photo) => (
                    <Link
                      key={`game-${photo.id}`}
                      href={photoPath(photo.id)}
                      className="rn-photo-cell-link"
                    >
                      <SafeImg
                        src={photoVariant(photo.url, 512)}
                        srcSet={photoSrcSet(photo.url, PHOTO_GRID_SRCSET) || undefined}
                        sizes={PHOTO_GRID_SIZES}
                        alt={photo.caption || `Photo in ${room.name}`}
                        errorLabel="Photo unavailable"
                      />
                      {photo.caption ? (
                        <span className="rn-photo-caption">{photo.caption}</span>
                      ) : null}
                      <small>
                        {photo.username ? `@${photo.username} · ` : ""}
                        {photo.cheers ?? 0} cheers
                        {photo.createdAt
                          ? ` · ${new Date(photo.createdAt).toLocaleDateString()}`
                          : ""}
                      </small>
                    </Link>
                  ))}
                  {feedOnlyPhotos.map((post) => (
                    <Link key={post.id} href={postPath(post.id)} className="rn-photo-cell-link">
                      <SafeImg
                        src={photoVariant(post.media[0].thumbUrl || post.media[0].url, 512)}
                        srcSet={photoSrcSet(post.media[0].url, PHOTO_GRID_SRCSET) || undefined}
                        sizes={PHOTO_GRID_SIZES}
                        alt={post.text || `Photo in ${room.name}`}
                        errorLabel="Photo unavailable"
                      />
                      <small>
                        {post.author?.username ? `@${post.author.username} · ` : ""}
                        {post.likesCount} cheers
                      </small>
                    </Link>
                  ))}
                </div>
              </>
            )}
          </section>
        ) : events === null ? (
          <div aria-label="Loading events">
            <div className="rn-skel-card" aria-hidden="true">
              <div className="rn-skel-line" style={{ width: "45%" }} />
              <div className="rn-skel-line" style={{ width: "70%" }} />
            </div>
          </div>
        ) : events.length === 0 ? (
          <div className="rn-empty">
            <h3>No events in this room yet</h3>
            <p>Host a meetup here and it will show up on this page.</p>
            <Link href="/events">Browse events</Link>
          </div>
        ) : (
          <div>
            {events.map((event) => (
              <Link key={event.id} href={eventPath(event.id)} className="rn-event-card">
                {event.coverUrl ? <SafeImg src={event.coverUrl} alt="" /> : null}
                <span className="rn-event-foot">
                  <b>{event.title}</b>
                  <small>
                    <CalendarDays size={14} />{" "}
                    {new Date(event.startAt).toLocaleString()} ·{" "}
                    {event.attendeeCount} attending
                    {event.host?.username ? ` · @${event.host.username}` : ""}
                  </small>
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
