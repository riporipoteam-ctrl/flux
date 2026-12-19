"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  BarChart3,
  Film,
  Gamepad2,
  ImageIcon,
  Loader2,
  ShieldCheck,
  Smile,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { UserAvatar } from "@/components/shared/user-avatar";
import { SafeImg } from "@/components/shared/safe-img";
import { useAuth } from "@/contexts/auth-context";
import { createPost } from "@/services/posts";
import { assertContentAllowed, evaluateContent } from "@/lib/automod";
import { MAX_IMAGES_PER_POST, MAX_POST_LENGTH } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { useDraft } from "@/hooks/use-draft";
import { GifPicker, type GifResult } from "@/components/posts/gif-picker";
import { HashtagSuggest } from "@/components/posts/hashtag-suggest";
import type { MediaItem, PostWithAuthor } from "@/types";

const QUICK_EMOJIS = ["✨", "🔥", "💙", "😂", "🙌", "🚀", "👀", "🎯", "☕", "💯"];

export function SafeComposeBox({
  onSuccess,
  onOptimistic,
  onPostFailed,
  autofocus,
  parentId,
  quoteOfId,
  groupId,
  eventId,
  placeholder = "What's happening?",
}: {
  onSuccess?: (postId: string) => void;
  onOptimistic?: (post: PostWithAuthor) => void;
  onPostFailed?: (postId: string) => void;
  autofocus?: boolean;
  parentId?: string;
  quoteOfId?: string;
  groupId?: string;
  eventId?: string;
  placeholder?: string;
}) {
  const { user, profile, updateProfileOptimistic } = useAuth();
  const useDrafts = !parentId && !quoteOfId && !groupId && !eventId;
  const { text, setText, clearDraft } = useDraft(useDrafts);
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [gifMedia, setGifMedia] = useState<MediaItem[]>([]);
  const [gameMedia, setGameMedia] = useState<MediaItem[]>([]);
  const [showGamePhotos, setShowGamePhotos] = useState(false);
  const [gamePhotos, setGamePhotos] = useState<{ id: string; url: string; caption: string }[] | null>(null);
  const [gamePhotosError, setGamePhotosError] = useState<string | null>(null);
  const [showPoll, setShowPoll] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showGif, setShowGif] = useState(false);
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [posting, setPosting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<string[]>([]);

  useEffect(() => { previewRef.current = previews; }, [previews]);
  useEffect(() => () => previewRef.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const remaining = MAX_POST_LENGTH - text.length;
  const mediaCount = files.length + gifMedia.length + gameMedia.length;
  const moderation = evaluateContent(text, "post");
  const canPost = Boolean(user) && !posting && remaining >= 0 && (text.trim().length > 0 || mediaCount > 0) && moderation.allowed;

  const replaceFiles = (next: File[]) => {
    previewRef.current.forEach((url) => URL.revokeObjectURL(url));
    const urls = next.map((file) => URL.createObjectURL(file));
    previewRef.current = urls;
    setFiles(next);
    setPreviews(urls);
  };

  const onFiles = (list: FileList | null) => {
    if (!list) return;
    const room = Math.max(0, MAX_IMAGES_PER_POST - gifMedia.length - gameMedia.length);
    const accepted = Array.from(list)
      .filter((file) => file.type.startsWith("image/") || file.type.startsWith("video/"))
      .slice(0, room);
    replaceFiles([...files, ...accepted].slice(0, room));
  };

  const onGif = (gif: GifResult) => {
    if (mediaCount >= MAX_IMAGES_PER_POST) {
      toast.error(`Maximum ${MAX_IMAGES_PER_POST} media items`);
      return;
    }
    setGifMedia((items) => [...items, { type: "gif", url: gif.url, width: gif.width, height: gif.height }]);
    setShowGif(false);
  };

  const openGamePhotos = async () => {
    setShowGamePhotos((v) => !v);
    setShowEmoji(false);
    setShowGif(false);
    if (gamePhotos !== null) return;
    setGamePhotosError(null);
    try {
      const [{ readStoredFluxToken }, { fetchLinkedPhotos }] = await Promise.all([
        import("@/services/fluxrec-pairing"),
        import("@/data/flux-rec-rooms"),
      ]);
      const token = readStoredFluxToken();
      if (!token) {
        setGamePhotos([]);
        setGamePhotosError("Sign in with your Flux Rec account to use your in-game photos.");
        return;
      }
      setGamePhotos(await fetchLinkedPhotos(token));
    } catch {
      setGamePhotos([]);
      setGamePhotosError("Couldn't load your Flux Rec photos — try again.");
    }
  };

  const onGamePhoto = (photo: { id: string; url: string }) => {
    if (gameMedia.some((m) => m.url === photo.url)) {
      setGameMedia((items) => items.filter((m) => m.url !== photo.url));
      return;
    }
    if (mediaCount >= MAX_IMAGES_PER_POST) {
      toast.error(`Maximum ${MAX_IMAGES_PER_POST} media items`);
      return;
    }
    setGameMedia((items) => [...items, { type: "image", url: photo.url }]);
  };

  const reset = () => {
    setText("");
    clearDraft();
    replaceFiles([]);
    setGifMedia([]);
    setGameMedia([]);
    setShowGamePhotos(false);
    setShowPoll(false);
    setShowEmoji(false);
    setShowGif(false);
    setPollOptions(["", ""]);
  };

  const submit = async () => {
    if (!user || !canPost) return;
    try {
      assertContentAllowed(text, "post");
      for (const option of pollOptions) {
        if (option.trim()) assertContentAllowed(option, "post");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not publish this post.");
      return;
    }
    // Optimistic: clear the composer and show the post immediately; the
    // network work (upload, hashtags, challenges) finishes in background.
    const snapshot = {
      text,
      files,
      extraMedia: [...gifMedia, ...gameMedia],
      previews: [...previews],
      poll: showPoll ? { options: pollOptions.filter((option) => option.trim()) } : null,
      mediaCount,
    };
    const postId = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
    reset();
    if (onOptimistic && profile && !parentId) {
      onOptimistic({
        id: postId,
        authorId: user.uid,
        text: snapshot.text.trim(),
        media: [
          ...snapshot.previews.map((url) => ({ type: "image" as const, url })),
          ...snapshot.extraMedia,
        ],
        poll: null,
        type: quoteOfId ? "quote" : "post",
        parentId: null,
        rootId: null,
        quoteOfId: quoteOfId ?? null,
        repostOfId: null,
        threadId: null,
        threadOrder: null,
        hashtags: [],
        mentions: [],
        groupId: groupId ?? null,
        eventId: eventId ?? null,
        visibility: "public",
        likesCount: 0,
        repliesCount: 0,
        repostsCount: 0,
        quotesCount: 0,
        bookmarksCount: 0,
        viewsCount: 0,
        isPinnedToProfile: false,
        scheduledFor: null,
        isDraft: false,
        isDeleted: false,
        createdAt: { toDate: () => new Date() },
        updatedAt: { toDate: () => new Date() },
        author: profile,
        likedByMe: false,
        bookmarkedByMe: false,
        repostedByMe: false,
        quotedPost: null,
      } as unknown as PostWithAuthor);
    }
    void (async () => {
      try {
        const newPostId = await createPost({
          authorId: user.uid,
          text: snapshot.text,
          files: snapshot.files,
          extraMedia: snapshot.extraMedia,
          parentId: parentId ?? null,
          quoteOfId: quoteOfId ?? null,
          groupId: groupId ?? null,
          eventId: eventId ?? null,
          type: parentId ? "reply" : quoteOfId ? "quote" : "post",
          poll: snapshot.poll,
          postId,
        });
        updateProfileOptimistic({
          coins: (profile?.coins ?? 0) + 5,
        } as Partial<NonNullable<typeof profile>>);
        onSuccess?.(newPostId);
        void (async () => {
          try {
            const { bumpChallengeProgress } = await import("@/services/shop");
            if (parentId) await bumpChallengeProgress(user.uid, "reply");
            else {
              await bumpChallengeProgress(user.uid, "post");
              if (snapshot.mediaCount) await bumpChallengeProgress(user.uid, "media");
            }
          } catch { /* challenges never block a post */ }
        })();
      } catch (error) {
        console.error(error);
        onPostFailed?.(postId);
        setText((current) => current || snapshot.text);
        toast.error(
          error instanceof Error
            ? `${error.message} Your text is back in the composer.`
            : "Could not publish this post. Your text is back in the composer."
        );
      }
    })();
  };

  return (
    <div className={cn("flux-composer flex gap-3 rounded-2xl border border-transparent p-2 -m-2", text.trim() && "has-text")}>
      <UserAvatar user={profile} animate clickable={false} />
      <div className="min-w-0 flex-1">
        <div className="relative">
          <Textarea
            value={text}
            onChange={(event) => setText(event.target.value.slice(0, MAX_POST_LENGTH + 40))}
            placeholder={placeholder}
            autoFocus={autofocus}
            className="min-h-[84px] resize-none border-0 bg-transparent px-0 py-1 text-[17px] leading-7 shadow-none placeholder:text-muted-foreground focus-visible:ring-0"
          />
          <HashtagSuggest
            text={text}
            onPick={(tag) => {
              const replaced = text.replace(/#([a-zA-Z0-9_]*)$/, `#${tag} `);
              setText(replaced === text ? `${text}#${tag} ` : replaced);
            }}
          />
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          {useDrafts && text.trim() ? <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-[9px] font-black text-muted-foreground"><Sparkles className="h-3 w-3" />Draft saved</span> : null}
          {moderation.severity === "warning" ? <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-1 text-[9px] font-black text-amber-700 dark:text-amber-300"><ShieldCheck className="h-3 w-3" />Review wording</span> : null}
          {!moderation.allowed ? <span className="inline-flex items-center gap-1 rounded-full bg-red-500/10 px-2.5 py-1 text-[9px] font-black text-red-700 dark:text-red-300"><ShieldCheck className="h-3 w-3" />Blocked by AutoMod</span> : null}
        </div>

        {previews.length || gifMedia.length || gameMedia.length ? (
          <div className={cn("mb-3 grid gap-1.5 overflow-hidden rounded-2xl", mediaCount === 1 ? "grid-cols-1" : "grid-cols-2")}>
            {previews.map((src, index) => <MediaPreview key={src} src={src} onRemove={() => replaceFiles(files.filter((_, itemIndex) => itemIndex !== index))} />)}
            {gifMedia.map((media, index) => <MediaPreview key={`${media.url}-${index}`} src={media.url} label="GIF" onRemove={() => setGifMedia((items) => items.filter((_, itemIndex) => itemIndex !== index))} />)}
            {gameMedia.map((media, index) => <MediaPreview key={`${media.url}-${index}`} src={media.url} label="Flux Rec" onRemove={() => setGameMedia((items) => items.filter((_, itemIndex) => itemIndex !== index))} />)}
          </div>
        ) : null}

        {showPoll ? <div className="mb-3 space-y-2 rounded-2xl border border-border bg-muted/30 p-3">{pollOptions.map((option, index) => <input key={index} value={option} onChange={(event) => setPollOptions((items) => items.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} placeholder={`Option ${index + 1}`} className="h-10 w-full rounded-xl border border-input bg-card px-3 text-sm outline-none focus:border-primary" />)}{pollOptions.length < 4 ? <button type="button" onClick={() => setPollOptions((items) => [...items, ""])} className="text-xs font-black text-primary">Add option</button> : null}</div> : null}

        {showEmoji ? <div className="mb-3 flex flex-wrap gap-1 rounded-2xl border border-border bg-card p-2">{QUICK_EMOJIS.map((emoji) => <button key={emoji} type="button" onClick={() => setText((value) => value + emoji)} className="grid h-9 w-9 place-items-center rounded-xl text-lg hover:bg-muted active:scale-90">{emoji}</button>)}</div> : null}
        <GifPicker open={showGif} onClose={() => setShowGif(false)} onSelect={onGif} />

        {showGamePhotos ? (
          <div className="flux-game-picker mb-3 rounded-2xl border border-border bg-card p-3">
            <p className="mb-2 flex items-center gap-2 text-xs font-black">
              <Gamepad2 className="h-4 w-4 text-primary" /> Your Flux Rec photos
            </p>
            {gamePhotos === null ? (
              <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading your in-game photos…
              </p>
            ) : gamePhotosError ? (
              <p className="py-4 text-sm text-muted-foreground">{gamePhotosError}</p>
            ) : gamePhotos.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">No in-game photos yet — snap one in Flux Rec and it will show up here.</p>
            ) : (
              <div className="flux-game-picker-grid">
                {gamePhotos.map((photo) => {
                  const selected = gameMedia.some((m) => m.url === photo.url);
                  return (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => onGamePhoto(photo)}
                      aria-pressed={selected}
                      aria-label={selected ? "Remove photo from post" : "Attach photo to post"}
                      className={cn("flux-game-picker-item", selected && "is-selected")}
                    >
                      <SafeImg src={photo.url} alt={photo.caption || "Flux Rec photo"} />
                      {selected ? <span className="flux-game-picker-check">✓</span> : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}

        <div className="flex items-center justify-between border-t border-border/70 pt-3">
          <div className="flex items-center gap-0.5">
            <input ref={fileRef} type="file" accept="image/*,video/*,.gif" multiple className="hidden" onChange={(event) => { onFiles(event.target.files); event.currentTarget.value = ""; }} />
            <ToolButton title="Photo or video" onClick={() => fileRef.current?.click()}><ImageIcon className="h-5 w-5" /></ToolButton>
            <ToolButton title="GIF" active={showGif} onClick={() => { setShowGif((value) => !value); setShowEmoji(false); setShowGamePhotos(false); }}><Film className="h-5 w-5" /></ToolButton>
            <ToolButton title="Flux Rec photos" active={showGamePhotos} onClick={() => void openGamePhotos()}><Gamepad2 className="h-5 w-5" /></ToolButton>
            <ToolButton title="Poll" active={showPoll} onClick={() => setShowPoll((value) => !value)}><BarChart3 className="h-5 w-5" /></ToolButton>
            <ToolButton title="Emoji" active={showEmoji} onClick={() => { setShowEmoji((value) => !value); setShowGif(false); }}><Smile className="h-5 w-5" /></ToolButton>
          </div>
          <div className="flex items-center gap-3">
            {text.length ? <span className={cn("text-[10px] font-black", remaining < 0 ? "text-red-500" : remaining < 40 ? "text-amber-500" : "text-muted-foreground")}>{remaining}</span> : null}
            <Button onClick={() => void submit()} disabled={!canPost} className="flux-post-btn h-10 min-w-[88px] rounded-full font-black">{posting ? <Loader2 className="h-4 w-4 animate-spin" /> : parentId ? "Reply" : "Post"}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function MediaPreview({ src, label, onRemove }: { src: string; label?: string; onRemove: () => void }) {
  return <div className="relative min-h-36 overflow-hidden bg-muted"><SafeImg src={src} alt="" className="h-44 w-full object-cover sm:h-56" />{label ? <span className="absolute left-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white">{label}</span> : null}<button type="button" onClick={onRemove} className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-black/65 text-white" aria-label="Remove media"><X className="h-4 w-4" /></button></div>;
}

function ToolButton({ children, onClick, title, active }: { children: ReactNode; onClick: () => void; title: string; active?: boolean }) {
  return <button type="button" title={title} aria-label={title} onClick={onClick} className={cn("grid h-9 w-9 place-items-center rounded-full text-primary transition hover:bg-primary/10 active:scale-95", active && "bg-primary/12")}>{children}</button>;
}
