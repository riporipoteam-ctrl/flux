"use client";

/**
 * Rooms index — measured rec.net /rooms: "Rooms Hot List" Jost 40,
 * 3-column grid of photo-style room cards, skeleton loading.
 * Their page has no search/sort/tag bar, so neither does ours
 * (search lives in the nav search modal). Data: unified game-backend +
 * publishedRooms merge. No invented numbers or seed art.
 */
import { useEffect, useMemo, useState } from "react";
import {
  fetchUnifiedRooms,
  RoomCard,
  RoomSkeletons,
  type RoomEntry,
} from "@/components/recnet/rooms";

export default function RoomsPage() {
  const [rooms, setRooms] = useState<RoomEntry[] | null>(null);
  const [gameLoaded, setGameLoaded] = useState(true);
  const [error, setError] = useState(false);

  const load = () => {
    setError(false);
    setRooms(null);
    fetchUnifiedRooms()
      .then(({ rooms: list, gameLoaded: loaded }) => {
        setRooms(list);
        setGameLoaded(loaded);
      })
      .catch(() => setError(true));
  };

  useEffect(load, []);

  const visible = useMemo(
    () =>
      [...(rooms ?? [])].sort(
        (a, b) =>
          (b.cheers ?? -1) - (a.cheers ?? -1) ||
          (b.visits ?? -1) - (a.visits ?? -1),
      ),
    [rooms],
  );

  return (
    <div className="rn-page">
      <h1 className="rn-page-title">Rooms Hot List</h1>

      {!gameLoaded && rooms !== null ? (
        <p className="rn-note" role="status">
          The game rooms service didn&apos;t answer — showing published rooms
          only. Counts may be incomplete.
        </p>
      ) : null}

      {error ? (
        <div className="rn-empty" role="alert">
          <h3>Couldn&apos;t load rooms</h3>
          <p>Check your connection and try again.</p>
          <button type="button" className="rn-btn-secondary" onClick={load}>
            Retry
          </button>
        </div>
      ) : rooms === null ? (
        <RoomSkeletons />
      ) : visible.length === 0 ? (
        <div className="rn-empty">
          <h3>No rooms yet</h3>
          <p>Rooms created in Flux Rec will show up here.</p>
        </div>
      ) : (
        <div className="rn-rooms-grid">
          {visible.map((room) => (
            <RoomCard key={room.key} room={room} />
          ))}
        </div>
      )}
    </div>
  );
}
