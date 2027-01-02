"use client";

/**
 * Photo page — rec.net /image/{id} structure, static-export-safe as
 * /photo/?id=. Large centred 16:9 card, author row, ^Room link when
 * the backend sends one, date, share copy-link with Flux Rec wording,
 * download, own-photo publish/private + post-to-feed (existing
 * services), related public photos from the same player below.
 * Cheers + comments are real backend state (accounts worker
 * /fluxsocial/photo/:id/cheer|comments, see services/photo-social.ts):
 * the cheer button toggles with an instant count reconciled to the
 * server total, and comments load/post/delete-own below the photo.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Download, Heart, MessageCircle, MoreHorizontal, Send, Share2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/auth-context";
import {
  getFluxRecApiBase,
  FLUX_TOKEN_STORAGE_KEY,
} from "@/services/fluxrec-pairing";
import { fetchCmoRead, markBackendHealthy } from "@/services/flux-fallback";
import {
  fetchLinkedPhotos,
  fetchPublicPhotos,
  postPhotoToFeed,
  setPhotoVisibility,
  type FluxRecPhoto,
} from "@/data/flux-rec-rooms";
import { getUserByUsername } from "@/services/users";
import {
  cheerPhoto,
  deletePhotoComment,
  fetchPhotoComments,
  fetchPhotoSocialState,
  postPhotoComment,
  MAX_PHOTO_COMMENT_LENGTH,
  type PhotoComment,
} from "@/services/photo-social";
import { gameAvatarUrl } from "@/services/fluxrec-pairing";
import { SafeImg } from "@/components/shared/safe-img";
import { photoPath, profilePath, roomPath } from "@/lib/routes";
import {
  PHOTO_DETAIL_SIZES,
  PHOTO_DETAIL_SRCSET,
  PHOTO_GRID_SIZES,
  PHOTO_GRID_SRCSET,
  photoFullUrl,
  photoSrcSet,
  photoVariant,
} from "@/lib/photo-url";

interface SharedPhoto {
  id: number;
  imageUrl: string | null;
  fullUrl?: string | null;
  takenAt?: string | null;
  visibility: "public" | "private";
  owner: { username: string; displayName: string; profileImage?: string } | null;
  roomName?: string | null;
  caption?: string | null;
  cheers?: number | null;
  taggedPlayers?: string[] | null;
}

export default function PhotoPage() {
  const { user } = useAuth();
  const [photo, setPhoto] = useState<SharedPhoto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [related, setRelated] = useState<FluxRecPhoto[]>([]);
  const [ownPhoto, setOwnPhoto] = useState<FluxRecPhoto | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // Real cheer/comment state from the accounts worker. Null = not
  // loaded yet (or backend not deployed): the button stays disabled
  // rather than showing an invented count.
  const [cheers, setCheers] = useState<number | null>(null);
  const [cheeredByMe, setCheeredByMe] = useState(false);
  const [cheerBusy, setCheerBusy] = useState(false);
  const [comments, setComments] = useState<PhotoComment[]>([]);
  const [commentsCount, setCommentsCount] = useState<number | null>(null);
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [commentText, setCommentText] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);

  const load = useCallback(() => {
    const id = new URLSearchParams(window.location.search).get("id")?.trim();
    if (!id) {
      setError("No photo specified.");
      return;
    }
    setError(null);
    const token = window.localStorage.getItem(FLUX_TOKEN_STORAGE_KEY);
    void (async () => {
      const cmo = await fetchCmoRead<{ photo?: SharedPhoto }>(
        `/fluxsocial/photo/${encodeURIComponent(id)}`,
        { token: token ?? undefined, validate: (d) => Boolean(d.photo) }
      );
      if (cmo?.photo) {
        setPhoto(cmo.photo);
        return;
      }
      const res = await fetch(
        `${getFluxRecApiBase()}/fluxsocial/photo/${encodeURIComponent(id)}`,
        { headers: token ? { Authorization: `Bearer ${token}` } : undefined }
      );
      if (!res.ok) throw new Error("not found");
      const data = await res.json();
      if (!data.photo) throw new Error("not found");
      markBackendHealthy();
      setPhoto(data.photo as SharedPhoto);
    })().catch(() => setError("This photo is private or no longer exists."));
  }, []);

  useEffect(load, [load]);

  useEffect(() => {
    if (!photo?.owner?.username) return;
    let alive = true;
    getUserByUsername(photo.owner.username)
      .then((profile) =>
        profile?.fluxRecAccountId
          ? fetchPublicPhotos(profile.fluxRecAccountId)
          : []
      )
      .then((photos) => {
        if (alive)
          setRelated(photos.filter((p) => String(p.id) !== String(photo.id)).slice(0, 9));
      })
      .catch(() => alive && setRelated([]));
    return () => {
      alive = false;
    };
  }, [photo]);

  useEffect(() => {
    if (!photo || !user) return;
    const token = window.localStorage.getItem(FLUX_TOKEN_STORAGE_KEY);
    if (!token) return;
    let alive = true;
    fetchLinkedPhotos(token)
      .then((photos) => {
        if (alive)
          setOwnPhoto(photos.find((p) => String(p.id) === String(photo.id)) ?? null);
      })
      .catch(() => alive && setOwnPhoto(null));
    return () => {
      alive = false;
    };
  }, [photo, user]);

  useEffect(() => {
    if (!photo) return;
    let alive = true;
    fetchPhotoSocialState(photo.id)
      .then((state) => {
        if (!alive) return;
        setCheers(state.cheers);
        setCheeredByMe(state.cheeredByMe);
        setCommentsCount(state.commentsCount);
      })
      .catch(() => alive && setCheers(null));
    fetchPhotoComments(photo.id)
      .then(({ comments: list, count }) => {
        if (!alive) return;
        setComments(list);
        setCommentsCount(count);
        setCommentsError(null);
      })
      .catch(() => alive && setCommentsError("Couldn't load comments."));
    return () => {
      alive = false;
    };
  }, [photo?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const onCheer = async () => {
    if (!photo || cheerBusy) return;
    if (!user) {
      toast.error("Sign in to cheer this photo");
      return;
    }
    const desired = !cheeredByMe;
    // Instant count, reconciled with the server total on return.
    setCheeredByMe(desired);
    setCheers((n) => (n === null ? n : Math.max(0, n + (desired ? 1 : -1))));
    setCheerBusy(true);
    try {
      const result = await cheerPhoto(photo.id);
      setCheeredByMe(result.cheered);
      setCheers(result.cheers);
    } catch (error) {
      setCheeredByMe(!desired);
      setCheers((n) => (n === null ? n : Math.max(0, n + (desired ? -1 : 1))));
      toast.error(error instanceof Error ? error.message : "Couldn't cheer that photo.");
    } finally {
      setCheerBusy(false);
    }
  };

  const onPostComment = async () => {
    if (!photo || commentBusy || !commentText.trim()) return;
    setCommentBusy(true);
    try {
      const { comment, count } = await postPhotoComment(photo.id, commentText);
      setComments((list) => [...list, comment]);
      setCommentsCount(count);
      setCommentText("");
      setCommentsError(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't post that comment.");
    } finally {
      setCommentBusy(false);
    }
  };

  const onDeleteComment = async (comment: PhotoComment) => {
    if (!photo) return;
    const previous = comments;
    setComments((list) => list.filter((c) => c.id !== comment.id));
    setCommentsCount((n) => (n === null ? n : Math.max(0, n - 1)));
    try {
      const { count } = await deletePhotoComment(photo.id, comment.id);
      setCommentsCount(count);
    } catch (error) {
      setComments(previous);
      setCommentsCount((n) => (n === null ? n : n + 1));
      toast.error(error instanceof Error ? error.message : "Couldn't delete that comment.");
    }
  };

  const onShare = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(`Check out this photo in Flux Rec! ${url}`);
      toast.success("Photo link copied");
    } catch {
      toast.message(url);
    }
  };

  const onToggleVisibility = async () => {
    const token = window.localStorage.getItem(FLUX_TOKEN_STORAGE_KEY);
    if (!token || !ownPhoto || busy) return;
    const next = ownPhoto.visibility === "public" ? "private" : "public";
    setBusy(true);
    const ok = await setPhotoVisibility(token, ownPhoto.id, next);
    setBusy(false);
    if (ok) {
      setOwnPhoto({ ...ownPhoto, visibility: next });
      setPhoto((p) => (p ? { ...p, visibility: next } : p));
      toast.success(next === "public" ? "Photo is public" : "Photo is private");
    } else {
      toast.error("Couldn't change that photo's visibility.");
    }
    setMenuOpen(false);
  };

  const onPostToFeed = async () => {
    if (!ownPhoto || !user || busy) return;
    const token = window.localStorage.getItem(FLUX_TOKEN_STORAGE_KEY);
    setBusy(true);
    try {
      await postPhotoToFeed(ownPhoto, user.uid, "", token ?? undefined);
      setOwnPhoto({ ...ownPhoto, visibility: "public", postedToFeed: true });
      toast.success("Posted to your feed");
    } catch {
      toast.error("Couldn't post that photo — try again in a bit.");
    } finally {
      setBusy(false);
      setMenuOpen(false);
    }
  };

  if (error) {
    return (
      <div className="rn-page">
        <div className="rn-empty" role="alert">
          <h3>Photo unavailable</h3>
          <p>{error}</p>
          <button type="button" className="rn-btn-secondary" onClick={load}>
            Retry
          </button>{" "}
          <Link href="/rooms">Browse rooms</Link>
        </div>
      </div>
    );
  }
  if (!photo) {
    return (
      <div className="rn-page rn-photo-page" aria-label="Loading photo">
        <div className="rn-skel-card">
          <div className="rn-skel-line" style={{ width: "35%" }} />
          <div className="rn-skel-media" />
          <div className="rn-skel-line" style={{ width: "25%" }} />
        </div>
      </div>
    );
  }

  return (
    <div className="rn-page rn-photo-page">
      <article className="rn-photo-card">
        <header className="rn-photo-head">
          {photo.owner ? (
            <>
              {photo.owner.profileImage ? (
                <SafeImg src={photo.owner.profileImage} alt="" className="rn-photo-avatar" />
              ) : (
                <span className="rn-photo-avatar rn-search-thumb-empty" aria-hidden="true" />
              )}
              <span className="rn-photo-author">
                <Link href={profilePath(photo.owner.username)}>
                  <b>{photo.owner.displayName || photo.owner.username}</b>{" "}
                  <small>@{photo.owner.username}</small>
                </Link>
                {photo.roomName ? (
                  <Link href={roomPath(photo.roomName)} className="rn-room-name">
                    ^{photo.roomName.replace(/^\^/, "")}
                  </Link>
                ) : null}
              </span>
            </>
          ) : (
            <span className="rn-photo-author">
              <b>Flux Rec photo</b>
            </span>
          )}
          <span className="rn-photo-head-actions">
            <button type="button" className="rn-icon-btn" aria-label="Share photo" onClick={() => void onShare()}>
              <Share2 size={21} />
            </button>
            <span className="rn-menu-wrap">
              <button
                type="button"
                className="rn-icon-btn"
                aria-label="Photo options"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen(!menuOpen)}
              >
                <MoreHorizontal size={22} />
              </button>
              {menuOpen ? (
                <span className="rn-menu" role="menu">
                  {photo.imageUrl ? (
                    <a href={photo.fullUrl || photoFullUrl(photo.imageUrl)} download target="_blank" rel="noopener noreferrer">
                      <Download size={17} /> Download photo
                    </a>
                  ) : null}
                  <button type="button" onClick={() => void onShare()}>
                    <Share2 size={17} /> Copy link
                  </button>
                  {ownPhoto ? (
                    <>
                      <button type="button" disabled={busy} onClick={() => void onToggleVisibility()}>
                        {ownPhoto.visibility === "public" ? "Make private" : "Make public"}
                      </button>
                      {!ownPhoto.postedToFeed ? (
                        <button type="button" disabled={busy} onClick={() => void onPostToFeed()}>
                          <Send size={17} /> Post to feed
                        </button>
                      ) : null}
                    </>
                  ) : null}
                </span>
              ) : null}
            </span>
          </span>
        </header>

        {photo.imageUrl ? (
          <SafeImg
            src={photoVariant(photo.imageUrl, 2048)}
            srcSet={photoSrcSet(photo.imageUrl, PHOTO_DETAIL_SRCSET) || undefined}
            sizes={PHOTO_DETAIL_SIZES}
            alt={photo.caption || "In-game photo"}
            className="rn-photo-main"
            loading="eager"
            fetchPriority="high"
            errorLabel="Photo image unavailable"
          />
        ) : (
          <div className="rn-photo-main rn-photo-missing">Photo image unavailable</div>
        )}

        <footer className="rn-photo-foot">
          <span className="rn-photo-meta">
            <button
              type="button"
              className={`rn-photo-cheer${cheeredByMe ? " is-cheered" : ""}`}
              aria-pressed={cheeredByMe}
              aria-label={cheeredByMe ? "Remove your cheer" : "Cheer this photo"}
              disabled={cheers === null}
              onClick={() => void onCheer()}
            >
              <Heart size={16} fill={cheeredByMe ? "currentColor" : "none"} />{" "}
              {cheers === null ? "Cheer" : `${cheers} cheers`}
            </button>
            <span>
              <MessageCircle size={16} />{" "}
              {commentsCount === null ? "Comments" : `${commentsCount} comments`}
            </span>
            {photo.takenAt ? (
              <span>
                {new Date(photo.takenAt).toLocaleDateString(undefined, {
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
              </span>
            ) : null}
            <span>{photo.visibility === "public" ? "Public" : "Private"}</span>
          </span>
          {photo.caption ? <p className="rn-photo-caption">{photo.caption}</p> : null}
          {photo.taggedPlayers && photo.taggedPlayers.length > 0 ? (
            <p className="rn-photo-tagged">
              With{" "}
              {photo.taggedPlayers.map((name, i) => (
                <span key={name}>
                  {i > 0 ? ", " : ""}
                  <Link href={profilePath(name)}>@{name}</Link>
                </span>
              ))}
            </p>
          ) : null}
          <section className="rn-photo-comments" aria-label="Photo comments">
            {commentsError ? (
              <p className="rn-photo-comments-note" role="alert">{commentsError}</p>
            ) : comments.length === 0 ? (
              <p className="rn-photo-comments-note">
                No comments yet — be the first to cheer this photo on.
              </p>
            ) : (
              <ul className="rn-photo-comment-list">
                {comments.map((comment) => {
                  const avatar = gameAvatarUrl(comment.profileImage);
                  return (
                    <li key={comment.id} className="rn-photo-comment">
                      {avatar ? (
                        <SafeImg src={avatar} alt="" className="rn-photo-comment-avatar" />
                      ) : (
                        <span className="rn-photo-comment-avatar rn-search-thumb-empty" aria-hidden="true" />
                      )}
                      <span className="rn-photo-comment-body">
                        {comment.username ? (
                          <Link href={profilePath(comment.username)}>
                            <b>{comment.displayName}</b> <small>@{comment.username}</small>
                          </Link>
                        ) : (
                          <b>{comment.displayName}</b>
                        )}
                        <span>{comment.text}</span>
                        <small>{new Date(comment.createdAt).toLocaleDateString()}</small>
                      </span>
                      {comment.canDelete ? (
                        <button
                          type="button"
                          className="rn-icon-btn"
                          aria-label="Delete comment"
                          onClick={() => void onDeleteComment(comment)}
                        >
                          <Trash2 size={16} />
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
            {user ? (
              <div className="rn-photo-comment-box">
                <input
                  type="text"
                  value={commentText}
                  maxLength={MAX_PHOTO_COMMENT_LENGTH}
                  placeholder="Add a comment…"
                  aria-label="Add a comment"
                  onChange={(event) => setCommentText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void onPostComment();
                  }}
                />
                <button
                  type="button"
                  className="rn-btn-secondary"
                  disabled={commentBusy || !commentText.trim()}
                  onClick={() => void onPostComment()}
                >
                  {commentBusy ? "Posting…" : "Comment"}
                </button>
              </div>
            ) : (
              <p className="rn-photo-comments-note">
                <Link href="/login">Log in</Link> to cheer and comment on this photo.
              </p>
            )}
          </section>
        </footer>
      </article>

      {related.length > 0 ? (
        <section aria-label="More photos">
          <h2 className="rn-col-title">More Photos</h2>
          <div className="rn-photo-grid">
            {related.map((p) => (
              <Link key={p.id} href={photoPath(p.id)} className="rn-photo-cell-link">
                <SafeImg
                  src={photoVariant(p.url, 512)}
                  srcSet={photoSrcSet(p.url, PHOTO_GRID_SRCSET) || undefined}
                  sizes={PHOTO_GRID_SIZES}
                  alt={p.caption || "In-game photo"}
                  errorLabel="Photo unavailable"
                />
                {p.createdAt ? (
                  <small>{new Date(p.createdAt).toLocaleDateString()}</small>
                ) : null}
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
