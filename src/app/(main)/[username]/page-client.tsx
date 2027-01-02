"use client";

import { SafeImg } from "@/components/shared/safe-img";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Calendar,
  Link as LinkIcon,
  Loader2,
  Globe,
  LockKeyhole,
  Send,
  MessageCircle,
  Share2,
} from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { useAuth } from "@/contexts/auth-context";
import { getUserByUsername } from "@/services/users";
import {
  fetchFluxRecRooms,
  fetchLinkedRooms,
  formatCompact,
  type FluxRecRoom,
  fetchGameTokens,
  fetchPublicGameStats,
  type PublicGameStats,
  fetchLinkedPhotos,
  fetchPublicPhotos,
  postPhotoToFeed,
  setPhotoVisibility,
  type FluxRecPhoto,
} from "@/data/flux-rec-rooms";
import { readStoredFluxToken } from "@/services/fluxrec-pairing";
import { getUserPosts } from "@/services/posts";
import {
  followUser,
  unfollowUser,
  isFollowing,
  getFollowers,
  getFollowing,
} from "@/services/follows";
import type { PostWithAuthor, UserProfile } from "@/types";
import { UserAvatar } from "@/components/shared/user-avatar";
import {
  BusinessBadge,
  ShopFlairBadge,
  VerifiedBadge,
} from "@/components/shared/verified-badge";
import { PostCard } from "@/components/posts/post-card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn, formatCount } from "@/lib/utils";
import { MOOD_OPTIONS } from "@/lib/default-avatars";
import { ImageViewer } from "@/components/shared/image-viewer";
import { MediaLightbox } from "@/components/posts/media-lightbox";
import {
  flairForDecoration,
  getCatalogItem,
} from "@/lib/shop-catalog";
import { assetUrl } from "@/lib/asset-url";
import { absoluteAppUrl, eventPath, profilePath, roomPath } from "@/lib/routes";
import { getEvents, type FluxEvent } from "@/services/events";

type ProfileTab = "feed" | "photos" | "rooms" | "events";

const TAB_DEFS: { id: ProfileTab; label: string }[] = [
  { id: "feed", label: "Feed" },
  { id: "photos", label: "Photos" },
  { id: "rooms", label: "Rooms" },
  { id: "events", label: "Events" },
];

export default function ProfilePage(
  { usernameOverride }: { usernameOverride?: string } = {}
) {
  const params = useParams();
  const username = usernameOverride || String(params.username || "");
  const { user, profile: me } = useAuth();
  const router = useRouter();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [posts, setPosts] = useState<PostWithAuthor[]>([]);
  const [tab, setTab] = useState<ProfileTab>("feed");
  const [photoVisibility, setPhotoVisibility] = useState<"public" | "private">("public");
  const [loading, setLoading] = useState(true);
  const [tabLoading, setTabLoading] = useState(false);
  const [following, setFollowing] = useState(false);
  const [followsMe, setFollowsMe] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [listOpen, setListOpen] = useState<"followers" | "following" | null>(
    null
  );
  const [listUsers, setListUsers] = useState<UserProfile[]>([]);
  const [bannerView, setBannerView] = useState(false);
  const [gameTokens, setGameTokens] = useState<number | null>(null);
  const [gameStats, setGameStats] = useState<PublicGameStats | null>(null);
  const [rooms, setRooms] = useState<FluxRecRoom[] | null>(null);
  const [events, setEvents] = useState<FluxEvent[] | null>(null);

  useEffect(() => {
    const accountId = profile?.fluxRecAccountId;
    if (!accountId) {
      setGameTokens(null);
      return;
    }
    let cancelled = false;
    void fetchGameTokens(accountId).then((tokens) => {
      if (!cancelled) setGameTokens(tokens);
    });
    void fetchPublicGameStats(accountId).then((st) => {
      if (!cancelled) setGameStats(st);
    });
    return () => {
      cancelled = true;
    };
  }, [profile?.fluxRecAccountId]);

  // Reset to a clean state when navigating between profiles so stale data
  // never renders as the new profile while it loads.
  useEffect(() => {
    setProfile(null);
    setPosts([]);
    setTab("feed");
    setPhotoVisibility("public");
  }, [username]);

  const profileRef = useRef<UserProfile | null>(null);
  profileRef.current = profile;

  const load = useCallback(async () => {
    const tabSwitch = profileRef.current !== null;
    if (tabSwitch) {
      setTabLoading(true);
    } else {
      setLoading(true);
    }
    try {
      const p = await getUserByUsername(username);
      if (!p) {
        setProfile(null);
        setPosts([]);
        return;
      }
      setProfile(p);
      if (user) {
        const [iFollow, theyFollow] = await Promise.all([
          isFollowing(user.uid, p.uid),
          isFollowing(p.uid, user.uid),
        ]);
        setFollowing(iFollow);
        setFollowsMe(theyFollow);
      }
      const canSeePrivate = user?.uid === p.uid || !p.isPrivate || (user ? await isFollowing(p.uid, user.uid) : false);
      let list = canSeePrivate
        ? await getUserPosts(p.uid, "posts", user?.uid)
        : [];
      // Pin first on posts tab
      if (tab === "feed" && p.pinnedPostId) {
        const pin = list.find((x) => x.id === p.pinnedPostId);
        if (pin) {
          list = [pin, ...list.filter((x) => x.id !== pin.id)];
        } else {
          try {
            const { getPost } = await import("@/services/posts");
            const pinned = await getPost(p.pinnedPostId, user?.uid);
            if (pinned && !pinned.isDeleted) list = [pinned, ...list];
          } catch {
            /* ignore pin fetch */
          }
        }
      }
      setPosts(list);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
      setTabLoading(false);
    }
  }, [username, user, tab]);

  useEffect(() => {
    load();
  }, [load]);

  const isOwn = !!(me?.uid && profile?.uid === me.uid);

  // Rooms tab + Room Showcase: own linked rooms when signed in as owner,
  // otherwise the public game-backend rooms created by this username.
  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    setRooms(null);
    const loadRooms = async () => {
      const token = isOwn ? readStoredFluxToken() : null;
      if (token) return fetchLinkedRooms(token);
      const all = (await fetchFluxRecRooms()) || [];
      const uname = profile.username.toLowerCase();
      return all.filter(
        (r) => !r.isPrivate && (r.creatorName || "").toLowerCase() === uname,
      );
    };
    void loadRooms()
      .then((list) => {
        if (!cancelled) setRooms(list);
      })
      .catch(() => {
        if (!cancelled) setRooms([]);
      });
    return () => {
      cancelled = true;
    };
  }, [profile, isOwn]);

  // Events tab: real events service, hosted by this user.
  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    setEvents(null);
    void getEvents(60)
      .then((all) => {
        if (!cancelled) setEvents(all.filter((e) => e.hostId === profile.uid));
      })
      .catch(() => {
        if (!cancelled) setEvents([]);
      });
    return () => {
      cancelled = true;
    };
  }, [profile]);
  const canSeePrivate = isOwn || !profile?.isPrivate || followsMe;

  const onFollow = async () => {
    if (!user || !profile) return;
    setFollowLoading(true);
    try {
      if (following) {
        await unfollowUser(user.uid, profile.uid);
        setFollowing(false);
        setProfile((p) =>
          p ? { ...p, followersCount: Math.max(0, p.followersCount - 1) } : p
        );
      } else {
        await followUser(user.uid, profile.uid);
        setFollowing(true);
        setProfile((p) =>
          p ? { ...p, followersCount: p.followersCount + 1 } : p
        );
      }
    } catch {
      toast.error("Could not update follow");
    } finally {
      setFollowLoading(false);
    }
  };

  const openList = async (type: "followers" | "following") => {
    if (!profile) return;
    setListOpen(type);
    const users =
      type === "followers"
        ? await getFollowers(profile.uid)
        : await getFollowing(profile.uid);
    setListUsers(users);
  };

  const shareProfile = async () => {
    if (!profile) return;
    const url = absoluteAppUrl(profilePath(profile.username));
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Profile link copied");
    } catch {
      toast.message(url);
    }
  };

  const openDm = async () => {
    if (!user || !profile) return;
    try {
      const { getOrCreateDm } = await import("@/services/chats");
      const id = await getOrCreateDm(user.uid, profile.uid);
      router.push(`/messages?c=${id}`);
    } catch {
      toast.error("Could not open chat");
    }
  };

  if (loading && !profile) {
    return (
      <div className="rn-profile" aria-label="Loading profile">
        <div className="rn-profile-banner" aria-hidden="true" />
        <div className="rn-profile-body">
          <div className="rn-identity">
            <div className="rn-identity-avatar" aria-hidden="true" />
            <div className="rn-skel-line" style={{ width: "60%", height: 30 }} />
            <div className="rn-skel-line" style={{ width: "40%" }} />
          </div>
          <div className="rn-profile-main">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="rn-skel-card" aria-hidden="true">
                <div className="rn-skel-line" style={{ width: "38%" }} />
                <div className="rn-skel-media" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="rn-empty">
        <h3>This account doesn&apos;t exist</h3>
        <p>Try searching for something else.</p>
        <button type="button" className="rn-btn-secondary" onClick={() => router.back()}>
          <ArrowLeft size={17} /> Go back
        </button>
      </div>
    );
  }

  const joined = profile.createdAt?.toDate
    ? format(profile.createdAt.toDate(), "MMMM yyyy")
    : null;

  const bannerDeco = getCatalogItem(profile.decorations?.bannerDecorationId);
  const shopFlair = flairForDecoration(profile.decorations?.badgeId);
  const isBusiness = profile.accountType === "business";
  const bannerSrc = profile.bannerUrl ? assetUrl(profile.bannerUrl) : bannerDeco?.imageUrl ? assetUrl(bannerDeco.imageUrl) : null;

  const lastActive = profile.lastActiveAt?.toDate?.();
  const onlineNow = followsMe && lastActive ? Date.now() - lastActive.getTime() < 120000 : false;

  const showcaseRooms = (rooms || []).slice(0, 4);

  return (
    <div className="rn-profile">
      {/* Full-width banner */}
      <button
        type="button"
        className="rn-profile-banner"
        onClick={() => { if (bannerSrc) setBannerView(true); }}
        aria-label={bannerSrc ? "View banner" : undefined}
        style={bannerSrc ? { cursor: "zoom-in" } : undefined}
      >
        {bannerSrc ? <SafeImg src={bannerSrc} alt="" loading="eager" /> : null}
      </button>

      <div className="rn-profile-body">
        {/* Left identity rail */}
        <aside className="rn-identity">
          <div className="rn-identity-avatar">
            <UserAvatar
              user={profile}
              size="xl"
              decorations={profile.decorations}
              clickable={false}
            />
          </div>
          <h1>
            {profile.displayName}{" "}
            {profile.isVerified ? (
              <VerifiedBadge className="inline h-6 w-6 align-[-3px]" type={isBusiness ? "business" : profile.verifiedType || "flux"} />
            ) : null}
            {isBusiness ? <BusinessBadge /> : null}
            {shopFlair ? <ShopFlairBadge emoji={shopFlair.emoji} label={shopFlair.label} /> : null}
          </h1>
          <p className="rn-handle">
            @{profile.username}
            {followsMe && !isOwn ? " · Subscribes to you" : ""}
          </p>
          <p className="rn-subscribers">
            <button type="button" onClick={() => openList("followers")}>
              <b>{formatCount(profile.followersCount)}</b> <span>Subscribers</span>
            </button>
            {"  ·  "}
            <button type="button" onClick={() => openList("following")}>
              <b>{formatCount(profile.followingCount)}</b> <span>Subscribed</span>
            </button>
          </p>

          <div className="rn-profile-actions">
            {isOwn ? (
              <>
                <Link href="/settings/profile" className="rn-btn-primary">
                  Edit profile
                </Link>
                <button type="button" className="rn-btn-secondary" onClick={shareProfile}>
                  <Share2 size={17} /> Share
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={followLoading || !user}
                  onClick={onFollow}
                  className={following ? "rn-btn-secondary" : "rn-btn-primary"}
                >
                  {followLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : following ? (
                    "Subscribed"
                  ) : (
                    "Subscribe"
                  )}
                </button>
                <button type="button" className="rn-btn-secondary" onClick={openDm} disabled={!user}>
                  <MessageCircle size={17} /> Message
                </button>
                <button type="button" className="rn-btn-secondary" onClick={shareProfile} aria-label="Share profile">
                  <Share2 size={17} />
                </button>
              </>
            )}
          </div>

          <hr />
          {profile.bio ? <p className="rn-bio">{profile.bio}</p> : null}
          <div className="rn-identity-meta">
            {joined ? (
              <span><Calendar size={17} /> Joined {joined}</span>
            ) : null}
            {profile.website || profile.socialLinks?.website ? (
              <span>
                <LinkIcon size={17} />
                <a
                  href={normalizeUrl(profile.website || profile.socialLinks?.website || "")}
                  target="_blank"
                  rel="noreferrer"
                >
                  {(profile.website || profile.socialLinks?.website || "").replace(/^https?:\/\//, "").slice(0, 32)}
                </a>
              </span>
            ) : null}
            {onlineNow ? (
              <span>
                <span style={{ width: 9, height: 9, borderRadius: 999, background: "#00ba7c", display: "inline-block" }} />
                Online now
              </span>
            ) : null}
            {gameStats ? (
              <span>
                Level {gameStats.level} in Flux Rec · {formatCount(gameStats.roomCount)} rooms ·{" "}
                {formatCount(gameStats.friendCount)} friends
              </span>
            ) : null}
            {gameTokens !== null ? (
              <span>{formatCount(gameTokens)} Flux Rec tokens</span>
            ) : null}
            {profile.mood ? (() => {
              const m = MOOD_OPTIONS.find((x) => x.id === profile.mood);
              return m?.emoji ? <span>{m.emoji} {m.label}</span> : null;
            })() : null}
          </div>
          {profile.socialLinks?.instagram || profile.socialLinks?.tiktok || profile.socialLinks?.youtube || profile.socialLinks?.x ? (
            <div className="rn-identity-meta">
              {profile.socialLinks?.instagram ? <SocialLink label="Instagram" value={profile.socialLinks.instagram} /> : null}
              {profile.socialLinks?.tiktok ? <SocialLink label="TikTok" value={profile.socialLinks.tiktok} /> : null}
              {profile.socialLinks?.youtube ? <SocialLink label="YouTube" value={profile.socialLinks.youtube} /> : null}
              {profile.socialLinks?.x ? <SocialLink label="X" value={profile.socialLinks.x} /> : null}
            </div>
          ) : null}
        </aside>

        {/* Right: tabs + content */}
        <section className="rn-profile-main">
          {!canSeePrivate ? (
            <div className="rn-empty rn-protected">
              <h3>These posts are protected</h3>
              <p>Only approved subscribers can see @{profile.username}&apos;s posts.</p>
            </div>
          ) : (
            <>
              <div className="rn-profile-tabs" role="tablist" aria-label="Profile">
                {TAB_DEFS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === t.id}
                    onClick={() => setTab(t.id)}
                    className={tab === t.id ? "is-active" : ""}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {tab === "feed" ? (
                <>
                  {showcaseRooms.length > 0 ? (
                    <div className="rn-showcase">
                      <h3>Room Showcase</h3>
                      <div className="rn-showcase-grid">
                        {showcaseRooms.map((room) => (
                          <Link
                            key={room.id}
                            href={roomPath(room.name)}
                            className="rn-room-card"
                          >
                            {room.imageUrl ? (
                              <SafeImg src={room.imageUrl} alt="" />
                            ) : (
                              <span className="rn-room-art" aria-hidden="true" />
                            )}
                            <span className="rn-room-foot">
                              <b>^{room.name}</b>
                              <small>
                                {formatCompact(room.cheers)} cheers · {formatCompact(room.visits)} visits
                              </small>
                            </span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {tabLoading ? (
                    <div aria-label="Loading feed">
                      {Array.from({ length: 3 }).map((_, i) => (
                        <div key={i} className="rn-skel-card" aria-hidden="true">
                          <div className="rn-skel-line" style={{ width: "38%" }} />
                          <div className="rn-skel-media" />
                        </div>
                      ))}
                    </div>
                  ) : posts.length === 0 ? (
                    <div className="rn-empty">
                      <h3>No posts yet</h3>
                      <p>
                        {isOwn
                          ? "Share your first post or in-game photo."
                          : `@${profile.username} hasn't posted anything yet.`}
                      </p>
                    </div>
                  ) : (
                    <div>
                      {posts.map((post) => (
                        <PostCard
                          key={post.id}
                          post={post}
                          onChange={(updated) =>
                            setPosts((prev) =>
                              updated.isDeleted
                                ? prev.filter((x) => x.id !== updated.id)
                                : prev.map((x) => (x.id === updated.id ? updated : x))
                            )
                          }
                        />
                      ))}
                    </div>
                  )}
                </>
              ) : tab === "photos" ? (
                <PhotosPanel
                  visibility={photoVisibility}
                  onVisibilityChange={setPhotoVisibility}
                  isOwn={isOwn}
                  authorId={user?.uid ?? null}
                  accountId={profile.fluxRecAccountId ?? null}
                />
              ) : tab === "rooms" ? (
                rooms === null ? (
                  <div className="rn-rooms-grid" aria-label="Loading rooms">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <div key={i} className="rn-skel-card" aria-hidden="true">
                        <div className="rn-skel-media" />
                        <div className="rn-skel-line" style={{ width: "55%" }} />
                      </div>
                    ))}
                  </div>
                ) : rooms.length === 0 ? (
                  <div className="rn-empty">
                    <h3>No rooms yet</h3>
                    <p>
                      {isOwn
                        ? "Rooms you create in Flux Rec will show up here."
                        : `@${profile.username} has no public Flux Rec rooms yet.`}
                    </p>
                  </div>
                ) : (
                  <div className="rn-rooms-grid">
                    {rooms.map((room) => (
                      <Link
                        key={room.id}
                        href={roomPath(room.name)}
                        className="rn-room-card"
                      >
                        {room.imageUrl ? (
                          <SafeImg src={room.imageUrl} alt="" />
                        ) : (
                          <span className="rn-room-art" aria-hidden="true" />
                        )}
                        <span className="rn-room-foot">
                          <b>^{room.name}</b>
                          <small>
                            {formatCompact(room.cheers)} cheers · {formatCompact(room.visits)} visits
                            {room.isPrivate ? " · Private" : ""}
                          </small>
                          {room.description ? (
                            <small className="rn-room-desc">{room.description}</small>
                          ) : null}
                        </span>
                      </Link>
                    ))}
                  </div>
                )
              ) : events === null ? (
                <div aria-label="Loading events">
                  {Array.from({ length: 2 }).map((_, i) => (
                    <div key={i} className="rn-skel-card" aria-hidden="true">
                      <div className="rn-skel-line" style={{ width: "45%" }} />
                      <div className="rn-skel-line" style={{ width: "70%" }} />
                    </div>
                  ))}
                </div>
              ) : events.length === 0 ? (
                <div className="rn-empty">
                  <h3>No events yet</h3>
                  <p>
                    {isOwn
                      ? "Events you host will show up here."
                      : `@${profile.username} hasn't hosted any events yet.`}
                  </p>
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
                          {event.startAt
                            ? format(new Date(event.startAt), "EEE d MMM yyyy, HH:mm")
                            : ""}
                          {" · "}
                          {event.attendeeCount} attending
                        </small>
                        {event.description ? <small>{event.description}</small> : null}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <ImageViewer
        open={bannerView}
        src={bannerSrc}
        alt="Banner"
        onClose={() => setBannerView(false)}
      />

      <Dialog open={!!listOpen} onOpenChange={() => setListOpen(null)}>
        <DialogContent className="overflow-hidden rounded-2xl p-0 sm:max-w-md">
          <DialogHeader className="px-4 py-3" style={{ borderBottom: "1px solid var(--xx-line)" }}>
            <DialogTitle className="text-left text-[17px] font-extrabold">
              {listOpen === "followers" ? "Subscribers" : "Subscribed"}
            </DialogTitle>
          </DialogHeader>
          <div className="max-h-96 overflow-y-auto py-2">
            {listUsers.length === 0 ? (
              <p className="py-8 text-center text-sm" style={{ color: "var(--xx-gray)" }}>
                No users yet
              </p>
            ) : (
              listUsers.map((u) => (
                <Link
                  key={u.uid}
                  href={profilePath(u.username)}
                  onClick={() => setListOpen(null)}
                  className="flex items-center gap-3 px-4 py-2.5 transition"
                  style={{ textDecoration: "none", color: "inherit" }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "var(--xx-card-hover)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                >
                  <UserAvatar user={u} decorations={u.decorations} size="md" clickable={false} />
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-bold leading-tight">
                      {u.displayName}
                    </p>
                    <p className="truncate text-sm" style={{ color: "var(--xx-gray)" }}>
                      @{u.username}
                    </p>
                  </div>
                </Link>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PhotosPanel({
  visibility,
  onVisibilityChange,
  isOwn,
  authorId,
  accountId,
}: {
  visibility: "public" | "private";
  onVisibilityChange: (v: "public" | "private") => void;
  isOwn: boolean;
  authorId: string | null;
  accountId: number | null;
}) {
  const [photos, setPhotos] = useState<FluxRecPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewIndex, setViewIndex] = useState<number | null>(null);
  const [publishBusy, setPublishBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const load = async () => {
      const token = isOwn ? readStoredFluxToken() : null;
      const list = token
        ? await fetchLinkedPhotos(token)
        : accountId
          ? await fetchPublicPhotos(accountId)
          : [];
      if (!cancelled) {
        setPhotos(list);
        setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [isOwn, accountId]);

  const shown = photos.filter((p) => p.visibility === visibility);

  const toggle = async (photo: FluxRecPhoto) => {
    const token = readStoredFluxToken();
    if (!token) return;
    const next = photo.visibility === "public" ? "private" : "public";
    if (await setPhotoVisibility(token, photo.id, next)) {
      setPhotos((prev) =>
        prev.map((p) => (p.id === photo.id ? { ...p, visibility: next } : p))
      );
    }
  };

  const publish = async (photo: FluxRecPhoto) => {
    if (!authorId || publishBusy) return;
    setPublishBusy(true);
    try {
      await postPhotoToFeed(photo, authorId, "", readStoredFluxToken() ?? undefined);
      setPhotos((prev) =>
        prev.map((p) => (p.id === photo.id ? { ...p, visibility: "public", postedToFeed: true } : p))
      );
      toast.success("Photo published to your feed");
    } catch {
      toast.error("Couldn't publish that photo — try again.");
    } finally {
      setPublishBusy(false);
    }
  };

  return (
    <div>
      <div
        className="rn-vis-toggle"
        role="tablist"
        aria-label="Photo visibility"
      >
        <button
          type="button"
          role="tab"
          aria-selected={visibility === "public"}
          onClick={() => onVisibilityChange("public")}
          className={visibility === "public" ? "is-active" : ""}
        >
          Public
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={visibility === "private"}
          onClick={() => onVisibilityChange("private")}
          className={visibility === "private" ? "is-active" : ""}
        >
          <LockKeyhole className="h-3.5 w-3.5" />
          Private
        </button>
      </div>
      {loading ? (
        <div aria-label="Loading photos">
          <div className="rn-photo-grid">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="rn-skel-media" aria-hidden="true" />
            ))}
          </div>
        </div>
      ) : shown.length > 0 ? (
        <div className="rn-photo-grid">
          {shown.map((photo, photoIndex) => (
            <figure key={photo.id} className="rn-photo-cell">
              <button
                type="button"
                onClick={() => setViewIndex(photoIndex)}
                aria-label="View photo"
              >
                <SafeImg
                  src={photo.url}
                  alt={photo.caption || "Flux Rec photo"}
                />
              </button>
              {isOwn ? (
                <button
                  type="button"
                  onClick={() => void toggle(photo)}
                  className="rn-photo-toggle"
                >
                  {photo.visibility === "public" ? "Make private" : "Make public"}
                </button>
              ) : null}
            </figure>
          ))}
        </div>
      ) : (
        <div className="rn-empty">
          <h3>{visibility === "public" ? "No public photos yet" : "No private photos yet"}</h3>
          <p>
            {visibility === "public"
              ? isOwn
                ? "Photos marked Public in Flux Rec will appear here for everyone to see."
                : "Public Flux Rec photos will appear here."
              : isOwn
                ? "Only you can see these. Snap a photo in Flux Rec and mark it Private."
                : "Private photos are only visible to the account owner."}
          </p>
        </div>
      )}
      <MediaLightbox
        open={viewIndex !== null}
        urls={shown.map((p) => p.url)}
        index={viewIndex ?? 0}
        onClose={() => setViewIndex(null)}
        onIndex={setViewIndex}
        caption={viewIndex !== null ? shown[viewIndex]?.caption : undefined}
        actions={
          isOwn && viewIndex !== null && shown[viewIndex] ? (
            <>
              {!shown[viewIndex].postedToFeed ? (
                <button
                  type="button"
                  className="flux-lightbox-action primary"
                  disabled={publishBusy}
                  onClick={() => void publish(shown[viewIndex])}
                >
                  <Send className="h-4 w-4" /> {publishBusy ? "Publishing…" : "Publish to feed"}
                </button>
              ) : (
                <span className="flux-lightbox-action">Posted to feed</span>
              )}
              <button
                type="button"
                className="flux-lightbox-action"
                onClick={() => void toggle(shown[viewIndex])}
              >
                {shown[viewIndex].visibility === "public" ? (
                  <><LockKeyhole className="h-4 w-4" /> Make private</>
                ) : (
                  <><Globe className="h-4 w-4" /> Make public</>
                )}
              </button>
            </>
          ) : null
        }
      />
    </div>
  );
}

function SocialLink({ label, value }: { label: string; value: string }) {
  return (
    <a
      href={normalizeUrl(value)}
      target="_blank"
      rel="noreferrer"
      style={{ fontWeight: 500, color: "var(--xx-gray)" }}
    >
      {label}
    </a>
  );
}

function normalizeUrl(value: string) {
  if (!value) return "#";
  if (value.startsWith("http://") || value.startsWith("https://")) return value;
  if (value.includes(".")) return `https://${value}`;
  return `https://${value}`;
}
