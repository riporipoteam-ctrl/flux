"use client";

/**
 * Clubs — every in-game Flux Rec club, synced. Create one here and it is in
 * the game; join one in game and it is here. No Firestore communities.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { ClubCard, ClubFormDialog } from "@/components/clubs/club-ui";
import { clubPath } from "@/lib/routes";
import {
  CLUB_CATEGORIES,
  createClub,
  hasClubSession,
  listClubs,
  myClubs,
  updateClub,
  type GameClub,
} from "@/services/game-clubs";

export default function ClubsPage() {
  const router = useRouter();
  const [clubs, setClubs] = useState<GameClub[]>([]);
  const [mine, setMine] = useState<GameClub[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [count, setCount] = useState(60);
  const requestSeq = useRef(0);

  const load = useCallback(async (q: string, cat: string, take = 60) => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setError(null);
    try {
      const [browse, my] = await Promise.all([
        listClubs({ query: q.trim() || undefined, category: cat || undefined, count: take }),
        hasClubSession() ? myClubs().catch(() => null) : Promise.resolve(null),
      ]);
      if (seq !== requestSeq.current) return;
      setClubs(browse.clubs);
      setTotal(browse.totalClubs);
      setMine(my?.clubs ?? []);
      setSignedIn(hasClubSession());
    } catch (e) {
      if (seq !== requestSeq.current) return;
      setError(
        e instanceof Error
          ? e.message
          : "Couldn't load clubs. Try again in a bit."
      );
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(query, category, count), query ? 350 : 0);
    return () => clearTimeout(timer);
  }, [load, query, category, count]);

  const myIds = new Set(mine.map((c) => c.ClubId));
  const discover = clubs.filter((c) => !myIds.has(c.ClubId));
  const searching = query.trim() !== "" || category !== "";

  return (
    <div className="min-h-screen min-w-0">
      <header className="x-header justify-between gap-3">
        <div className="x-header-titles min-w-0">
          <h1>Clubs</h1>
          <p>Your in-game clubs, synced with Flux Rec.</p>
        </div>
        <Button
          size="sm"
          variant="sky"
          className="shrink-0"
          onClick={() => {
            if (!hasClubSession()) {
              toast.error(
                "Sign in with your Flux Rec account first — your club is created in game too."
              );
              router.push("/login");
              return;
            }
            setCreateOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Create club
        </Button>
      </header>

      <div className="space-y-3 px-4 py-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => { setQuery(e.target.value); setCount(60); }}
            placeholder="Search clubs"
            aria-label="Search clubs"
            className="pl-9"
          />
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Club category">
          {["", ...CLUB_CATEGORIES].map((cat) => (
            <button
              key={cat || "all"}
              type="button"
              role="tab"
              aria-selected={category === cat}
              onClick={() => { setCategory(cat); setCount(60); }}
              style={category === cat ? { color: "#fff" } : undefined}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-bold ${
                category === cat
                  ? "border-[#1d9bf0] bg-[#1d9bf0] text-white"
                  : "border-border text-muted-foreground"
              }`}
            >
              <span style={category === cat ? { color: "#fff" } : undefined}>{cat || "All"}</span>
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-[#1d9bf0]" />
        </div>
      ) : error ? (
        <EmptyState
          icon={Users}
          title="Clubs couldn't load"
          description={error}
          action={
            <Button variant="sky" onClick={() => void load(query, category)}>
              Try again
            </Button>
          }
        />
      ) : (
        <div className="space-y-6 px-4 pb-10">
          {!searching && mine.length > 0 ? (
            <section aria-label="My clubs" className="min-w-0">
              <h2 className="mb-3 text-base font-black">My clubs</h2>
              <ul className="grid min-w-0 gap-3 sm:grid-cols-2">
                {mine.map((club) => (
                  <ClubCard key={club.ClubId} club={club} />
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-label="All clubs" className="min-w-0">
            <h2 className="mb-3 text-base font-black">
              {searching
                ? `${total} ${total === 1 ? "club" : "clubs"} found`
                : "Discover clubs"}
            </h2>
            {(searching ? clubs : discover).length === 0 ? (
              <EmptyState
                icon={Users}
                title={searching ? "No clubs match" : "No clubs yet"}
                description={
                  searching
                    ? "Try a different search or category."
                    : signedIn
                      ? "Create the first club — it will appear in Flux Rec straight away."
                      : "Sign in with your Flux Rec account to create a club."
                }
              />
            ) : (
              <ul className="grid min-w-0 gap-3 sm:grid-cols-2">
                {(searching ? clubs : discover).map((club) => (
                  <ClubCard key={club.ClubId} club={club} />
                ))}
              </ul>
            )}
            {total > clubs.length && count < 100 ? (
              <div className="mt-4 flex justify-center">
                <Button
                  variant="outline"
                  disabled={loading}
                  onClick={() => setCount(100)}
                >
                  Load more clubs
                </Button>
              </div>
            ) : null}
          </section>
        </div>
      )}

      <ClubFormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Create club"
        submitLabel="Create club in Flux Rec"
        onSubmit={async (input) => {
          const club = await createClub(input);
          if (input.customTags && input.customTags.length > 0) {
            await updateClub(club.ClubId, { customTags: input.customTags }).catch(
              () => undefined
            );
          }
          toast.success(`“${club.Name}” created — it's in Flux Rec now.`);
          router.push(clubPath(club.ClubId));
        }}
      />
    </div>
  );
}
