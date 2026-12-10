"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Crown, Gamepad2 } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import {
  getGameProfile,
  getPhotoFeed,
  getPlayerPhotos,
  parseTakenAt,
  type GamePhoto,
  type GameProfile,
} from "@/services/fluxrec-account";
import { gamePhotoCaption, shareGamePhoto } from "@/services/fluxrec-bridge";

function PhotoTile({ photo, action }: { photo: GamePhoto; action?: React.ReactNode }) {
  const when = parseTakenAt(photo.takenAt);
  return (
    <figure className="fluxrec-photo">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.url} alt={gamePhotoCaption(photo)} loading="lazy" />
      <figcaption>
        {photo.username ? `@${photo.username} · ` : ""}
        {photo.roomName || "Flux Rec"}
        {when ? ` · ${when.toLocaleDateString()}` : ""}
      </figcaption>
      {action}
    </figure>
  );
}

/** Public or private Flux Rec photos for a profile. Private is owner-only. */
export function GamePhotosPanel({ accountId, mode }: { accountId: number; mode: "public" | "private" }) {
  const { user } = useAuth();
  const [photos, setPhotos] = useState<GamePhoto[] | null>(null);
  const [error, setError] = useState(false);
  const [posting, setPosting] = useState<GamePhoto | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    setPhotos(null);
    setError(false);
    getPlayerPhotos(accountId, 100)
      .then((list) => alive && setPhotos(list.filter((p) => (mode === "public" ? p.visibility === "public" : p.visibility !== "public"))))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [accountId, mode]);

  const post = async () => {
    if (!user || !posting) return;
    setBusy(true);
    try {
      await shareGamePhoto(user.uid, posting, text);
      setPhotos((list) => (list || []).filter((p) => p.id !== posting.id));
      toast.success("Posted to Flux");
      setPosting(null);
      setText("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't post this photo.");
    } finally {
      setBusy(false);
    }
  };

  if (error) return <div className="xxempty"><h3>Flux Rec photos are offline</h3><p>Try again in a moment.</p></div>;
  if (!photos) return <div className="xxempty"><p>Loading photos…</p></div>;
  if (!photos.length)
    return (
      <div className="xxempty">
        <h3>{mode === "public" ? "No Flux Rec photos yet" : "No private photos"}</h3>
        <p>{mode === "public" ? "Photos taken in Flux Rec and shared publicly show up here." : "Photos you keep private in game show up here, ready to post."}</p>
      </div>
    );

  return (
    <>
      <div className="fluxrec-photos">
        {photos.map((p) => (
          <PhotoTile
            key={String(p.id)}
            photo={p}
            action={mode === "private" ? (
              <button type="button" className="fluxrec-btn" onClick={() => { setPosting(p); setText(""); }}>Post</button>
            ) : undefined}
          />
        ))}
      </div>
      {posting ? (
        <div className="fluxrec-dialog" role="dialog" aria-modal="true" aria-label="Post photo" onClick={() => !busy && setPosting(null)}>
          <div onClick={(e) => e.stopPropagation()}>
            <p className="font-black text-lg">Post to Flux</p>
            <PhotoTile photo={posting} />
            <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={gamePhotoCaption(posting)} maxLength={500} disabled={busy} />
            <p className="fluxrec-muted">Posting makes this photo public in Flux Rec too.</p>
            <div className="flex justify-end gap-2">
              <button type="button" className="fluxrec-btn is-ghost" onClick={() => setPosting(null)} disabled={busy}>Cancel</button>
              <button type="button" className="fluxrec-btn" onClick={() => void post()} disabled={busy}>{busy ? "Posting…" : "Post"}</button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

/** Level, Plus badge and subscriber count for a linked game account. */
export function GameProfileCard({ username }: { username: string }) {
  const [info, setInfo] = useState<GameProfile | null>(null);
  useEffect(() => {
    let alive = true;
    getGameProfile(username).then((p) => alive && setInfo(p)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [username]);
  if (!info) return null;
  return (
    <div className="fluxrec-gamecard">
      <Gamepad2 className="h-4 w-4 text-[var(--fluxrec-blue)]" />
      <span>Flux Rec <b>@{info.username}</b></span>
      <span>Level <b>{info.level}</b></span>
      <span><b>{info.subscriberCount.toLocaleString()}</b> subscribers</span>
      {info.plus ? <span className="fluxrec-plus"><Crown className="mr-1 inline h-3 w-3" />Plus</span> : null}
    </div>
  );
}

/** Strip of the newest public Flux Rec photos for the home feed. */
export function GamePhotoFeedStrip() {
  const [photos, setPhotos] = useState<GamePhoto[]>([]);
  useEffect(() => {
    let alive = true;
    getPhotoFeed(30).then((p) => alive && setPhotos(p)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  if (!photos.length) return null;
  return (
    <section aria-label="Flux Rec photos">
      <h2 className="fluxrec-section-title flex items-center gap-2"><Gamepad2 className="h-5 w-5 text-[var(--fluxrec-blue)]" /> New in Flux Rec</h2>
      <div className="fluxrec-strip">
        {photos.map((p) => <PhotoTile key={String(p.id)} photo={p} />)}
      </div>
    </section>
  );
}

