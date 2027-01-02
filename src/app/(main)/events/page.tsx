"use client";

/**
 * Events — rec.net /events structure: "Upcoming Events" heading,
 * Soon | Popular segmented pills, event cards (cover, title, host,
 * date, attending count), RSVP wired to events.ts join/leave, create
 * event dialog, skeleton loading, error state with retry.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, MapPin, Plus, Users } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/auth-context";
import {
  createEvent,
  getEvents,
  isAttending,
  joinEvent,
  leaveEvent,
  type FluxEvent,
} from "@/services/events";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { SafeImg } from "@/components/shared/safe-img";
import { eventPath } from "@/lib/routes";

type Tab = "soon" | "popular";

export default function EventsPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [events, setEvents] = useState<FluxEvent[] | null>(null);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState<Tab>("soon");
  const [attending, setAttending] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => {
    setError(false);
    setEvents(null);
    getEvents(40)
      .then(async (list) => {
        setEvents(list);
        if (user?.uid) {
          const flags = await Promise.all(
            list.map(async (e) => [e.id, await isAttending(e.id, user.uid).catch(() => false)] as const)
          );
          setAttending(Object.fromEntries(flags));
        }
      })
      .catch(() => setError(true));
  }, [user?.uid]);

  useEffect(load, [load]);

  const visible = useMemo(() => {
    const list = [...(events ?? [])];
    if (tab === "popular")
      return list.sort((a, b) => b.attendeeCount - a.attendeeCount);
    return list.sort((a, b) => a.startAt.localeCompare(b.startAt));
  }, [events, tab]);

  const onRsvp = async (event: FluxEvent) => {
    if (!user) {
      toast.message("Sign in to RSVP");
      router.push("/login?next=/events");
      return;
    }
    if (busy) return;
    setBusy(event.id);
    const going = Boolean(attending[event.id]);
    try {
      if (going) await leaveEvent(event.id, user.uid);
      else await joinEvent(event.id, user.uid);
      setAttending((prev) => ({ ...prev, [event.id]: !going }));
      setEvents((prev) =>
        (prev ?? []).map((e) =>
          e.id === event.id
            ? { ...e, attendeeCount: Math.max(0, e.attendeeCount + (going ? -1 : 1)) }
            : e
        )
      );
      toast.success(going ? "RSVP removed" : "You're going!");
    } catch {
      toast.error("Couldn't update your RSVP.");
    } finally {
      setBusy(null);
    }
  };

  const onCreate = async () => {
    if (!user) {
      router.push("/login?next=/events");
      return;
    }
    if (!title.trim() || !startAt) return;
    setCreating(true);
    try {
      await createEvent({
        hostId: user.uid,
        title,
        description,
        location,
        startAt,
        endAt: endAt || startAt,
      });
      toast.success("Event created");
      setOpen(false);
      setTitle("");
      setDescription("");
      setLocation("");
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="rn-page">
      <div className="rn-page-head">
        <div>
          <h1 className="rn-page-title">Events</h1>
                  </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <button type="button" className="rn-btn-primary">
              <Plus size={19} /> Create event
            </button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New event</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Title</Label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Description</Label>
                <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Room / location</Label>
                <Input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="^RoomName or meeting spot"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label>Starts</Label>
                  <Input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Ends</Label>
                  <Input type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} />
                </div>
              </div>
              <Button className="w-full" loading={creating} onClick={onCreate}>
                Create event
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <div className="rn-profile-tabs rn-events-toggle" role="tablist" aria-label="Events order">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "soon"}
          className={tab === "soon" ? "is-active" : ""}
          onClick={() => setTab("soon")}
        >
          Soon
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "popular"}
          className={tab === "popular" ? "is-active" : ""}
          onClick={() => setTab("popular")}
        >
          Popular
        </button>
      </div>

      {error ? (
        <div className="rn-empty" role="alert">
          <h3>Something went wrong loading events</h3>
          <p>Check your connection and try again.</p>
          <button type="button" className="rn-btn-secondary" onClick={load}>
            Retry
          </button>
        </div>
      ) : events === null ? (
        <div aria-label="Loading events">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="rn-skel-card" aria-hidden="true">
              <div className="rn-skel-line" style={{ width: "45%" }} />
              <div className="rn-skel-line" style={{ width: "70%" }} />
            </div>
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="rn-empty">
          <h3>No events yet</h3>
          <p>Host a meetup in Flux Rec and it will show up here.</p>
        </div>
      ) : (
        <div className="rn-events-grid">
          {visible.map((event) => {
            const when = new Date(event.startAt);
            const going = Boolean(attending[event.id]);
            return (
              <article key={event.id} className="rn-event-card">
                <Link href={eventPath(event.id)}>
                  {event.coverUrl ? (
                    <SafeImg src={event.coverUrl} fallbackSrc="/game-thumbs/FluxRecPoster.png" alt="" />
                  ) : (
                    <span className="rn-event-art" aria-hidden="true">
                      <CalendarDays size={44} />
                    </span>
                  )}
                </Link>
                <span className="rn-event-foot">
                  <Link href={eventPath(event.id)}>
                    <b>{event.title}</b>
                  </Link>
                  {event.description ? (
                    <small className="rn-event-desc">{event.description}</small>
                  ) : null}
                  <small>
                    <CalendarDays size={14} />{" "}
                    {Number.isNaN(when.getTime()) ? event.startAt : when.toLocaleString()}
                  </small>
                  {event.location ? (
                    <small>
                      <MapPin size={14} /> {event.location}
                    </small>
                  ) : null}
                  <span className="rn-event-row">
                    <small>
                      <Users size={14} /> {event.attendeeCount} attending
                      {event.host?.username ? ` · @${event.host.username}` : ""}
                    </small>
                    <button
                      type="button"
                      className={going ? "rn-btn-secondary rn-btn-small" : "rn-btn-primary rn-btn-small"}
                      disabled={busy === event.id}
                      onClick={() => void onRsvp(event)}
                    >
                      {going ? "Going ✓" : "RSVP"}
                    </button>
                  </span>
                </span>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
