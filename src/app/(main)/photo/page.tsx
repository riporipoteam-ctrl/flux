"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LoadingScreen } from "@/components/shared/loading-screen";
import { getFluxRecApiBase, FLUX_TOKEN_STORAGE_KEY } from "@/services/fluxrec-pairing";
import { fetchCmoRead, markBackendHealthy } from "@/services/flux-fallback";
import { profilePath } from "@/lib/routes";

interface SharedPhoto {
  id: number;
  imageUrl: string | null;
  takenAt?: string | null;
  visibility: "public" | "private";
  owner: { username: string; displayName: string; profileImage?: string } | null;
}

/** Landing page for in-game camera share links: /photo/?id=<imageId> */
export default function PhotoPage() {
  const [photo, setPhoto] = useState<SharedPhoto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("id")?.trim();
    if (!id) {
      setError("No photo specified.");
      return;
    }
    const token = window.localStorage.getItem(FLUX_TOKEN_STORAGE_KEY);
    // CMO backup first (same shape, token passed through for private
    // photos), Cloudflare second.
    void (async () => {
      const cmo = await fetchCmoRead<{ photo?: SharedPhoto }>(
        `/fluxsocial/photo/${encodeURIComponent(id)}`,
        {
          token: token ?? undefined,
          validate: (d) => Boolean(d.photo),
        }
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
    })().catch(() =>
      setError("This photo is private or no longer exists.")
    );
  }, []);

  if (error) {
    return (
      <div style={{ padding: 32, textAlign: "center" }}>
        <h1>Photo unavailable</h1>
        <p>{error}</p>
      </div>
    );
  }
  if (!photo) return <LoadingScreen label="Opening photo…" />;

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: 16 }}>
      {photo.owner ? (
        <p>
          <Link href={profilePath(photo.owner.username)}>
            @{photo.owner.username}
          </Link>
          {photo.takenAt ? ` · ${new Date(photo.takenAt).toLocaleString()}` : ""}
        </p>
      ) : null}
      {photo.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo.imageUrl}
          alt="In-game photo"
          style={{ width: "100%", borderRadius: 16 }}
        />
      ) : null}
    </div>
  );
}
