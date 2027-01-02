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
  UserPlus,
  UserCheck,
} from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { useAuth } from "@/contexts/auth-context";
import { getUserByUsername, isGameOnlyUid } from "@/services/users";
import {
  fetchFluxRecRooms,
  fetchLinkedRooms,
  formatCompact,
  type FluxRecRoom,
  fetchGameTokens,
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
  getFollowCounts,
} from "@/services/follows";
import {
  fetchPublicGameProfile,
  mirrorGameSocial,
  type PublicGameProfile,
} from "@/services/game-profile";
import { gameImageFallbackUrl } from "@/services/fluxrec-pairing";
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
import {
  PHOTO_GRID_SIZES,
  PHOTO_GRID_SRCSET,
  photoSrcSet,
  photoVariant,
} from "@/lib/photo-url";
import { absoluteAppUrl, eventPath, photoPath, profilePath, roomPath } from "@/lib/routes";
import { getEventsByHost, type FluxEvent } from "@/services/events";
import { listGameFriends, type GamePlayer } from "@/services/game-messages";
import {
  listMyPublishedRooms,
  roomThumbUrl,
  setPublishedRoomPrivate,
} from "@/services/game-rooms";

type ProfileTab = "feed" | "photos" | "rooms" | "events";

const TAB_DEFS: { id: ProfileTab; label: string }[] = [
  { id: "feed", label: "Feed" },
  { id: "photos", label: "Photos" },
  { id: "rooms", label: "Rooms" },
  { id: "events", label: "Events" },
];

/** A profile room card: game room, or a site-gallery room the owner
 *  published (publishedId set — only those can publish/unpublish here). */
type ProfileRoom = FluxRecRoom & { publishedId?: string };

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
  const [loadError, setLoadError] = useState(false);
  const [tabLoading, setTabLoading] = useState(false);
  const [following, setFollowing] = useState(false);
  const [followsMe, setFollowsMe] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  // Friends-only messaging: Message shows only for actual game friends.
  const [isGameFriend, setIsGameFriend] = useState<boolean | null>(null);
  const [friendRequestSent, setFriendRequestSent] = useState(false);
  const [listOpen, setListOpen] = useState<
    "followers" | "following" | "friends" | null
  >(null);
  const [listUsers, setListUsers] = useState<UserProfile[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [bannerView, setBannerView] = useState(false);
  const [gameTokens, setGameTokens] = useState<number | null>(null);
  const [gameProfile, setGameProfile] = useState<PublicGameProfile | null>(null);
  const [bannerFailed, setBannerFailed] = useState<string[]>([]);
  const [rooms, setRooms] = useState<ProfileRoom[] | null>(null);
  const [roomToggleBusy, setRoomToggleBusy] = useState<string | null>(null);
  // My real game friends (signed-in viewer): drives the own-profile
  // Friends list/count and Message-vs-Add-Friend in every people list.
  const [myFriends, setMyFriends] = useState<GamePlayer[] | null>(null);
  const [sentRequests, setSentRequests] = useState<Set<string>>(new Set());
  const [subscribedIds, setSubscribedIds] = useState<Set<string>>(new Set());
  const [events, setEvents] = useState<FluxEvent[] | null>(null);

  useEffect(() => {
    const accountId = profile?.fluxRecAccountId;
    if (!accountId) {
      setGameTokens(null);
      setGameProfile(null);
      return;
    }
    let cancelled = false;
    void fetchGameTokens(accountId).then((tokens) => {
      if (!cancelled) setGameTokens(tokens);
    });
    // Game side of the profile: exact picture, banner/background, bio,
    // level, friend/room/subscriber counts. Merged under the site
    // profile (site banner/bio/custom picture win when set).
    void fetchPublicGameProfile(accountId, { includeSubscriberCount: true }).then((game) => {
      if (!cancelled) setGameProfile(game);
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
      setLoadError(false);
      if (!p) {
        setProfile(null);
        setPosts([]);
        return;
      }
      setProfile(p);
      // Game-only account (synthetic game:{id} uid, no Firestore doc):
      // counts/photos/rooms come from the game profile; never read or
      // write Firestore follows/posts under the synthetic uid.
      const gameOnly = isGameOnlyUid(p.uid);
      if (!gameOnly) void getFollowCounts(p.uid).then((counts) => {
        if (counts)
          setProfile((prev) =>
            prev && prev.uid === p.uid
              ? {
                  ...prev,
                  followersCount: counts.followers,
                  followingCount: counts.following,
                }
              : prev
          );
      });
      // Follow state and the post list load together (lane K); game-only
      // profiles skip Firestore follows/posts entirely.
      const [iFollow, theyFollow, fetched] = await Promise.all([
        user && !gameOnly ? isFollowing(user.uid, p.uid) : Promise.resolve(false),
        user && !gameOnly ? isFollowing(p.uid, user.uid) : Promise.resolve(false),
        gameOnly ? Promise.resolve([]) : getUserPosts(p.uid, "posts", user?.uid).catch(() => []),
      ]);
      setFollowing(iFollow);
      setFollowsMe(theyFollow);
      const canSeePrivate = user?.uid === p.uid || !p.isPrivate || theyFollow;
      let list = canSeePrivate && !gameOnly ? fetched : [];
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
      // A backend/network failure is not "account doesn't exist".
      if (!profileRef.current) setLoadError(true);
    } finally {
      setLoading(false);
      setTabLoading(false);
    }
  }, [username, user, tab]);

  useEffect(() => {
    load();
  }, [load]);

  const isOwn = !!(me?.uid && profile?.uid === me.uid);

  // Rooms tab + Room Showcase.
  // Owner: public AND private rooms — linked game rooms (the accounts
  // worker returns private ones only to the owner session) merged with
  // rooms published to the site gallery. Without a game session the
  // private game rooms are unreachable, so public game rooms + gallery
  // rooms show and the tab says why. Other viewers: public rooms only,
  // matched by creator account id (creatorName is a display name, which
  // silently missed rooms when it differed from the username).
  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    setRooms(null);
    const publicGameRooms = async (): Promise<ProfileRoom[]> => {
      const all = (await fetchFluxRecRooms()) || [];
      const uname = profile.username.toLowerCase();
      return all.filter(
        (r) =>
          !r.isPrivate &&
          ((profile.fluxRecAccountId &&
            r.creatorAccountId === profile.fluxRecAccountId) ||
            (r.creatorName || "").toLowerCase() === uname),
      );
    };
    const loadRooms = async (): Promise<ProfileRoom[]> => {
      if (!isOwn) return publicGameRooms();
      const token = readStoredFluxToken();
      const [gameRooms, galleryRooms] = await Promise.all([
        token
          ? fetchLinkedRooms(token).catch(() => [] as FluxRecRoom[])
          : publicGameRooms(),
        isGameOnlyUid(profile.uid)
          ? Promise.resolve([])
          : listMyPublishedRooms(profile.uid),
      ]);
      const merged: ProfileRoom[] = [...gameRooms];
      const seen = new Set(merged.map((r) => r.name.trim().toLowerCase()));
      for (const room of galleryRooms) {
        // A gallery twin of a game room would duplicate the card (and a
        // toggle on it would not change the game room) — game wins.
        if (seen.has(room.name.trim().toLowerCase())) continue;
        seen.add(room.name.trim().toLowerCase());
        merged.push({
          id: `published-${room.id}`,
          roomId: 0,
          name: room.name,
          description: room.description,
          imageUrl: roomThumbUrl(room),
          maxPlayers: 0,
          isRRO: false,
          tags: room.tags,
          visits: room.visits,
          cheers: room.cheers,
          favorites: 0,
          creatorAccountId: profile.fluxRecAccountId ?? null,
          creatorName: profile.username,
          creatorAvatarUrl: null,
          isPrivate: Boolean(room.isPrivate),
          publishedId: room.id,
        });
      }
      return merged;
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
  }, [profile?.uid, profile?.username, profile?.fluxRecAccountId, isOwn]);

  // Publish / unpublish a site-gallery room (Firestore isPrivate).
  // Game rooms have no website visibility endpoint; their toggle lives
  // in Flux Rec, and the Rooms tab note says so.
  const toggleRoomPublished = async (room: ProfileRoom) => {
    if (!room.publishedId || roomToggleBusy) return;
    const nextPrivate = !room.isPrivate;
    setRoomToggleBusy(room.id);
    setRooms((prev) =>
      prev?.map((r) => (r.id === room.id ? { ...r, isPrivate: nextPrivate } : r)) ?? prev
    );
    try {
      await setPublishedRoomPrivate(room.publishedId, nextPrivate);
      toast.success(
        nextPrivate
          ? `^${room.name} is now private — only you can see it here`
          : `^${room.name} is now public`
      );
    } catch {
      setRooms((prev) =>
        prev?.map((r) => (r.id === room.id ? { ...r, isPrivate: room.isPrivate } : r)) ?? prev
      );
      toast.error("Couldn't change that room's visibility — try again.");
    } finally {
      setRoomToggleBusy(null);
    }
  };

  // Events tab: real events service, hosted by this user.
  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    setEvents(null);
    if (isGameOnlyUid(profile.uid)) {
      setEvents([]);
      return;
    }
    void getEventsByHost(profile.uid)
      .then((hosted) => {
        if (!cancelled) setEvents(hosted);
      })
      .catch(() => {
        if (!cancelled) setEvents([]);
      });
    return () => {
      cancelled = true;
    };
  }, [profile?.uid]);
  const canSeePrivate = isOwn || !profile?.isPrivate || followsMe;

  // The viewer's real game friends, fetched once per signed-in viewer.
  // Drives: Message-vs-Add-Friend on this profile and in every people
  // list, plus the own-profile Friends count/list. Null = unknown
  // (signed out, no game session, or backend down) — never faked.
  useEffect(() => {
    if (!user) {
      setMyFriends(null);
      return;
    }
    let cancelled = false;
    listGameFriends()
      .then(({ friends }) => {
        if (!cancelled) setMyFriends(friends);
      })
      .catch(() => {
        if (!cancelled) setMyFriends(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const myFriendIds = new Set((myFriends ?? []).map((f) => f.accountId));
  const myFriendNames = new Set(
    (myFriends ?? []).map((f) => f.username.toLowerCase())
  );
  const isMyFriend = (accountId?: number | null, username?: string | null) =>
    myFriends !== null &&
    ((accountId != null && myFriendIds.has(accountId)) ||
      (username != null && myFriendNames.has(username.toLowerCase())));

  useEffect(() => {
    if (!user || !profile || isOwn) {
      setIsGameFriend(null);
      return;
    }
    // Unknown friend list reads as not-friends: Add Friend is the safe
    // action, Message stays friends-only.
    setIsGameFriend(
      isMyFriend(profile.fluxRecAccountId, profile.username)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, profile, isOwn, myFriends]);

  const addFriend = async () => {
    if (!profile) return;
    if (!user) {
      router.push("/login");
      return;
    }
    // Real game friend request (same endpoint the profile lane uses);
    // best-effort — the site follow below still stands if it rejects.
    let mirrored = false;
    const token = readStoredFluxToken();
    if (token && profile.fluxRecAccountId) {
      try {
        const res = await fetch(
          `https://api.ripo-ripoteam.workers.dev/api/relationships/v2/sendfriendrequest?id=${profile.fluxRecAccountId}`,
          { method: "POST", headers: { Authorization: `Bearer ${token}` } }
        );
        mirrored = res.ok;
      } catch {
        mirrored = false;
      }
    }
    if (isGameOnlyUid(profile.uid) && !mirrored) {
      toast.error("Sign in with your Flux Rec account to add this player");
      return;
    }
    if (!following) await onFollow();
    setFriendRequestSent(true);
    toast.success(
      mirrored
        ? `Friend request sent to @${profile.username} in Flux Rec`
        : `Request sent — you can message @${profile.username} once you're friends in Flux Rec`
    );
  };

  const onFollow = async () => {
    if (!profile) return;
    if (!user) {
      router.push("/login");
      return;
    }
    setFollowLoading(true);
    try {
      if (isGameOnlyUid(profile.uid)) {
        // No site profile to follow: subscribe in the game graph only.
        const ok = await mirrorGameSocial(
          following ? "unsubscribe" : "subscribe",
          profile.fluxRecAccountId ?? 0,
          readStoredFluxToken()
        );
        if (!ok) {
          toast.error(
            "Sign in with your Flux Rec account to subscribe to this player"
          );
          return;
        }
        setFollowing(!following);
        toast.success(
          following
            ? `Unsubscribed from @${profile.username}`
            : `Subscribed to @${profile.username} in Flux Rec`
        );
        return;
      }
      if (following) {
        await unfollowUser(user.uid, profile.uid);
        void mirrorGameSocial(
          "unsubscribe",
          profile.fluxRecAccountId ?? 0,
          readStoredFluxToken()
        );
        setFollowing(false);
        setProfile((p) =>
          p ? { ...p, followersCount: Math.max(0, p.followersCount - 1) } : p
        );
      } else {
        await followUser(user.uid, profile.uid);
        void mirrorGameSocial(
          "subscribe",
          profile.fluxRecAccountId ?? 0,
          readStoredFluxToken()
        );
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

  const openList = async (type: "followers" | "following" | "friends") => {
    if (!profile) return;
    setListOpen(type);
    setListUsers([]);
    if (type === "friends") return; // rendered from the game profile
    if (isGameOnlyUid(profile.uid)) return; // game counts only, no site list
    setListLoading(true);
    try {
      const users =
        type === "followers"
          ? await getFollowers(profile.uid, 200)
          : await getFollowing(profile.uid, 200);
      setListUsers(users);
    } finally {
      setListLoading(false);
    }
  };

  // One row shape for Friends / Subscribers / Subscribed lists.
  type PersonRow = {
    key: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    accountId: number | null;
    uid: string | null;
    decorations?: UserProfile["decorations"];
  };

  const personAction = async (person: PersonRow) => {
    if (!user) {
      router.push("/login");
      return;
    }
    if (person.accountId) {
      // Real game friend request; only mark sent when the game
      // backend accepted it.
      const ok = await mirrorGameSocial(
        "friend-request",
        person.accountId,
        readStoredFluxToken()
      );
      if (ok) {
        setSentRequests((prev) => new Set(prev).add(person.key));
        toast.success(`Friend request sent to @${person.username} in Flux Rec`);
      } else {
        toast.error("Sign in with your Flux Rec account to add this player");
      }
      return;
    }
    if (person.uid) {
      // No game account to friend-request: subscribe on Flux social.
      try {
        await followUser(user.uid, person.uid);
        setSubscribedIds((prev) => new Set(prev).add(person.key));
        toast.success(`Subscribed to @${person.username}`);
      } catch {
        toast.error("Could not subscribe — try again.");
      }
    }
  };

  const renderPersonRow = (person: PersonRow) => {
    const isMe =
      (me?.uid && person.uid === me.uid) ||
      (me?.username &&
        person.username.toLowerCase() === me.username.toLowerCase());
    const friend = isMyFriend(person.accountId, person.username);
    const sent = sentRequests.has(person.key);
    const subscribed = subscribedIds.has(person.key);
    return (
      <div key={person.key} className="rn-people-row">
        <Link
          href={profilePath(person.username)}
          onClick={() => setListOpen(null)}
          className="rn-people-id"
        >
          <UserAvatar
            user={{
              displayName: person.displayName,
              username: person.username,
              avatarUrl: person.avatarUrl,
            }}
            decorations={person.decorations}
            size="md"
            clickable={false}
          />
          <span>
            <b>{person.displayName}</b>
            <small>@{person.username}</small>
          </span>
        </Link>
        {isMe ? (
          <span className="rn-people-you">You</span>
        ) : friend ? (
          <Link
            href={
              person.accountId
                ? `/messages?player=${person.accountId}`
                : `/messages?to=${encodeURIComponent(person.username)}`
            }
            onClick={() => setListOpen(null)}
            className="rn-people-action"
          >
            <MessageCircle size={16} /> Message
          </Link>
        ) : (
          <button
            type="button"
            className="rn-people-action is-primary"
            disabled={sent || subscribed}
            onClick={() => void personAction(person)}
          >
            {sent ? (
              <>
                <UserCheck size={16} /> Request sent
              </>
            ) : subscribed ? (
              <>
                <UserCheck size={16} /> Subscribed
              </>
            ) : person.accountId || !user ? (
              <>
                <UserPlus size={16} /> Add Friend
              </>
            ) : (
              "Subscribe"
            )}
          </button>
        )}
      </div>
    );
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

  const openDm = () => {
    if (!user || !profile) return;
    // Same inbox as in-game: deep-link by game account id when known,
    // else by username (resolved against game accounts on /messages).
    router.push(
      profile.fluxRecAccountId
        ? `/messages?player=${profile.fluxRecAccountId}`
        : `/messages?to=${encodeURIComponent(profile.username)}`
    );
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

  if (!profile && loadError) {
    return (
      <div className="rn-empty">
        <h3>Couldn&apos;t load this profile</h3>
        <p>Check your connection and try again.</p>
        <button type="button" className="rn-btn-secondary" onClick={() => void load()}>
          Try again
        </button>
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
    : gameProfile?.createdAt
      ? format(new Date(gameProfile.createdAt), "MMMM yyyy")
      : null;

  const bannerDeco = getCatalogItem(profile.decorations?.bannerDecorationId);
  const shopFlair = flairForDecoration(profile.decorations?.badgeId);
  const isBusiness = profile.accountType === "business";
  // Banner priority: site banner the user set > in-game profile
  // background (bannerImage — never wired before, hence "background
  // from game doesn't load") > shop decoration > Flux blue pattern.
  const bannerPrimary = profile.bannerUrl
    ? assetUrl(profile.bannerUrl)
    : gameProfile?.bannerUrl ?? (bannerDeco?.imageUrl ? assetUrl(bannerDeco.imageUrl) : null);
  const bannerFallback = bannerPrimary ? gameImageFallbackUrl(bannerPrimary) : null;
  const bannerSrc =
    bannerPrimary && !bannerFailed.includes(bannerPrimary)
      ? bannerPrimary
      : bannerFallback && !bannerFailed.includes(bannerFallback)
        ? bannerFallback
        : null;
  const failBanner = (src: string) =>
    setBannerFailed((prev) => (prev.includes(src) ? prev : [...prev, src]));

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
        disabled={!bannerSrc}
        aria-label={bannerSrc ? "View banner" : undefined}
        style={bannerSrc ? { cursor: "zoom-in" } : undefined}
      >
        {bannerSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={bannerSrc}
            alt=""
            loading="eager"
            onError={() => failBanner(bannerSrc)}
            onLoad={(e) => {
              if (e.currentTarget.naturalWidth <= 2) failBanner(bannerSrc);
            }}
          />
        ) : null}
      </button>

      <div className="rn-profile-body">
        {/* Left identity rail */}
        <aside className="rn-identity">
          <div className="rn-identity-avatar">
            <UserAvatar
              user={{
                ...profile,
                avatarUrl:
                  gameProfile?.avatarUrl &&
                  (!profile.avatarUrl ||
                    profile.avatarUrl.startsWith("/avatars/") ||
                    profile.avatarUrl.includes(".workers.dev/"))
                    ? gameProfile.avatarUrl
                    : profile.avatarUrl,
              }}
              size="xl"
              decorations={profile.decorations}
              clickable={false}
            />
          </div>
          <h1>
            {profile.displayName}{" "}
            {(gameProfile
              ? gameProfile.isVerified === true
              : profile.isVerified) ? (
              <VerifiedBadge className="inline h-6 w-6 align-[-3px]" type={profile.verifiedType === "government" ? "government" : "flux"} />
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
              <b>
                {formatCount(
                  gameProfile?.subscriberCount ?? profile.followersCount
                )}
              </b>{" "}
              <span>Subscribers</span>
            </button>
            {"  ·  "}
            <button type="button" onClick={() => openList("following")}>
              <b>{formatCount(profile.followingCount)}</b> <span>Subscribed</span>
            </button>
            {isOwn || profile.fluxRecAccountId ? (
              <>
                {"  ·  "}
                <button type="button" onClick={() => openList("friends")}>
                  {(() => {
                    const count = isOwn
                      ? (myFriends?.length ??
                        gameProfile?.friendCount ??
                        gameProfile?.friends?.length)
                      : (gameProfile?.friendCount ??
                        gameProfile?.friends?.length);
                    return count !== null && count !== undefined ? (
                      <>
                        <b>{formatCount(count)}</b> <span>Friends</span>
                      </>
                    ) : (
                      <span>Friends</span>
                    );
                  })()}
                </button>
              </>
            ) : null}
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
                  disabled={followLoading}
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
                {isGameFriend ? (
                  <button type="button" className="rn-btn-secondary" onClick={openDm} disabled={!user}>
                    <MessageCircle size={17} /> Message
                  </button>
                ) : (
                  <button
                    type="button"
                    className="rn-btn-secondary"
                    onClick={() => void addFriend()}
                    disabled={friendRequestSent}
                    title="You can only message friends"
                  >
                    <UserPlus size={17} /> {friendRequestSent ? "Request sent" : "Add Friend"}
                  </button>
                )}
                <button type="button" className="rn-btn-secondary" onClick={shareProfile} aria-label="Share profile">
                  <Share2 size={17} />
                </button>
              </>
            )}
          </div>

          <hr />
          {profile.bio || gameProfile?.bio ? (
            <p className="rn-bio">{profile.bio || gameProfile?.bio}</p>
          ) : null}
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
            {gameProfile?.level !== null && gameProfile?.level !== undefined ? (
              <span>
                Level {gameProfile.level} in Flux Rec
                {gameProfile.roomCount !== null
                  ? ` · ${formatCount(gameProfile.roomCount)} rooms`
                  : ""}
                {gameProfile.hasPlus ? " · Flux Rec+" : ""}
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
                              <b>
                                ^{room.name}{" "}
                                {room.isPrivate ? (
                                  <span className="rn-room-private-badge">
                                    <LockKeyhole size={12} /> Private
                                  </span>
                                ) : null}
                              </b>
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
                  postMedia={posts.flatMap((post) =>
                    (post.media || [])
                      .filter((m) => m.type === "image" && m.url)
                      .map((m) => ({ id: post.id, url: m.url }))
                  )}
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
                        ? readStoredFluxToken()
                          ? "Rooms you create in Flux Rec — public and private — will show up here."
                          : "Sign in with your Flux Rec account to see your rooms here, including private ones."
                        : `@${profile.username} has no public Flux Rec rooms yet.`}
                    </p>
                  </div>
                ) : (
                  <>
                    {isOwn ? (
                      <p className="rn-rooms-note">
                        Private rooms are only visible to you.
                        {readStoredFluxToken()
                          ? " Change a game room's visibility in Flux Rec; rooms published here can be published or unpublished below."
                          : " Sign in with your Flux Rec account to see your private game rooms here."}
                      </p>
                    ) : null}
                    <div className="rn-rooms-grid">
                      {rooms.map((room) => (
                        <div key={room.id} className="rn-room-card-wrap">
                          <Link href={roomPath(room.name)} className="rn-room-card">
                            {room.imageUrl ? (
                              <SafeImg src={room.imageUrl} alt="" />
                            ) : (
                              <span className="rn-room-art" aria-hidden="true" />
                            )}
                            <span className="rn-room-foot">
                              <b>
                                ^{room.name}{" "}
                                {room.isPrivate ? (
                                  <span className="rn-room-private-badge">
                                    <LockKeyhole size={12} /> Private
                                  </span>
                                ) : null}
                              </b>
                              <small>
                                {formatCompact(room.cheers)} cheers · {formatCompact(room.visits)} visits
                              </small>
                              {room.description ? (
                                <small className="rn-room-desc">{room.description}</small>
                              ) : null}
                            </span>
                          </Link>
                          {isOwn && room.publishedId ? (
                            <button
                              type="button"
                              className="rn-room-toggle"
                              disabled={roomToggleBusy === room.id}
                              onClick={() => void toggleRoomPublished(room)}
                            >
                              {roomToggleBusy === room.id
                                ? "Saving…"
                                : room.isPrivate
                                  ? "Publish room"
                                  : "Unpublish room"}
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </>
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
        <DialogContent className="rn-profile-dialog overflow-hidden rounded-2xl p-0 sm:max-w-md">
          <DialogHeader className="px-4 py-3" style={{ borderBottom: "1px solid var(--xx-line)" }}>
            <DialogTitle className="text-left text-[17px] font-extrabold">
              {listOpen === "followers"
                ? "Subscribers"
                : listOpen === "friends"
                  ? "Friends in Flux Rec"
                  : "Subscribed"}
            </DialogTitle>
          </DialogHeader>
          <div className="max-h-96 overflow-y-auto py-2">
            {listOpen === "friends" ? (
              (() => {
                // Own list is the viewer's real game friends; another
                // player's list only exists if the backend exposes it.
                const rows: PersonRow[] | null = isOwn
                  ? myFriends?.map((f) => ({
                      key: `game-${f.accountId}`,
                      username: f.username,
                      displayName: f.displayName || f.username,
                      avatarUrl: f.avatarUrl,
                      accountId: f.accountId,
                      uid: null,
                    })) ?? null
                  : (gameProfile?.friends?.map((f) => ({
                      key: `game-${f.accountId ?? f.username}`,
                      username: f.username,
                      displayName: f.displayName || f.username,
                      avatarUrl: f.avatarUrl,
                      accountId: f.accountId,
                      uid: null,
                    })) ?? null);
                if (rows?.length) return rows.map(renderPersonRow);
                const known = isOwn
                  ? (myFriends?.length ?? gameProfile?.friendCount ?? 0)
                  : (gameProfile?.friendCount ?? 0);
                return (
                  <p className="px-4 py-8 text-center text-sm" style={{ color: "var(--xx-gray)" }}>
                    {rows === null && known > 0
                      ? `${formatCount(known)} friends in Flux Rec — the friend list itself isn't public yet.`
                      : isOwn
                        ? myFriends === null
                          ? "Sign in with your Flux Rec account to see your friends here."
                          : "No friends yet — add friends in Flux Rec and they'll show up here."
                        : "No friends yet."}
                  </p>
                );
              })()
            ) : listLoading ? (
              <p className="flex items-center justify-center gap-2 py-8 text-sm" style={{ color: "var(--xx-gray)" }}>
                <Loader2 className="h-4 w-4 animate-spin" /> Loading…
              </p>
            ) : listUsers.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm" style={{ color: "var(--xx-gray)" }}>
                {profile && isGameOnlyUid(profile.uid)
                  ? "This player is in Flux Rec — their subscriber list lives in the game."
                  : listOpen === "followers" &&
                      (gameProfile?.subscriberCount ?? 0) > 0
                    ? `${formatCount(gameProfile?.subscriberCount ?? 0)} subscribers in Flux Rec — the list itself lives in the game.`
                    : listOpen === "followers"
                      ? isOwn
                        ? "No subscribers yet."
                        : `@${profile.username} has no subscribers yet.`
                      : isOwn
                        ? "You're not subscribed to anyone yet."
                        : `@${profile.username} isn't subscribed to anyone yet.`}
              </p>
            ) : (
              listUsers.map((u) =>
                renderPersonRow({
                  key: u.uid,
                  username: u.username,
                  displayName: u.displayName,
                  avatarUrl: u.avatarUrl ?? null,
                  accountId: u.fluxRecAccountId ?? null,
                  uid: u.uid,
                  decorations: u.decorations,
                })
              )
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
  postMedia,
}: {
  visibility: "public" | "private";
  onVisibilityChange: (v: "public" | "private") => void;
  isOwn: boolean;
  authorId: string | null;
  accountId: number | null;
  postMedia: { id: string; url: string }[];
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

  // Private is owner-only: other viewers never get the toggle or tab.
  const effectiveVisibility = isOwn ? visibility : "public";
  const shown = photos.filter((p) => p.visibility === effectiveVisibility);
  // Site-only accounts have no game photos; their post pictures are
  // their photos instead of an empty tab.
  const sitePhotos =
    !accountId && effectiveVisibility === "public" ? postMedia : [];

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
      {isOwn ? (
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
      ) : null}
      {isOwn && accountId && !readStoredFluxToken() ? (
        <p className="rn-photo-note">
          Showing public photos only — sign in with your Flux Rec account
          to see and manage your private in-game photos.
        </p>
      ) : null}
      {loading ? (
        <div aria-label="Loading photos">
          <div className="rn-photo-grid">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="rn-skel-media" aria-hidden="true" />
            ))}
          </div>
        </div>
      ) : shown.length > 0 || sitePhotos.length > 0 ? (
        <div className="rn-photo-grid">
          {sitePhotos.map((photo, i) => (
            <figure key={`${photo.id}-${i}`} className="rn-photo-cell">
              <SafeImg src={photo.url} alt="Post photo" />
            </figure>
          ))}
          {shown.map((photo, photoIndex) => (
            <figure key={photo.id} className="rn-photo-cell">
              <button
                type="button"
                onClick={() => setViewIndex(photoIndex)}
                aria-label="View photo"
              >
                <SafeImg
                  src={photoVariant(photo.url, 512)}
                  srcSet={photoSrcSet(photo.url, PHOTO_GRID_SRCSET) || undefined}
                  sizes={PHOTO_GRID_SIZES}
                  alt={photo.caption || "Flux Rec photo"}
                  errorLabel="Photo unavailable"
                />
              </button>
              {photo.caption ? (
                <span className="rn-photo-caption">{photo.caption}</span>
              ) : null}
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
          <h3>{effectiveVisibility === "public" ? "No public photos yet" : "No private photos yet"}</h3>
          <p>
            {effectiveVisibility === "public"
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
        urls={shown.map((p) => p.fullUrl || photoVariant(p.url, 3840))}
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
