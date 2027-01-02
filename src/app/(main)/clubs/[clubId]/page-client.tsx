"use client";

/**
 * Club page — one in-game club: announcements (posts), members + roles,
 * events, gallery photos. Permissions mirror the game: co-owner+ edits and
 * posts announcements, moderator+ approves/bans, Creator deletes.
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  BadgeCheck,
  CalendarDays,
  Home,
  Loader2,
  Lock,
  Megaphone,
  Settings2,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/shared/empty-state";
import {
  ClubAvatar,
  ClubFormDialog,
  ClubImagePicker,
  type PickedClubImage,
} from "@/components/clubs/club-ui";
import { profilePath } from "@/lib/routes";
import {
  ClubRole,
  clubRoleLabel,
  deleteClub,
  deleteClubAnnouncement,
  getClub,
  getClubAnnouncements,
  getClubEvents,
  getClubMembers,
  hasClubSession,
  inviteClubMemberByUsername,
  joinClub,
  leaveClub,
  postClubAnnouncement,
  setClubGalleryImage,
  setClubMemberType,
  setHomeClub,
  updateClub,
  type ClubAnnouncement,
  type ClubDetail,
  type ClubEvent,
  type ClubMember,
} from "@/services/game-clubs";

function joinabilityLabel(value: number): string {
  return value === 1 ? "Invite only" : value === 2 ? "Ask to join" : "Open to join";
}

export default function ClubDetailPage({
  clubIdOverride,
}: {
  clubIdOverride?: string;
} = {}) {
  const params = useParams();
  const router = useRouter();
  const clubId = Number(clubIdOverride || params.clubId || 0);

  const [detail, setDetail] = useState<ClubDetail | null>(null);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [announcements, setAnnouncements] = useState<ClubAnnouncement[]>([]);
  const [events, setEvents] = useState<ClubEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [announceTitle, setAnnounceTitle] = useState("");
  const [announceBody, setAnnounceBody] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [galleryPick, setGalleryPick] = useState<PickedClubImage | null>(null);
  const [announcePick, setAnnouncePick] = useState<PickedClubImage | null>(null);

  const load = useCallback(async () => {
    if (!clubId) {
      setError("That club could not be found.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [d, m, a, e] = await Promise.all([
        getClub(clubId),
        getClubMembers(clubId).catch(() => ({ members: [], myMembershipType: 0 })),
        getClubAnnouncements(clubId).catch(() => []),
        getClubEvents(clubId).catch(() => []),
      ]);
      setDetail(d);
      setMembers(m.members);
      setAnnouncements(a);
      setEvents(e);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load this club.");
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#1d9bf0]" />
      </div>
    );
  }

  if (!detail) {
    return (
      <EmptyState
        icon={Users}
        title="Club not found"
        description={error ?? "This club may have been removed, or it is private."}
        action={
          <Button variant="sky" onClick={() => router.push("/clubs")}>
            Browse clubs
          </Button>
        }
      />
    );
  }

  const { club } = detail;
  const myType = detail.myMembershipType;
  const isMember = myType >= ClubRole.Member;
  const isModerator = myType >= ClubRole.Moderator;
  const isCoowner = myType >= ClubRole.Coowner;
  const isCreator = myType >= ClubRole.Creator;
  const banner = detail.gallery.find((g) => g.imageUrl)?.imageUrl ?? club.imageUrl;

  const act = async (key: string, fn: () => Promise<void>, success?: string) => {
    if (busy) return;
    if (!hasClubSession()) {
      toast.error("Sign in with your Flux Rec account first.");
      router.push("/login");
      return;
    }
    setBusy(key);
    try {
      await fn();
      if (success) toast.success(success);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That didn't work.");
    } finally {
      setBusy(null);
    }
  };

  const onJoin = () =>
    act("join", async () => {
      const result = await joinClub(clubId);
      toast.success(
        result.result === "requested"
          ? "Request sent — a moderator can approve it."
          : `Welcome to ${club.Name}!`
      );
    });

  const memberActions = (member: ClubMember) => {
    if (!isModerator || member.accountId === detail.me) return null;
    if (!isCreator && member.membershipType >= myType) return null;
    const buttons: Array<{ label: string; type: number; danger?: boolean }> = [];
    if (
      member.membershipType === ClubRole.PendingRequested ||
      member.membershipType === ClubRole.PendingInvited
    ) {
      buttons.push({ label: "Approve", type: ClubRole.Member });
      buttons.push({ label: "Deny", type: ClubRole.None, danger: true });
    } else if (member.membershipType === ClubRole.Banned) {
      buttons.push({ label: "Unban", type: ClubRole.None });
    } else if (member.membershipType >= ClubRole.Member) {
      if (isCoowner && member.membershipType !== ClubRole.Moderator) {
        buttons.push({ label: "Make moderator", type: ClubRole.Moderator });
      }
      if (isCoowner && member.membershipType !== ClubRole.Coowner) {
        buttons.push({ label: "Make co-owner", type: ClubRole.Coowner });
      }
      if (isCoowner && member.membershipType > ClubRole.Member) {
        buttons.push({ label: "Make member", type: ClubRole.Member });
      }
      buttons.push({ label: "Kick", type: ClubRole.None, danger: true });
      buttons.push({ label: "Ban", type: ClubRole.Banned, danger: true });
    }
    if (buttons.length === 0) return null;
    return (
      <div className="flex flex-wrap gap-1.5">
        {buttons.map((b) => (
          <Button
            key={b.label}
            size="sm"
            variant={b.danger ? "destructive" : "outline"}
            disabled={busy !== null}
            onClick={() =>
              void act(
                `member-${member.accountId}-${b.type}`,
                () => setClubMemberType(clubId, member.accountId, b.type),
                `${member.account?.username ?? "Player"}: ${b.label} done.`
              )
            }
          >
            {b.label}
          </Button>
        ))}
      </div>
    );
  };

  return (
    <div className="min-h-screen min-w-0">
      <header className="x-header gap-3">
        <button
          onClick={() => router.push("/clubs")}
          className="shrink-0 rounded-full p-2 hover:bg-muted"
          aria-label="Back to clubs"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-bold">{club.Name}</h1>
          <p className="text-xs text-muted-foreground">
            {club.MemberCount} {club.MemberCount === 1 ? "member" : "members"} ·{" "}
            {club.Visibility === 0 ? "Private" : "Public"} ·{" "}
            {joinabilityLabel(club.Joinability)}
          </p>
        </div>
        {isCoowner ? (
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Edit club"
            onClick={() => setEditOpen(true)}
          >
            <Settings2 className="h-4 w-4" />
          </Button>
        ) : null}
      </header>

      {banner ? (
        <div className="h-36 w-full overflow-hidden bg-muted sm:h-48">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={banner} alt="" className="h-full w-full object-cover" />
        </div>
      ) : null}

      <div className="min-w-0 space-y-4 px-4 py-4">
        <div className="flex min-w-0 flex-wrap items-start gap-3">
          <ClubAvatar club={club} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-2xl font-black">{club.Name}</h2>
            <p className="break-words text-sm text-muted-foreground">
              {club.Description || "No description yet."}
            </p>
            <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
              {club.Category ? <span>{club.Category}</span> : null}
              {club.owner ? (
                <span>
                  · Creator{" "}
                  <Link
                    href={profilePath(club.owner.username)}
                    className="font-bold text-[#1d9bf0]"
                  >
                    @{club.owner.username}
                  </Link>
                  {club.owner.isVerified ? (
                    <BadgeCheck className="ml-1 inline h-3.5 w-3.5 text-[#1d9bf0]" aria-label="Verified" />
                  ) : null}
                </span>
              ) : null}
              {club.MinLevel > 0 ? <span>· Level {club.MinLevel}+</span> : null}
              {detail.customTags.length > 0 ? (
                <span className="break-words">· {detail.customTags.join(" · ")}</span>
              ) : null}
            </p>
            {myType !== ClubRole.None ? (
              <span className="mt-2 inline-block rounded-full bg-[#1d9bf0]/15 px-2.5 py-1 text-xs font-bold text-[#1d9bf0]">
                {clubRoleLabel(myType) || "Member"}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {!isMember &&
          myType !== ClubRole.PendingRequested &&
          myType !== ClubRole.PendingInvited &&
          myType !== ClubRole.Banned &&
          club.Joinability !== 1 ? (
            <Button variant="sky" disabled={busy !== null} loading={busy === "join"} onClick={() => void onJoin()}>
              {club.Joinability === 2 ? "Ask to join" : "Join club"}
            </Button>
          ) : null}
          {!isMember && myType === ClubRole.None && club.Joinability === 1 ? (
            <Button variant="outline" disabled>
              <Lock className="h-4 w-4" /> Invite only
            </Button>
          ) : null}
          {myType === ClubRole.PendingRequested ? (
            <>
              <Button variant="outline" disabled>
                Request pending
              </Button>
              <Button
                variant="outline"
                disabled={busy !== null}
                onClick={() =>
                  void act("cancel-request", () => leaveClub(clubId), "Join request cancelled.")
                }
              >
                Cancel request
              </Button>
            </>
          ) : null}
          {myType === ClubRole.PendingInvited ? (
            <>
              <Button variant="outline" disabled>
                Invited — a moderator can approve you
              </Button>
              <Button
                variant="outline"
                disabled={busy !== null}
                onClick={() =>
                  void act("decline-invite", () => leaveClub(clubId), "Invite declined.")
                }
              >
                Decline invite
              </Button>
            </>
          ) : null}
          {myType === ClubRole.Banned ? (
            <Button variant="outline" disabled>
              <Lock className="h-4 w-4" /> Banned from this club
            </Button>
          ) : null}
          {isMember && !isCreator ? (
            <Button
              variant="outline"
              disabled={busy !== null}
              onClick={() =>
                void act("leave", () => leaveClub(clubId), `Left ${club.Name}.`)
              }
            >
              Leave club
            </Button>
          ) : null}
          {isMember ? (
            <Button
              variant="outline"
              disabled={busy !== null}
              onClick={() =>
                void act(
                  "home",
                  () => setHomeClub(clubId),
                  "Home club set — you'll spawn at its clubhouse."
                )
              }
            >
              <Home className="h-4 w-4" /> Make home club
            </Button>
          ) : null}
          {isCreator ? (
            <Button
              variant="destructive"
              disabled={busy !== null}
              onClick={() => {
                if (
                  !window.confirm(
                    `Delete “${club.Name}” for everyone, in game too? This can't be undone.`
                  )
                )
                  return;
                void act("delete", async () => {
                  await deleteClub(clubId);
                  router.push("/clubs");
                });
              }}
            >
              <Trash2 className="h-4 w-4" /> Delete club
            </Button>
          ) : null}
        </div>

        <Tabs defaultValue="announcements" className="min-w-0">
          <TabsList className="max-w-full overflow-x-auto">
            <TabsTrigger value="announcements">Announcements</TabsTrigger>
            <TabsTrigger value="members">Members</TabsTrigger>
            <TabsTrigger value="events">Events</TabsTrigger>
            <TabsTrigger value="photos">Photos</TabsTrigger>
          </TabsList>

          <TabsContent value="announcements" className="min-w-0 space-y-3 pt-3">
            {isCoowner ? (
              <div className="space-y-2 rounded-2xl border border-border p-3">
                <p className="flex items-center gap-1.5 text-sm font-black">
                  <Megaphone className="h-4 w-4 text-[#1d9bf0]" /> Post announcement
                </p>
                <Input
                  value={announceTitle}
                  maxLength={120}
                  onChange={(e) => setAnnounceTitle(e.target.value)}
                  placeholder="Title"
                  aria-label="Announcement title"
                />
                <Textarea
                  value={announceBody}
                  maxLength={2000}
                  rows={3}
                  onChange={(e) => setAnnounceBody(e.target.value)}
                  placeholder="Tell the club what's happening…"
                  aria-label="Announcement message"
                />
                <ClubImagePicker value={announcePick} onChange={setAnnouncePick} />
                <Button
                  variant="sky"
                  disabled={busy !== null || (!announceTitle.trim() && !announceBody.trim())}
                  loading={busy === "announce"}
                  onClick={() =>
                    void act(
                      "announce",
                      async () => {
                        await postClubAnnouncement(clubId, {
                          title: announceTitle.trim(),
                          body: announceBody.trim(),
                          imageName: announcePick?.imageName || undefined,
                        });
                        setAnnounceTitle("");
                        setAnnounceBody("");
                        setAnnouncePick(null);
                      },
                      "Announcement posted — it's on the club board in game."
                    )
                  }
                >
                  Post to club
                </Button>
              </div>
            ) : null}
            {announcements.length === 0 ? (
              <EmptyState
                icon={Megaphone}
                title="No announcements yet"
                description={
                  isCoowner
                    ? "Post the first one above — it shows in game too."
                    : "Co-owners post club news here and in game."
                }
              />
            ) : (
              announcements.map((a) => (
                <article
                  key={a.announcementId}
                  className="min-w-0 rounded-2xl border border-border p-4"
                >
                  {a.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={a.imageUrl}
                      alt=""
                      className="mb-3 max-h-64 w-full rounded-xl object-cover"
                    />
                  ) : null}
                  {a.title ? (
                    <h3 className="break-words font-black">{a.title}</h3>
                  ) : null}
                  {a.body ? (
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm">{a.body}</p>
                  ) : null}
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {a.author ? (
                      <Link href={profilePath(a.author.username)} className="font-bold text-[#1d9bf0]">
                        @{a.author.username}
                      </Link>
                    ) : null}
                    {a.createdAt ? (
                      <span>{new Date(a.createdAt).toLocaleDateString()}</span>
                    ) : null}
                    {isCoowner ? (
                      <button
                        type="button"
                        className="font-bold text-destructive"
                        disabled={busy !== null}
                        onClick={() =>
                          void act(
                            `del-ann-${a.announcementId}`,
                            () => deleteClubAnnouncement(clubId, a.announcementId),
                            "Announcement deleted."
                          )
                        }
                      >
                        Delete
                      </button>
                    ) : null}
                  </p>
                </article>
              ))
            )}
          </TabsContent>

          <TabsContent value="members" className="min-w-0 space-y-3 pt-3">
            {isCoowner ? (
              <div className="flex min-w-0 gap-2">
                <Input
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Add player by Flux Rec username"
                  aria-label="Add player by Flux Rec username"
                  className="min-w-0 flex-1"
                />
                <Button
                  variant="sky"
                  className="shrink-0"
                  disabled={busy !== null || !inviteName.trim()}
                  loading={busy === "invite"}
                  onClick={() =>
                    void act(
                      "invite",
                      async () => {
                        await inviteClubMemberByUsername(clubId, inviteName);
                        setInviteName("");
                      },
                      "Player added to the club."
                    )
                  }
                >
                  Add player
                </Button>
              </div>
            ) : null}
            {members.length === 0 ? (
              <EmptyState icon={Users} title="No members to show" />
            ) : (
              <ul className="min-w-0 divide-y divide-border rounded-2xl border border-border">
                {[...members]
                  .sort(
                    (a, b) =>
                      Number(b.membershipType === ClubRole.PendingRequested) -
                        Number(a.membershipType === ClubRole.PendingRequested) ||
                      b.membershipType - a.membershipType
                  )
                  .map((member) => (
                  <li key={member.accountId} className="min-w-0 space-y-2 p-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#1d9bf0]/15 font-black text-[#1d9bf0]">
                        {member.account?.profileImageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={member.account.profileImageUrl}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          (member.account?.username ?? "?").slice(0, 1).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        {member.account ? (
                          <Link
                            href={profilePath(member.account.username)}
                            className="block truncate font-bold hover:underline"
                          >
                            {member.account.displayName || member.account.username}
                            {member.account.isVerified ? (
                              <BadgeCheck className="ml-1 inline h-3.5 w-3.5 text-[#1d9bf0]" aria-label="Verified" />
                            ) : null}
                          </Link>
                        ) : (
                          <p className="truncate font-bold">Player {member.accountId}</p>
                        )}
                        <p className="truncate text-xs text-muted-foreground">
                          {member.account ? `@${member.account.username} · ` : ""}
                          {clubRoleLabel(member.membershipType)}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold text-muted-foreground">
                        {clubRoleLabel(member.membershipType)}
                      </span>
                    </div>
                    {memberActions(member)}
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>

          <TabsContent value="events" className="min-w-0 space-y-3 pt-3">
            {events.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="No upcoming events"
                description="Club events are created in Flux Rec and show here automatically."
              />
            ) : (
              events.map((event) => (
                <article
                  key={event.playerEventId}
                  className="min-w-0 rounded-2xl border border-border p-4"
                >
                  {event.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={event.imageUrl}
                      alt=""
                      className="mb-3 max-h-48 w-full rounded-xl object-cover"
                    />
                  ) : null}
                  <h3 className="break-words font-black">{event.name}</h3>
                  {event.description ? (
                    <p className="mt-1 break-words text-sm text-muted-foreground">
                      {event.description}
                    </p>
                  ) : null}
                  <p className="mt-2 text-xs text-muted-foreground">
                    {new Date(event.startTime).toLocaleString()} ·{" "}
                    {event.attendeeCount} going
                  </p>
                </article>
              ))
            )}
          </TabsContent>

          <TabsContent value="photos" className="min-w-0 space-y-3 pt-3">
            {detail.gallery.filter((g) => g.imageUrl).length === 0 && !club.imageUrl ? (
              <EmptyState
                icon={Users}
                title="No club photos yet"
                description={
                  isCoowner
                    ? "Add a gallery photo below — it shows on the club page in game."
                    : "Co-owners add club photos here and in game."
                }
              />
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {club.imageUrl ? (
                  <a href={club.imageUrl} target="_blank" rel="noreferrer" className="relative block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={club.imageUrl}
                      alt="Club picture"
                      className="aspect-square w-full rounded-xl object-cover"
                    />
                    <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-bold text-white">
                      Club picture
                    </span>
                  </a>
                ) : null}
                {detail.gallery.map((photo, slot) =>
                  photo.imageUrl && photo.imageName !== club.MainImageName ? (
                    <div key={`${photo.imageName}-${slot}`} className="relative">
                      <a href={photo.imageUrl} target="_blank" rel="noreferrer" className="block">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={photo.imageUrl}
                          alt=""
                          className="aspect-square w-full rounded-xl object-cover"
                        />
                      </a>
                      {isCoowner ? (
                        <button
                          type="button"
                          disabled={busy !== null}
                          aria-label="Remove gallery photo"
                          className="absolute right-1.5 top-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-bold text-white"
                          onClick={() =>
                            void act(
                              `gallery-remove-${slot}`,
                              () => setClubGalleryImage(clubId, slot, ""),
                              "Gallery photo removed."
                            )
                          }
                        >
                          Remove
                        </button>
                      ) : null}
                    </div>
                  ) : null
                )}
              </div>
            )}
            {isCoowner ? (
              <div className="space-y-3 rounded-2xl border border-border p-3">
                <p className="text-sm font-black">
                  Add gallery photo (
                  {detail.gallery.filter((g) => g.imageUrl).length}/3 slots used
                  {detail.gallery.filter((g) => g.imageUrl).length >= 3
                    ? " — saving replaces the last photo"
                    : ""}
                  )
                </p>
                <ClubImagePicker value={galleryPick} onChange={setGalleryPick} />
                <Button
                  variant="sky"
                  disabled={busy !== null || !galleryPick}
                  loading={busy === "gallery"}
                  onClick={() =>
                    void act(
                      "gallery",
                      async () => {
                        const emptySlot = [0, 1, 2].find((i) => !detail.gallery[i]?.imageUrl);
                        const slot = emptySlot ?? 2;
                        await setClubGalleryImage(
                          clubId,
                          slot,
                          galleryPick?.imageName ?? ""
                        );
                        setGalleryPick(null);
                      },
                      "Gallery photo saved — it's on the club page in game."
                    )
                  }
                >
                  Save to club gallery
                </Button>
              </div>
            ) : null}
          </TabsContent>
        </Tabs>
      </div>

      <ClubFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        title="Edit club"
        submitLabel="Save club"
        initial={{
          name: club.Name,
          description: club.Description,
          category: club.Category || "Social",
          visibility: club.Visibility === 0 ? "Private" : "Public",
          joinability:
            club.Joinability === 1
              ? "InviteOnly"
              : club.Joinability === 2
                ? "AskToJoin"
                : "Open",
          allowJuniors: club.AllowJuniors,
          minLevel: club.MinLevel,
          customTags: detail.customTags,
          image: club.imageUrl
            ? { imageName: club.MainImageName, imageUrl: club.imageUrl }
            : null,
        }}
        onSubmit={async (input) => {
          await updateClub(clubId, input);
          toast.success("Club saved — updated in game too.");
          await load();
        }}
      />
    </div>
  );
}
