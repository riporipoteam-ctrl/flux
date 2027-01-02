"use client";

/**
 * Unified Flux Rec room model for the rec.net-style UI (slice 2).
 *
 * Two real sources, reconciled by normalised name:
 *  - fetchFluxRecRooms(): game backend rooms (real visits/cheers/
 *    favourites/capacity/tags/creator). Primary.
 *  - listPublishedRooms(): Firestore publishedRooms (community-published
 *    metadata + web cheers). Merged in; its doc id enables cheerRoom.
 * The client-side OFFICIAL_ROOM_SEED fallback in game-rooms.ts carries
 * invented visits/cheers — those entries are detected (official-<n>-…)
 * and their stats are shown as null, never as real numbers.
 */
import Link from "next/link";
import { Heart, Users } from "lucide-react";
import { fetchFluxRecRooms, formatCompact } from "@/data/flux-rec-rooms";
import {
  listPublishedRooms,
  roomThumbUrl,
  type PublishedRoom,
} from "@/services/game-rooms";
import { SafeImg } from "@/components/shared/safe-img";
import { PHOTO_GRID_SIZES, PHOTO_GRID_SRCSET, photoSrcSet, photoVariant } from "@/lib/photo-url";
import { roomPath } from "@/lib/routes";

export interface RoomEntry {
  key: string;
  /** Game room id (photo feed / deep links); null for web-only rooms. */
  roomId: number | null;
  name: string;
  description: string;
  imageUrl: string | null;
  creatorName: string | null;
  visits: number | null;
  cheers: number | null;
  favorites: number | null;
  maxPlayers: number | null;
  tags: string[];
  isRRO: boolean;
  isPrivate: boolean;
  /** Firestore publishedRooms doc id when one exists (cheer target). */
  publishedId: string | null;
  /** Published date label when the backend provides one. */
  publishedLabel: string | null;
}

export function normaliseRoomName(name: string): string {
  return name.replace(/^\^/, "").replace(/[\s_-]+/g, "").toLowerCase();
}

function isSeedFallback(room: PublishedRoom): boolean {
  return /^official-\d+-/.test(room.id);
}

function publishedLabel(room: PublishedRoom): string | null {
  const raw = room.createdAt as { toDate?: () => Date } | string | null;
  const date =
    raw && typeof raw === "object" && typeof raw.toDate === "function"
      ? raw.toDate()
      : typeof raw === "string"
        ? new Date(raw)
        : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export async function fetchUnifiedRooms(): Promise<{
  rooms: RoomEntry[];
  gameLoaded: boolean;
}> {
  const [gameRooms, published] = await Promise.all([
    fetchFluxRecRooms().catch(() => null),
    listPublishedRooms(60).catch(() => [] as PublishedRoom[]),
  ]);

  const byName = new Map<string, RoomEntry>();
  for (const room of gameRooms ?? []) {
    byName.set(normaliseRoomName(room.name), {
      key: `game-${room.id}`,
      roomId: room.roomId > 0 ? room.roomId : null,
      name: room.name,
      description: room.description,
      imageUrl: room.imageUrl,
      creatorName: room.creatorName,
      visits: room.visits,
      cheers: room.cheers,
      favorites: room.favorites,
      maxPlayers: room.maxPlayers > 0 ? room.maxPlayers : null,
      tags: room.tags,
      isRRO: room.isRRO,
      isPrivate: room.isPrivate,
      publishedId: null,
      publishedLabel: null,
    });
  }

  for (const room of published) {
    const seed = isSeedFallback(room);
    const existing = byName.get(normaliseRoomName(room.name));
    if (existing) {
      if (!seed) {
        existing.publishedId = room.id;
        // Web cheers are based on the game counter at first cheer, so
        // max() keeps both sources honest without double counting.
        existing.cheers = Math.max(existing.cheers ?? 0, room.cheers);
        existing.visits = Math.max(existing.visits ?? 0, room.visits);
        existing.publishedLabel = publishedLabel(room);
      }
      if (!existing.description && room.description)
        existing.description = room.description;
      if (!existing.imageUrl) existing.imageUrl = roomThumbUrl(room);
      if (!existing.creatorName && room.authorName)
        existing.creatorName = room.authorName;
      if (existing.tags.length === 0 && room.tags.length > 0)
        existing.tags = room.tags.filter((t) => t.toLowerCase() !== "rro");
      continue;
    }
    byName.set(normaliseRoomName(room.name), {
      key: `pub-${room.id}`,
      roomId: null,
      name: room.name.replace(/\s+/g, ""),
      description: room.description,
      // Seed entries carry real local /game-thumbs/*.png artwork — keep
      // the image; only their invented stats are nulled below.
      imageUrl: roomThumbUrl(room),
      creatorName: room.authorName,
      // Seed fallback stats are invented client-side — never display.
      visits: seed ? null : room.visits,
      cheers: seed ? null : room.cheers,
      favorites: null,
      maxPlayers: null,
      tags: room.tags.filter((t) => t.toLowerCase() !== "rro"),
      isRRO: room.isOfficial,
      isPrivate: Boolean(room.isPrivate),
      publishedId: seed ? null : room.id,
      publishedLabel: seed ? null : publishedLabel(room),
    });
  }

  return { rooms: [...byName.values()], gameLoaded: gameRooms !== null };
}

export function RoomCard({ room }: { room: RoomEntry }) {
  return (
    <Link href={roomPath(room.name)} className="rn-room-card">
      <span className="rn-room-card-head">
        <span className="rn-room-card-avatar" aria-hidden="true">
          {(room.creatorName || room.name).slice(0, 1).toUpperCase()}
        </span>
        <span className="rn-room-card-who">
          <b>^{room.name}</b>
          <small>
            {room.creatorName ? `@${room.creatorName}` : "Flux Rec"}
            {room.isPrivate ? " · Private" : ""}
          </small>
        </span>
      </span>
      {room.imageUrl ? (
        <SafeImg
          src={photoVariant(room.imageUrl, 512)}
          srcSet={photoSrcSet(room.imageUrl, PHOTO_GRID_SRCSET) || undefined}
          sizes={PHOTO_GRID_SIZES}
          alt=""
          errorLabel={`^${room.name}`}
        />
      ) : (
        <span className="rn-room-art rn-room-art-plain" aria-hidden="true">
          ^{room.name}
        </span>
      )}
      <span className="rn-room-foot">
        {room.visits !== null || room.cheers !== null ? (
          <small className="rn-room-stats">
            {room.cheers !== null ? (
              <span>
                <Heart size={16} /> {formatCompact(room.cheers)}
              </span>
            ) : null}
            {room.visits !== null ? (
              <span>
                <Users size={16} /> {formatCompact(room.visits)} visits
              </span>
            ) : null}
          </small>
        ) : (
          <small className="rn-room-stats">
            <span>{room.description || "Flux Rec room"}</span>
          </small>
        )}
      </span>
    </Link>
  );
}

export function RoomSkeletons({ count = 9 }: { count?: number }) {
  return (
    <div className="rn-rooms-grid" aria-label="Loading rooms">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rn-skel-card rn-room-skel" aria-hidden="true">
          <div className="rn-skel-head">
            <span className="rn-skel-avatar" />
            <span className="rn-skel-lines">
              <span className="rn-skel-line" style={{ width: "70%" }} />
              <span className="rn-skel-line" style={{ width: "45%" }} />
            </span>
          </div>
          <div className="rn-skel-media" />
          <div className="rn-skel-line" style={{ width: "35%" }} />
        </div>
      ))}
    </div>
  );
}
