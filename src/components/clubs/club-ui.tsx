"use client";

/**
 * Shared Clubs UI: card, image picker (in-game photo or gallery upload),
 * and the create/edit form. All data is the real in-game club — see
 * services/game-clubs.ts.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  Camera,
  Globe,
  ImageIcon,
  Loader2,
  Lock,
  Upload,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { clubPath } from "@/lib/routes";
import { readStoredFluxToken } from "@/services/fluxrec-pairing";
import {
  CLUB_CATEGORIES,
  ClubRole,
  clubRoleLabel,
  imageNameFromUrl,
  uploadClubImage,
  type ClubInput,
  type GameClub,
} from "@/services/game-clubs";

export function ClubAvatar({
  club,
  size = "md",
}: {
  club: Pick<GameClub, "Name" | "imageUrl">;
  size?: "sm" | "md" | "lg";
}) {
  const dims =
    size === "lg" ? "h-20 w-20 text-3xl" : size === "sm" ? "h-10 w-10 text-sm" : "h-14 w-14 text-xl";
  return (
    <div
      className={`flex ${dims} shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#1d9bf0]/15 font-black text-[#1d9bf0]`}
      aria-hidden
    >
      {club.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={club.imageUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        club.Name.slice(0, 1).toUpperCase() || "C"
      )}
    </div>
  );
}

export function ClubCard({ club }: { club: GameClub }) {
  const role = clubRoleLabel(club.myMembershipType);
  return (
    <li className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
      <Link
        href={clubPath(club.ClubId)}
        className="flex min-w-0 items-start gap-3 p-4 transition hover:bg-muted/40"
      >
        <ClubAvatar club={club} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <p className="truncate font-bold">{club.Name}</p>
            {club.Visibility === 0 ? (
              <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            ) : (
              <Globe className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            )}
            {role && club.myMembershipType >= ClubRole.Member ? (
              <span className="shrink-0 rounded-full bg-[#1d9bf0]/15 px-2 py-0.5 text-[11px] font-bold text-[#1d9bf0]">
                {role}
              </span>
            ) : null}
          </div>
          <p className="line-clamp-2 break-words text-sm text-muted-foreground">
            {club.Description || "No description yet."}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5" />
              {club.MemberCount} {club.MemberCount === 1 ? "member" : "members"}
            </span>
            {club.Category ? <span>· {club.Category}</span> : null}
            {club.owner ? (
              <span className="inline-flex min-w-0 items-center gap-1">
                <span className="truncate">· by @{club.owner.username}</span>
                {club.owner.isVerified ? (
                  <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-[#1d9bf0]" aria-label="Verified" />
                ) : null}
              </span>
            ) : null}
          </p>
        </div>
      </Link>
    </li>
  );
}

export interface PickedClubImage {
  imageName: string;
  imageUrl: string | null;
}

/**
 * Club picture picker: one of your in-game photos, or an upload from this
 * device's gallery. Both end as a game image key the club renders in-game.
 */
export function ClubImagePicker({
  value,
  onChange,
}: {
  value: PickedClubImage | null;
  onChange: (image: PickedClubImage | null) => void;
}) {
  const [photos, setPhotos] = useState<
    Array<{ id: string; url: string; imageName: string }> | null
  >(null);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPhotos = async () => {
    if (photos !== null || loadingPhotos) return;
    setLoadingPhotos(true);
    setError(null);
    try {
      const token = readStoredFluxToken();
      if (!token) {
        setPhotos([]);
        setError("Sign in with your Flux Rec account to use your in-game photos.");
        return;
      }
      const { fetchLinkedPhotos } = await import("@/data/flux-rec-rooms");
      const linked = await fetchLinkedPhotos(token);
      setPhotos(
        linked
          .map((p) => ({ id: p.id, url: p.url, imageName: imageNameFromUrl(p.url) ?? "" }))
          .filter((p) => p.imageName)
      );
    } catch {
      setPhotos([]);
      setError("Couldn't load your in-game photos — try again.");
    } finally {
      setLoadingPhotos(false);
    }
  };

  useEffect(() => {
    void loadPhotos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      // uploadClubImage runs the nsfwjs gallery guard before any upload.
      const uploaded = await uploadClubImage(file);
      onChange(uploaded);
      toast.success("Club image uploaded");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Image upload failed.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#1d9bf0]/15 text-[#1d9bf0]">
          {value?.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value.imageUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <ImageIcon className="h-6 w-6" />
          )}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold">Club picture</p>
          <p className="text-xs text-muted-foreground">
            Pick an in-game photo or upload from your gallery. It shows in
            Flux Rec too.
          </p>
          {value ? (
            <button
              type="button"
              className="mt-1 text-xs font-bold text-[#1d9bf0]"
              onClick={() => onChange(null)}
            >
              Remove picture
            </button>
          ) : null}
        </div>
      </div>

      <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-border px-3 py-2 text-sm font-semibold hover:bg-muted/40">
        {uploading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Upload className="h-4 w-4" />
        )}
        {uploading ? "Uploading…" : "Upload from gallery"}
        <input
          type="file"
          accept="image/*"
          className="hidden"
          disabled={uploading}
          onChange={(e) => void onUpload(e.target.files?.[0])}
        />
      </label>

      <div>
        <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
          <Camera className="h-3.5 w-3.5" /> Your in-game photos
        </p>
        {loadingPhotos ? (
          <Loader2 className="h-5 w-5 animate-spin text-[#1d9bf0]" />
        ) : photos && photos.length > 0 ? (
          <div className="grid max-h-44 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-5">
            {photos.map((photo) => (
              <button
                key={photo.id}
                type="button"
                aria-label="Use this in-game photo as the club picture"
                aria-pressed={value?.imageName === photo.imageName}
                className={`aspect-square overflow-hidden rounded-xl border-2 ${
                  value?.imageName === photo.imageName
                    ? "border-[#1d9bf0]"
                    : "border-transparent"
                }`}
                onClick={() =>
                  onChange({ imageName: photo.imageName, imageUrl: photo.url })
                }
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.url} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            No in-game photos yet — take one in Flux Rec, or upload above.
          </p>
        )}
      </div>
      {error ? <p className="text-xs font-semibold text-destructive">{error}</p> : null}
    </div>
  );
}

const JOINABILITY_OPTIONS: Array<{ value: ClubInput["joinability"]; label: string; hint: string }> = [
  { value: "Open", label: "Open", hint: "Anyone can join instantly" },
  { value: "AskToJoin", label: "Ask to join", hint: "Moderators approve requests" },
  { value: "InviteOnly", label: "Invite only", hint: "Only invited players can join" },
];

/** Create/edit club form — same fields the game club editor has. */
export function ClubFormDialog({
  open,
  onOpenChange,
  title,
  initial,
  submitLabel,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initial?: Partial<ClubInput> & { image?: PickedClubImage | null };
  submitLabel: string;
  onSubmit: (input: ClubInput) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string>("Social");
  const [isPrivate, setIsPrivate] = useState(false);
  const [joinability, setJoinability] = useState<ClubInput["joinability"]>("Open");
  const [allowJuniors, setAllowJuniors] = useState(true);
  const [minLevel, setMinLevel] = useState("0");
  const [tags, setTags] = useState("");
  const [image, setImage] = useState<PickedClubImage | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(initial?.name ?? "");
    setDescription(initial?.description ?? "");
    setCategory(initial?.category ?? "Social");
    setIsPrivate(initial?.visibility === "Private");
    setJoinability(initial?.joinability ?? "Open");
    setAllowJuniors(initial?.allowJuniors ?? true);
    setMinLevel(String(initial?.minLevel ?? 0));
    setTags((initial?.customTags ?? []).join(", "));
    setImage(initial?.image ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim(),
        category,
        visibility: isPrivate ? "Private" : "Public",
        joinability,
        allowJuniors,
        mainImageName: image?.imageName ?? "",
        minLevel: Math.max(0, Math.min(999, Number.parseInt(minLevel, 10) || 0)),
        customTags: tags
          .split(",")
          .map((tag) => tag.trim().slice(0, 32))
          .filter(Boolean)
          .slice(0, 10),
      });
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the club.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="min-w-0 space-y-4">
          <ClubImagePicker value={image} onChange={setImage} />
          <div className="space-y-2">
            <Label htmlFor="club-name">Club name</Label>
            <Input
              id="club-name"
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Snow Racers"
            />
            <p className="text-xs text-muted-foreground">
              Letters, numbers and basic punctuation — same rule as in game.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="club-description">Description</Label>
            <Textarea
              id="club-description"
              value={description}
              maxLength={512}
              rows={3}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this club about?"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="club-category">Category</Label>
            <select
              id="club-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              {CLUB_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label>Who can join</Label>
            <div className="grid gap-2">
              {JOINABILITY_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={joinability === option.value}
                  onClick={() => setJoinability(option.value)}
                  className={`rounded-xl border px-3 py-2 text-left ${
                    joinability === option.value
                      ? "border-[#1d9bf0] bg-[#1d9bf0]/10"
                      : "border-border"
                  }`}
                >
                  <span className="block text-sm font-bold">{option.label}</span>
                  <span className="block text-xs text-muted-foreground">{option.hint}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold">Private club</p>
              <p className="text-xs text-muted-foreground">
                Hidden from browse — members only.
              </p>
            </div>
            <Switch checked={isPrivate} onCheckedChange={setIsPrivate} />
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold">Allow juniors</p>
              <p className="text-xs text-muted-foreground">
                Junior accounts can join this club.
              </p>
            </div>
            <Switch checked={allowJuniors} onCheckedChange={setAllowJuniors} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="club-min-level">Minimum level</Label>
              <Input
                id="club-min-level"
                type="number"
                min={0}
                max={999}
                inputMode="numeric"
                value={minLevel}
                onChange={(e) => setMinLevel(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">0 means any level can join.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="club-tags">Tags</Label>
              <Input
                id="club-tags"
                value={tags}
                maxLength={200}
                onChange={(e) => setTags(e.target.value)}
                placeholder="racing, snow, chill"
              />
              <p className="text-xs text-muted-foreground">Up to 10 tags, separated by commas.</p>
            </div>
          </div>
          <Button
            className="w-full"
            variant="sky"
            disabled={!name.trim() || saving}
            loading={saving}
            onClick={() => void submit()}
          >
            {submitLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
