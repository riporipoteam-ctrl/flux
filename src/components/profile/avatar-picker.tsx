"use client";

import { Camera } from "lucide-react";
import { cn } from "@/lib/utils";
import { assetUrl } from "@/lib/asset-url";

/**
 * Profile photo upload. There is no preset/character picker: the
 * picture is the user's own upload (or their in-game picture), and
 * Edit profile syncs it to the game account on save.
 */
export function AvatarPicker({
  value,
  onUpload,
  className,
}: {
  value: string | null;
  /** Legacy preset callback — presets are gone, kept for callers. */
  onChange?: (url: string) => void;
  onUpload?: (file: File) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-4", className)}>
      <span className="relative h-20 w-20 shrink-0 overflow-hidden bg-muted ring-2 ring-border" style={{ borderRadius: "50%" }}>
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={value.startsWith("blob:") ? value : assetUrl(value)}
            alt="Your profile photo"
            className="h-full w-full object-cover"
          />
        ) : null}
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold">Your photo</p>
        <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
          Upload a picture — it shows on your profile here and in Flux Rec.
        </p>
        {onUpload ? (
          <label className="pressable mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-bold text-white transition hover:opacity-90">
            <Camera className="h-3.5 w-3.5" />
            Upload photo
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUpload(f);
                e.currentTarget.value = "";
              }}
            />
          </label>
        ) : null}
      </div>
    </div>
  );
}
