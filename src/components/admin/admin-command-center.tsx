"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Ban,
  BadgeCheck,
  Bot,
  CircleDollarSign,
  Clock3,
  Coins,
  Crown,
  Eye,
  FileWarning,
  Gamepad2,
  Gift,
  Loader2,
  MessageSquareWarning,
  Pencil,
  Radio,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserMinus,
  UserCheck,
  Users,
  WandSparkles,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/auth-context";
import { useFluxLink } from "@/hooks/use-flux-link";
import {
  adjustCoins,
  adminDeleteAccount,
  adminRemoveUsername,
  adminRenameUsername,
  banUser,
  getAdminLogs,
  getReports,
  getUserActivityLogs,
  listUsers,
  moderatePost,
  resolveReport,
  setUserVerified,
  timeoutUser,
  unbanUser,
  warnUser,
} from "@/services/admin";
import {
  adminEndLive,
  adminRemoveStory,
  adminResetAllAskAIUsage,
  adminResetAskAIUsage,
  adminSetPlan,
  listAdminActiveContent,
  type AdminContentItem,
} from "@/services/admin-platform";
import type { FluxPlanTier, Report, UserProfile } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { UserAvatar } from "@/components/shared/user-avatar";
import { VerifiedBadge } from "@/components/shared/verified-badge";
import { cn, formatCount } from "@/lib/utils";
import { profilePath } from "@/lib/routes";
import FluxRecAdminPanel from "@/components/admin/fluxrec-admin-panel";
import CloudPlayPanel from "@/components/admin/cloud-play-panel";
import { getPlayerDetail, listGameReports, listNewGameAccounts, listOnlinePlayers, resolveGameReport, setPlayerVerified, type GameReport, type NewGameAccount, type OnlinePlayer, type PlayerDetail } from "@/services/fluxrec-admin";
import { gameAvatarUrl, gameImageFallbackUrl, isDefaultGameProfileImage } from "@/services/fluxrec-pairing";
import { GameAvatar } from "@/components/admin/game-avatar";

type AdminTab = "overview" | "fluxrec" | "newaccounts" | "users" | "reports" | "content" | "logs";

export default function AdminCommandCenter() {
  const { user, profile } = useAuth();
  const linkedGame = useFluxLink();
  const OWNER_GAME_ACCOUNT_ID = 121; // Ripo6000, Ripo Team owner/developer
  const isAdmin = Boolean(
    profile?.isAdmin || profile?.isOwner ||
    linkedGame?.isDeveloper ||
    linkedGame?.accountId === OWNER_GAME_ACCOUNT_ID ||
    profile?.fluxRecAccountId === OWNER_GAME_ACCOUNT_ID ||
    user?.email?.toLowerCase().trim() === "ripo.ripoteam@gmail.com" ||
    profile?.email?.toLowerCase().trim() === "ripo.ripoteam@gmail.com"
  );
  const [tab, setTab] = useState<AdminTab>(() => {
    if (typeof window === "undefined") return "overview";
    const t = new URLSearchParams(window.location.search).get("tab");
    return (["overview", "fluxrec", "newaccounts", "users", "reports", "content", "logs"] as const)
      .includes(t as AdminTab) ? (t as AdminTab) : "overview";
  });
  // Section sidebar drives tabs without a remount.
  useEffect(() => {
    const onTab = (e: Event) => setTab((e as CustomEvent<AdminTab>).detail);
    window.addEventListener("flux-admin-tab", onTab);
    return () => window.removeEventListener("flux-admin-tab", onTab);
  }, []);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [reportCategory, setReportCategory] = useState<"flux" | "fluxrec">("flux");
  const [gameReports, setGameReports] = useState<GameReport[]>([]);
  const [gameReportKind, setGameReportKind] = useState<string>("all");
  const [content, setContent] = useState<AdminContentItem[]>([]);
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  const [selected, setSelected] = useState<UserProfile | null>(null);
  const [activity, setActivity] = useState<Array<Record<string, unknown>>>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    // Each source settles on its own: one backend being down (e.g.
    // Cloudflare capped) must not blank every admin tab — the tabs that
    // can load still load, and only the failed slice is reported.
    const [usersResult, reportsResult, contentResult, logsResult] =
      await Promise.allSettled([
        listUsers(180),
        getReports(100),
        listAdminActiveContent(),
        getAdminLogs(100),
      ]);
    const failures: string[] = [];
    if (usersResult.status === "fulfilled") {
      setUsersList(usersResult.value);
      if (selected)
        setSelected(usersResult.value.find((item) => item.uid === selected.uid) || null);
    } else failures.push("users");
    if (reportsResult.status === "fulfilled") setReports(reportsResult.value);
    else failures.push("reports");
    if (contentResult.status === "fulfilled") setContent(contentResult.value);
    else failures.push("content");
    if (logsResult.status === "fulfilled")
      setLogs(logsResult.value as Array<Record<string, unknown>>);
    else failures.push("audit logs");
    if (failures.length)
      toast.error(`Could not load ${failures.join(", ")} — the rest of admin still works. Refresh to retry.`);
    setLoading(false);
  };

  useEffect(() => { void load(); }, []);

  useEffect(() => {
    if (tab !== "reports" || reportCategory !== "fluxrec") return;
    listGameReports(gameReportKind === "all" ? undefined : gameReportKind)
      .then((d) => setGameReports(d.reports))
      .catch((e) => toast.error(e instanceof Error ? e.message : "Could not load Flux Rec reports"));
  }, [tab, reportCategory, gameReportKind]);

  const filteredUsers = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return usersList.filter((item) => !needle || [item.displayName, item.username, item.email, item.moderationStatus, item.planTier].join(" ").toLowerCase().includes(needle));
  }, [search, usersList]);

  const openUser = async (target: UserProfile) => {
    setSelected(target);
    setActivity(await getUserActivityLogs(target.uid, 60));
  };

  const run = async (key: string, action: () => Promise<unknown>, success: string) => {
    setWorking(key);
    try {
      await action();
      toast.success(success);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Admin action failed");
    } finally {
      setWorking(null);
    }
  };

  if (!isAdmin || !user) {
    return <main className="grid min-h-screen place-items-center bg-[#f5f6f8] p-6 text-center dark:bg-black"><div><span className="mx-auto grid h-16 w-16 place-items-center rounded-3xl bg-red-500/10 text-red-600"><Shield className="h-8 w-8" /></span><h1 className="mt-5 text-3xl font-black tracking-tight">Owner access required</h1><p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">The command center is locked to the Ripo Team owner account.</p></div></main>;
  }

  const activeLives = content.filter((item) => item.type === "live").length;
  const activeStories = content.filter((item) => item.type === "story").length;
  const premiumUsers = usersList.filter((item) => item.planTier === "premium").length;
  const timedOrBanned = usersList.filter((item) => item.moderationStatus === "timeout" || item.moderationStatus === "banned").length;

  return (
    <main className="min-h-screen bg-[#f4f5f7] pb-24 text-[#111216] dark:bg-black dark:text-white">
      <header className="border-b border-black/6 bg-[#0c0e12] px-4 py-6 text-white dark:border-white/10 sm:py-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div><span className="grid h-12 w-12 place-items-center rounded-2xl bg-violet-500"><ShieldCheck className="h-6 w-6" /></span><h1 className="mt-5 text-4xl font-black tracking-[-.06em] sm:text-5xl">Flux Command Center</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-white/48">Users, plans, AskAI usage, reports, public content and audit logs. Private chats remain private unless a participant reports a message.</p></div>
          <Button onClick={() => void load()} disabled={loading} className="h-11 rounded-full bg-white px-5 font-black text-black hover:bg-white/90">{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Refresh data</Button>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-3 py-5 sm:px-5 sm:py-7">
        <nav className="flex gap-2 overflow-x-auto pb-3 no-scrollbar">
          <Tab active={tab === "overview"} icon={Activity} label="Overview" onClick={() => setTab("overview")} />
          <Tab active={tab === "fluxrec"} icon={Gamepad2} label="Flux Rec game" onClick={() => setTab("fluxrec")} />
          <Tab active={tab === "newaccounts"} icon={UserCheck} label="New accounts" onClick={() => setTab("newaccounts")} />
          <Tab active={tab === "users"} icon={Users} label="Users" onClick={() => setTab("users")} />
          <Tab active={tab === "reports"} icon={FileWarning} label={`Reports ${reports.length ? `(${reports.length})` : ""}`} onClick={() => setTab("reports")} />
          <Tab active={tab === "content"} icon={Eye} label="Content" onClick={() => setTab("content")} />
          <Tab active={tab === "logs"} icon={MessageSquareWarning} label="Audit logs" onClick={() => setTab("logs")} />
        </nav>

        {loading ? <div className="grid min-h-[420px] place-items-center"><Loader2 className="h-7 w-7 animate-spin text-muted-foreground" /></div> : null}

        {!loading && tab === "overview" ? (
          <section>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5"><Metric icon={Users} label="Users" value={formatCount(usersList.length)} /><Metric icon={Crown} label="Premium" value={formatCount(premiumUsers)} /><Metric icon={FileWarning} label="Open reports" value={formatCount(reports.length)} /><Metric icon={Radio} label="Live now" value={formatCount(activeLives)} /><Metric icon={Ban} label="Restricted" value={formatCount(timedOrBanned)} /></div>
            <div className="mt-5 grid gap-4 lg:grid-cols-[1.1fr_.9fr]">
              <article className="rounded-[28px] border border-black/7 bg-white p-5 dark:border-white/10 dark:bg-[#101114] sm:p-7"><div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-violet-500/12 text-violet-600 dark:text-violet-300"><Bot className="h-5 w-5" /></span><div><h2 className="text-xl font-black">AskAI controls</h2><p className="text-xs text-muted-foreground">Reset limits without editing profiles manually</p></div></div><div className="mt-6 rounded-2xl bg-muted/60 p-4"><p className="text-sm font-bold">Global usage reset</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Resets the weekly counter for up to 450 loaded users while preserving each plan’s correct limit.</p><Button onClick={() => void run("reset-all", async () => adminResetAllAskAIUsage(user.uid), "AskAI limits reset")} disabled={working !== null} className="mt-4 rounded-full font-black">{working === "reset-all" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Reset everyone</Button></div></article>
              <article className="rounded-[28px] border border-black/7 bg-white p-5 dark:border-white/10 dark:bg-[#101114] sm:p-7"><div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-emerald-500/12 text-emerald-600"><ShieldCheck className="h-5 w-5" /></span><div><h2 className="text-xl font-black">Moderation pulse</h2><p className="text-xs text-muted-foreground">Public and reported content only</p></div></div><div className="mt-6 grid grid-cols-3 gap-2"><MiniStat label="Reports" value={reports.length} /><MiniStat label="Stories" value={activeStories} /><MiniStat label="Lives" value={activeLives} /></div><button type="button" onClick={() => setTab("reports")} className="mt-5 flex h-11 w-full items-center justify-center rounded-full border border-border text-sm font-black hover:bg-muted">Review queue</button></article>
            </div>
            <div className="mt-5 rounded-[28px] border border-black/7 bg-white p-5 dark:border-white/10 dark:bg-[#101114] sm:p-7"><h2 className="text-xl font-black">Recent admin actions</h2><AuditList logs={logs.slice(0, 12)} /></div>
          </section>
        ) : null}

        {tab === "fluxrec" ? (<><CloudPlayPanel /><FluxRecAdminPanel /></>) : null}

        {tab === "newaccounts" ? <NewAccountsPanel /> : null}

        {!loading && tab === "users" ? (
          <section className="grid overflow-hidden rounded-[28px] border border-black/7 bg-white dark:border-white/10 dark:bg-[#101114] lg:grid-cols-[380px_minmax(0,1fr)]">
            <div className="border-b border-black/7 p-3 dark:border-white/10 lg:border-b-0 lg:border-r"><div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search users" className="h-11 rounded-2xl pl-10" /></div><div className="mt-3 max-h-[620px] overflow-y-auto">{filteredUsers.map((target) => <button key={target.uid} type="button" onClick={() => void openUser(target)} className={cn("flex w-full items-center gap-3 rounded-2xl p-3 text-left hover:bg-muted", selected?.uid === target.uid && "bg-muted")}><UserAvatar user={target} size="sm" clickable={false} /><div className="min-w-0 flex-1"><p className="flex items-center gap-1 truncate text-sm font-black">{target.displayName}{target.isVerified ? <VerifiedBadge /> : null}</p><p className="truncate text-[10px] text-muted-foreground">@{target.username} · {target.planTier || "free"} · {target.moderationStatus}</p></div></button>)}</div></div>
            <div className="min-h-[560px] p-4 sm:p-6">{selected ? <UserControl target={selected} activity={activity} working={working} onRun={run} onReload={() => void openUser(selected)} adminId={user.uid} /> : <div className="grid h-full min-h-[420px] place-items-center text-center"><div><UserCheck className="mx-auto h-8 w-8 text-muted-foreground" /><h2 className="mt-4 text-xl font-black">Select a user</h2><p className="mt-2 text-sm text-muted-foreground">Plans, usage, coins and moderation appear here.</p></div></div>}</div>
          </section>
        ) : null}

        {!loading && tab === "reports" ? (
          <section className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button variant={reportCategory === "flux" ? "default" : "outline"} onClick={() => setReportCategory("flux")} className="rounded-full font-black">Flux social</Button>
              <Button variant={reportCategory === "fluxrec" ? "default" : "outline"} onClick={() => setReportCategory("fluxrec")} className="rounded-full font-black"><Gamepad2 className="h-4 w-4" />Flux Rec</Button>
              {reportCategory === "fluxrec" ? ["all", "player", "room", "image", "club", "event", "invention", "custom-avatar-item", "chat", "bug", "screenshare"].map((k) => (
                <Button key={k} variant={gameReportKind === k ? "default" : "outline"} onClick={() => setGameReportKind(k)} className="rounded-full capitalize">{k}</Button>
              )) : null}
            </div>
            {reportCategory === "flux" ? (reports.length ? reports.map((report) => <article key={report.id} className="rounded-[24px] border border-black/7 bg-white p-5 dark:border-white/10 dark:bg-[#101114]"><div className="flex items-start gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-red-500/10 text-red-600"><AlertTriangle className="h-5 w-5" /></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-black capitalize">{report.targetType} report</h3><span className="rounded-full bg-muted px-2.5 py-1 text-[9px] font-black">{report.reason}</span></div><p className="mt-2 text-sm leading-6 text-muted-foreground">{report.details || "No additional details."}</p><p className="mt-2 break-all text-[10px] text-muted-foreground">Target: {report.targetId}</p><div className="mt-4 flex flex-wrap gap-2"><Button variant="outline" onClick={() => void run(`dismiss-${report.id}`, () => resolveReport(report.id, user.uid, "dismissed"), "Report dismissed")} disabled={working !== null} className="rounded-full">Dismiss</Button><Button onClick={() => void run(`action-${report.id}`, async () => { if (report.targetType === "post") await moderatePost(user.uid, report.targetId, true); await resolveReport(report.id, user.uid, "actioned"); }, "Report actioned")} disabled={working !== null} className="rounded-full font-black"><Shield className="h-4 w-4" />Take action</Button></div></div></div></article>) : <Empty icon={ShieldCheck} title="No open reports" text="Reported public content and participant-reported messages will appear here." />) : null}
            {reportCategory === "fluxrec" ? (gameReports.length ? gameReports.map((report) => <article key={report.id} className="rounded-[24px] border border-black/7 bg-white p-5 dark:border-white/10 dark:bg-[#101114]"><div className="flex items-start gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-sky-500/10 text-sky-600"><Gamepad2 className="h-5 w-5" /></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-black capitalize">{report.kind} report</h3><span className="rounded-full bg-muted px-2.5 py-1 text-[9px] font-black">category {report.category}</span>{report.banned ? <span className="rounded-full bg-red-500/10 px-2.5 py-1 text-[9px] font-black text-red-600">banned</span> : null}{report.resolvedAt ? <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[9px] font-black text-emerald-600">resolved</span> : null}</div><p className="mt-2 text-sm leading-6 text-muted-foreground">{report.details || "No additional details."}</p><p className="mt-2 break-all text-[10px] text-muted-foreground">@{report.reporterUsername} reported @{report.reportedUsername}{report.targetId != null ? ` · target ${report.targetId}` : ""}{report.roomId ? ` · room ${report.roomId}` : ""} · {new Date(report.createdAt).toLocaleString()}</p>{report.resolvedAt ? null : <div className="mt-4 flex flex-wrap gap-2"><Button variant="outline" onClick={() => void run(`game-dismiss-${report.id}`, async () => { await resolveGameReport(report.id); setGameReports((prev) => prev.map((r) => r.id === report.id ? { ...r, resolvedAt: new Date().toISOString() } : r)); }, "Report resolved")} disabled={working !== null} className="rounded-full">Resolve</Button></div>}</div></div></article>) : <Empty icon={ShieldCheck} title="No Flux Rec reports" text="In-game player, room, image, club and bug reports will appear here." />) : null}
          </section>
        ) : null}

        {!loading && tab === "content" ? (
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{content.length ? content.map((item) => <article key={`${item.type}-${item.id}`} className="rounded-[24px] border border-black/7 bg-white p-5 dark:border-white/10 dark:bg-[#101114]"><span className={cn("grid h-11 w-11 place-items-center rounded-2xl", item.type === "live" ? "bg-red-500/10 text-red-600" : "bg-fuchsia-500/10 text-fuchsia-600")}>{item.type === "live" ? <Radio className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}</span><p className="mt-4 text-[9px] font-black uppercase tracking-wider text-muted-foreground">{item.type}</p><h3 className="mt-1 line-clamp-2 font-black">{item.title}</h3><p className="mt-2 truncate text-[10px] text-muted-foreground">Author {item.authorId}</p><Button variant="destructive" onClick={() => void run(`content-${item.id}`, () => item.type === "live" ? adminEndLive(user.uid, item.id) : adminRemoveStory(user.uid, item.id), item.type === "live" ? "Live ended" : "Story removed")} disabled={working !== null} className="mt-5 w-full rounded-full"><Trash2 className="h-4 w-4" />{item.type === "live" ? "End live" : "Remove Story"}</Button></article>) : <div className="sm:col-span-2 xl:col-span-3"><Empty icon={Eye} title="No active content" text="Active Stories and livestreams will appear here." /></div>}</section>
        ) : null}

        {!loading && tab === "logs" ? <section className="rounded-[28px] border border-black/7 bg-white p-5 dark:border-white/10 dark:bg-[#101114] sm:p-7"><h2 className="text-xl font-black">Admin audit log</h2><AuditList logs={logs} /></section> : null}
      </div>
    </main>
  );
}

function UserControl({ target, activity, working, onRun, onReload, adminId }: { target: UserProfile; activity: Array<Record<string, unknown>>; working: string | null; onRun: (key: string, action: () => Promise<unknown>, success: string) => Promise<void>; onReload: () => void; adminId: string }) {
  const [coinAmount, setCoinAmount] = useState("100");
  const [usernameDraft, setUsernameDraft] = useState(target.username || "");
  const plan = target.planTier || "free";
  const action = (key: string, task: () => Promise<unknown>, message: string) => void onRun(key, task, message);
  useEffect(() => setUsernameDraft(target.username || ""), [target.uid, target.username]);
  return <div><div className="flex flex-col gap-4 sm:flex-row sm:items-center"><UserAvatar user={target} size="lg" clickable={false} /><div className="min-w-0 flex-1"><h2 className="flex items-center gap-2 text-2xl font-black">{target.displayName}{target.isVerified ? <VerifiedBadge /> : null}</h2><Link href={profilePath(target.username)} className="text-sm font-bold text-primary">@{target.username || "no-username"}</Link><p className="mt-1 truncate text-xs text-muted-foreground">{target.email}</p></div><span className="rounded-full bg-muted px-3 py-1.5 text-[10px] font-black uppercase">{target.moderationStatus}</span></div>
    <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4"><MiniStat label="Coins" value={target.coins} /><MiniStat label="Plan" value={plan} /><MiniStat label="AskAI" value={`${target.askAIUsage?.used || 0}/${target.askAIUsage?.limit || 20}`} /><MiniStat label="Warnings" value={target.warnCount} /></div>
    <div className="mt-6 rounded-[24px] border border-border p-4"><div className="flex items-center gap-2"><Crown className="h-5 w-5 text-amber-500" /><h3 className="font-black">Plan and AskAI</h3></div><div className="mt-4 flex flex-wrap gap-2">{(["free", "basic", "premium"] as FluxPlanTier[]).map((tier) => <Button key={tier} variant={plan === tier ? "default" : "outline"} onClick={() => action(`plan-${tier}`, () => adminSetPlan(adminId, target.uid, tier), `${tier} plan applied`)} disabled={working !== null} className="rounded-full capitalize">{tier === "premium" ? <Crown className="h-4 w-4" /> : tier === "basic" ? <Sparkles className="h-4 w-4" /> : <Users className="h-4 w-4" />}{tier}</Button>)}<Button variant="outline" onClick={() => action("usage", () => adminResetAskAIUsage(adminId, target.uid), "AskAI usage reset")} disabled={working !== null} className="rounded-full"><RefreshCw className="h-4 w-4" />Reset usage</Button></div></div>
    <div className="mt-4 rounded-[24px] border border-border p-4"><div className="flex items-center gap-2"><Coins className="h-5 w-5 text-amber-500" /><h3 className="font-black">Coins and verification</h3></div><div className="mt-4 flex flex-wrap gap-2"><Input type="number" value={coinAmount} onChange={(event) => setCoinAmount(event.target.value)} className="h-10 w-32 rounded-full" /><Button variant="outline" onClick={() => action("coins", () => adjustCoins(adminId, target.uid, Number(coinAmount) || 0), "Coin balance adjusted")} disabled={working !== null} className="rounded-full"><CircleDollarSign className="h-4 w-4" />Apply coins</Button><Button variant="outline" onClick={() => action("verify", () => setUserVerified(adminId, target.uid, !target.isVerified, "flux"), "Verification updated")} disabled={working !== null} className="rounded-full"><BadgeCheck className="h-4 w-4" />{target.isVerified ? "Remove badge" : "Verify"}</Button></div></div>
    <div className="mt-4 rounded-[24px] border border-border bg-primary/[.035] p-4"><div className="flex items-center gap-2"><Pencil className="h-5 w-5 text-primary" /><div><h3 className="font-black">Username controls</h3><p className="text-xs text-muted-foreground">Owner override can transfer a taken username without restarting onboarding.</p></div></div><div className="mt-4 flex flex-col gap-2 sm:flex-row"><Input value={usernameDraft} onChange={(event) => setUsernameDraft(event.target.value.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 20))} placeholder="username" aria-label="New username" className="h-11 rounded-full" /><Button onClick={() => action("rename-username", () => adminRenameUsername(adminId, target.uid, usernameDraft), "Username updated")} disabled={working !== null || !usernameDraft.trim()} className="h-11 rounded-full font-black"><Pencil className="h-4 w-4" />Rename / transfer</Button><Button variant="outline" onClick={() => action("remove-username", () => adminRemoveUsername(adminId, target.uid), "Username removed")} disabled={working !== null || !target.username} className="h-11 rounded-full"><UserMinus className="h-4 w-4" />Remove</Button></div><p className="mt-2 text-[11px] leading-5 text-muted-foreground">Transferring a taken name clears it from the previous profile and marks that account as complete, so it will not be sent back to onboarding.</p></div>
    <div className="mt-4 rounded-[24px] border border-border p-4"><div className="flex items-center gap-2"><Shield className="h-5 w-5 text-red-500" /><h3 className="font-black">Moderation</h3></div><div className="mt-4 flex flex-wrap gap-2"><Button variant="outline" onClick={() => action("warn", () => warnUser(adminId, target.uid, "Community guidelines"), "Warning sent")} disabled={working !== null} className="rounded-full"><AlertTriangle className="h-4 w-4" />Warn</Button><Button variant="outline" onClick={() => action("timeout", () => timeoutUser(adminId, target.uid, 24, "Admin timeout"), "User timed out for 24 hours")} disabled={working !== null} className="rounded-full"><Clock3 className="h-4 w-4" />Timeout 24h</Button><Button variant="destructive" onClick={() => action("ban", () => banUser(adminId, target.uid, "Banned by Flux owner"), "User banned")} disabled={working !== null} className="rounded-full"><Ban className="h-4 w-4" />Ban</Button><Button variant="outline" onClick={() => action("unban", () => unbanUser(adminId, target.uid), "Account restored")} disabled={working !== null} className="rounded-full"><UserCheck className="h-4 w-4" />Restore</Button></div></div>
    <div className="mt-4 rounded-[24px] border border-red-500/20 bg-red-500/[.045] p-4"><div className="flex items-center gap-2"><UserMinus className="h-5 w-5 text-red-500" /><div><h3 className="font-black text-red-700 dark:text-red-300">Delete tester account</h3><p className="text-xs text-muted-foreground">Deletes Firebase Auth, the Flux profile, username reservation, and user-owned subcollections.</p></div></div><Button variant="destructive" onClick={() => { if (window.confirm(`Delete ${target.email || target.displayName}? This cannot be undone.`)) action("delete-account", () => adminDeleteAccount(adminId, target.uid), "Account deleted"); }} disabled={working !== null || target.isOwner} className="mt-4 rounded-full font-black"><Trash2 className="h-4 w-4" />Delete account</Button>{target.isOwner ? <p className="mt-2 text-[11px] text-muted-foreground">The owner account is protected.</p> : null}</div>
    <div className="mt-4"><div className="flex items-center justify-between"><h3 className="font-black">Recent public posts</h3><button type="button" onClick={onReload} className="text-xs font-black text-primary">Reload</button></div><div className="mt-3 space-y-2">{activity.length ? activity.map((item) => <div key={String(item.id)} className="flex items-start gap-3 rounded-2xl border border-border p-3"><p className="min-w-0 flex-1 text-sm leading-5">{String(item.text || "").slice(0, 180) || "Post without text"}</p><button type="button" onClick={() => action(`post-${String(item.id)}`, () => moderatePost(adminId, String(item.id), true), "Post removed")} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-red-500 hover:bg-red-500/10"><Trash2 className="h-4 w-4" /></button></div>) : <p className="rounded-2xl bg-muted/60 p-4 text-sm text-muted-foreground">No public post activity.</p>}</div></div>
  </div>;
}

function Tab({ active, icon: Icon, label, onClick }: { active: boolean; icon: typeof Activity; label: string; onClick: () => void }) { return <button type="button" onClick={onClick} className={cn("flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-black", active ? "bg-foreground text-background" : "border border-border bg-card text-muted-foreground")}><Icon className="h-4 w-4" />{label}</button>; }

function NewAccountsPanel() {
  const [accounts, setAccounts] = useState<NewGameAccount[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [query, setQuery] = useState("");
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [onlinePlayers, setOnlinePlayers] = useState<OnlinePlayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<PlayerDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [verifyingId, setVerifyingId] = useState<number | null>(null);
  // Mirror of accounts.length for load()'s catch: a failed refresh must
  // never toast "backend unreachable" over data already on screen.
  const accountsCountRef = useRef(0);
  useEffect(() => { accountsCountRef.current = accounts.length; }, [accounts.length]);
  const openDetail = async (accountId: number) => {
    setDetailLoading(true);
    try {
      const data = await getPlayerDetail(accountId);
      // Older backend copies may omit isVerified in detail: fall back to
      // the row/chip state we already have instead of showing no badge.
      const known = accounts.find((a) => a.accountId === accountId) ?? onlinePlayers.find((p) => p.accountId === accountId);
      if (data.player.isVerified === undefined && known?.isVerified !== undefined) {
        data.player.isVerified = Boolean(known.isVerified);
      } else {
        data.player.isVerified = Boolean(data.player.isVerified);
      }
      setDetail(data);
    }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not load player"); }
    finally { setDetailLoading(false); }
  };
  const PAGE = 25;
  const load = async (nextOffset: number, q: string, online = onlineOnly, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [data, onlineData] = await Promise.all([
        listNewGameAccounts(PAGE, nextOffset, q.trim(), online),
        listOnlinePlayers().catch(() => ({ count: 0, players: [] as OnlinePlayer[] })),
      ]);
      // Online-only must use the presence endpoint as source of truth:
      // older backend ignores ?online=1 and returns newest page only, so
      // filtering that page hid online players outside newest 25 (bug:
      // "1 online" but "Nobody is online", total 224).
      let nextAccounts = data.accounts ?? [];
      let nextTotal = data.total ?? 0;
      if (online) {
        const byId = new Map(nextAccounts.map((a) => [a.accountId, a]));
        const needle = q.trim().toLowerCase();
        const onlineRows: NewGameAccount[] = (onlineData.players ?? [])
          .filter((pl) => !needle || pl.username.toLowerCase().includes(needle))
          .map((pl) => {
            const base = byId.get(pl.accountId);
            return base ? { ...base, online: true, currentRoom: pl.roomId && pl.room ? { roomId: pl.roomId, name: pl.room } : base.currentRoom }
              : { accountId: pl.accountId, username: pl.username, displayName: pl.username, profileImage: "", createdAt: null, lastLoginTime: null, online: true, level: 1, xp: 0, websiteLinked: false, source: "game" as const, isDeveloper: false, isModerator: false, isVerified: Boolean(pl.isVerified), signupDevice: pl.signupDevice ?? null, signupPlatform: pl.signupPlatform ?? null, lastDevice: pl.lastDevice ?? null, lastPlatform: pl.lastPlatform ?? null, currentDevice: pl.currentDevice ?? null, currentPlatform: pl.currentPlatform ?? null, currentRoom: pl.roomId && pl.room ? { roomId: pl.roomId, name: pl.room } : null };
          });
        // If backend already filtered correctly, prefer its richer rows.
        const backendFiltered = nextAccounts.filter((a) => a.online);
        const merged = new Map<number, NewGameAccount>();
        for (const r of onlineRows) merged.set(r.accountId, r);
        for (const r of backendFiltered) merged.set(r.accountId, { ...merged.get(r.accountId), ...r, online: true });
        const all = [...merged.values()];
        nextTotal = all.length;
        nextAccounts = all.slice(nextOffset, nextOffset + PAGE);
      }
      // Preserve a just-toggled badge if a backend copy omits isVerified.
      setAccounts((prev) => {
        const known = new Map(prev.map((a) => [a.accountId, a.isVerified]));
        return nextAccounts.map((a) =>
          a.isVerified === undefined && known.has(a.accountId)
            ? { ...a, isVerified: Boolean(known.get(a.accountId)) }
            : { ...a, isVerified: Boolean(a.isVerified) }
        );
      });
      setTotal(nextTotal);
      setOffset(nextOffset);
      setOnlinePlayers(onlineData.players ?? []);
    } catch (error) {
      // Only surface the failure when there is nothing on screen. With
      // accounts already showing (live CMO backup or last good copy), a
      // transient refresh failure stays silent — the next 30s refresh
      // retries on its own.
      if (!silent && accountsCountRef.current === 0)
        toast.error(error instanceof Error ? error.message : "Could not load new accounts");
    } finally { if (!silent) setLoading(false); }
  };
  const toggleVerified = async (target: { accountId: number; username: string; isVerified?: boolean }) => {
    if (verifyingId !== null) return;
    const nextVerified = !target.isVerified;
    setVerifyingId(target.accountId);
    try {
      const result = await setPlayerVerified(target.username, nextVerified, target.accountId);
      const applied = typeof result?.isVerified === "boolean" ? result.isVerified : nextVerified;
      // Refresh every surface showing this player without a page reload:
      // the New Accounts row, the online-now chips, and the open modal.
      setAccounts((prev) => prev.map((a) => (a.accountId === target.accountId ? { ...a, isVerified: applied } : a)));
      setOnlinePlayers((prev) => prev.map((p) => (p.accountId === target.accountId ? { ...p, isVerified: applied } : p)));
      setDetail((prev) =>
        prev && prev.player.accountId === target.accountId
          ? { ...prev, player: { ...prev.player, isVerified: applied } }
          : prev
      );
      toast.success(applied ? `Verification badge added to @${target.username}` : `Verification badge removed from @${target.username}`);
      // Reconcile with the backend in the background (badge state above
      // is preserved by load() if a copy omits isVerified).
      void load(offset, query, onlineOnly, true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update verification badge");
    } finally { setVerifyingId(null); }
  };
  useEffect(() => { void load(0, "", false); }, []);
  // Live presence refresh while the panel is open. Silent: background
  // refresh failures must not pop error toasts over showing data.
  useEffect(() => {
    const t = setInterval(() => { void load(offset, query, onlineOnly, true); }, 30000);
    return () => clearInterval(t);
  }, [offset, query, onlineOnly]);
  return (
    <section className="overflow-hidden rounded-[28px] border border-black/7 bg-white p-3 dark:border-white/10 dark:bg-[#101114] sm:p-7">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-black">New Flux Rec accounts</h2>
          <p className="text-xs text-muted-foreground">Newest first · {total} total accounts · <span className="font-black text-emerald-600">{onlinePlayers.length} online now</span></p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <Button variant={onlineOnly ? "default" : "outline"} aria-pressed={onlineOnly} className="rounded-full font-black" disabled={loading}
            onClick={() => { const next = !onlineOnly; setOnlineOnly(next); void load(0, query, next); }}>
            <span className={`h-2.5 w-2.5 rounded-full ${onlineOnly ? "bg-white" : "bg-emerald-500"}`} /> Online only{onlinePlayers.length ? ` (${onlinePlayers.length})` : ""}
          </Button>
          <Button variant="outline" className="rounded-full font-black" disabled={loading} onClick={() => void load(offset, query)}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Refresh
          </Button>
        </div>
      </div>
      {onlinePlayers.length ? (
        <div className="mt-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/[.06] p-3">
          <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Online now ({onlinePlayers.length})</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {onlinePlayers.map((p) => (
              <button key={p.accountId} type="button" onClick={() => void openDetail(p.accountId)}
                className="flex max-w-full items-center gap-1.5 rounded-full border border-border bg-white px-3 py-2 text-xs font-black hover:bg-muted dark:bg-[#101114]">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />@{p.username}{p.isVerified ? <VerifiedBadge /> : null}
                <span className="truncate font-bold text-muted-foreground">{p.room ? `in ${p.room}` : "lobby/dorm"}{p.currentPlatform || p.currentDevice ? ` · ${p.currentPlatform || p.currentDevice}` : ""}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <Input value={query} onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void load(0, query)}
          placeholder="Search username or display name…" className="h-11 min-w-0 flex-1 rounded-2xl text-base sm:text-sm" />
        <Button className="h-11 rounded-2xl font-black" disabled={loading} onClick={() => void load(0, query)}>
          <Search className="h-4 w-4" /> Search
        </Button>
      </div>
      <div className="mt-4 grid gap-2">
        {accounts.map((a) => (
          <article key={a.accountId} onClick={() => void openDetail(a.accountId)} className="flex cursor-pointer flex-wrap items-start gap-3 rounded-2xl border border-border p-3 transition hover:bg-muted/60 sm:items-center">
            <span className="relative shrink-0">
              <GameAvatar profileImage={a.profileImage} name={a.displayName || a.username} size={44} />
              <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white dark:border-[#101114] ${a.online ? "bg-emerald-500" : "bg-zinc-400"}`} title={a.online ? "Online now" : "Offline"} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1 truncate text-sm font-black"><span className="truncate">{a.displayName || a.username}</span>{a.isVerified ? <VerifiedBadge /> : null} <span className="truncate font-bold text-muted-foreground">@{a.username} · #{a.accountId}</span></p>
              <p className="break-words text-[11px] leading-5 text-muted-foreground">
                Level {a.level ?? 1} · Created {a.createdAt ? new Date(a.createdAt).toLocaleString() : "unknown"} · Last login {a.lastLoginTime ? new Date(a.lastLoginTime).toLocaleString() : "never recorded"} · {(a.websiteLinked ?? a.source === "website") ? "Website linked" : "Game only"} · {a.online ? `Online now${a.currentRoom ? ` in ${a.currentRoom.name}` : ""}` : "Offline"}
                {a.isDeveloper ? " · developer" : ""}{a.isModerator ? " · moderator" : ""}
                <br />Signup device: {a.signupPlatform || a.signupDevice || "not recorded (older account)"}
                {a.lastPlatform || a.lastDevice ? ` · Last device: ${a.lastPlatform || a.lastDevice}` : ""}
                {a.online && (a.currentPlatform || a.currentDevice) ? ` · Playing on: ${a.currentPlatform || a.currentDevice}` : ""}
              </p>
            </div>
            <Button
              type="button"
              variant={a.isVerified ? "outline" : "default"}
              aria-pressed={Boolean(a.isVerified)}
              disabled={verifyingId !== null}
              className="order-3 h-11 w-full shrink-0 rounded-full text-xs font-black sm:order-none sm:h-9 sm:w-auto"
              onClick={(e) => { e.stopPropagation(); void toggleVerified(a); }}
            >
              {verifyingId === a.accountId ? <Loader2 className="h-4 w-4 animate-spin" /> : <BadgeCheck className="h-4 w-4" />}
              {a.isVerified ? "Remove verification badge" : "Add verification badge"}
            </Button>
            <span className="hidden rounded-full border border-border px-3 py-1.5 text-xs font-black sm:inline">View</span>
          </article>
        ))}
        {!loading && accounts.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">{onlineOnly ? "Nobody is online right now." : "No accounts found."}</p> : null}
      </div>
      <div className="mt-4 flex items-center justify-between gap-2">
        <Button variant="outline" className="rounded-full" disabled={loading || offset === 0} onClick={() => void load(Math.max(0, offset - PAGE), query)}>Newer</Button>
        <span className="text-xs font-bold text-muted-foreground">{total ? `${offset + 1}–${Math.min(total, offset + accounts.length)} of ${total}` : ""}</span>
        <Button variant="outline" className="rounded-full" disabled={loading || offset + PAGE >= total} onClick={() => void load(offset + PAGE, query)}>Older</Button>
      </div>
      {detailLoading && !detail ? createPortal(<div className="fixed inset-0 z-[200] grid place-items-center bg-black/50"><Loader2 className="h-8 w-8 animate-spin text-white" /></div>, document.body) : null}
      {detail ? <PlayerDetailModal detail={detail} loading={detailLoading} verifying={verifyingId === detail.player.accountId} verifyDisabled={verifyingId !== null} onToggleVerified={() => void toggleVerified(detail.player)} onClose={() => setDetail(null)} onOpen={(id) => void openDetail(id)} /> : null}
    </section>
  );
}

function PlayerDetailModal({ detail, loading, verifying, verifyDisabled, onToggleVerified, onClose, onOpen }: { detail: PlayerDetail; loading: boolean; verifying: boolean; verifyDisabled: boolean; onToggleVerified: () => void; onClose: () => void; onOpen: (id: number) => void }) {
  const pl = detail.player;
  const bannerRaw = pl.bannerImage?.trim() || "";
  const banner = bannerRaw && !isDefaultGameProfileImage(bannerRaw) ? gameAvatarUrl(bannerRaw) : null;
  const [brokenBanner, setBrokenBanner] = useState<string | null>(null);
  const bannerBroken = banner !== null && brokenBanner === banner;
  const fmt = (v: string | null) => v ? new Date(v).toLocaleString() : "—";
  return createPortal(
    <div className="fixed inset-0 z-[200] overflow-y-auto bg-black/60 p-3 sm:p-6" onClick={onClose}>
      <div className="relative z-[201] mx-auto w-full max-w-[min(48rem,calc(100vw-1.5rem))] overflow-hidden rounded-[28px] bg-white text-left shadow-2xl dark:bg-[#101114]" onClick={(e) => e.stopPropagation()}>
        <div className="relative h-28 bg-gradient-to-r from-sky-500 to-violet-600 sm:h-36">
          {banner && !bannerBroken ? <img src={banner} alt="" onError={() => setBrokenBanner(banner)} onLoad={(e) => { if (e.currentTarget.naturalWidth <= 2) setBrokenBanner(banner); }} className="h-full w-full object-cover" /> : null}
          <button type="button" onClick={onClose} className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-black/50 text-lg font-black text-white">×</button>
        </div>
        <div className="p-4 sm:p-7">
          <div className="-mt-14">
            <span className="relative inline-block shrink-0 rounded-full border-4 border-white dark:border-[#101114]"><GameAvatar profileImage={pl.profileImage} name={pl.displayName || pl.username} size={88} />
              <span className={`absolute bottom-1 right-1 h-4 w-4 rounded-full border-2 border-white ${pl.online ? "bg-emerald-500" : "bg-zinc-400"}`} /></span>
          </div>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h3 className="flex items-center gap-1.5 break-words text-2xl font-black leading-tight">{pl.displayName || pl.username}{pl.isVerified ? <VerifiedBadge className="h-6 w-6" /> : null}</h3>
              <p className="mt-1 break-words text-sm font-bold text-muted-foreground">@{pl.username} · #{pl.accountId}{pl.isVerified ? " · verified" : ""}{pl.isDeveloper ? " · developer" : ""}{pl.isModerator ? " · moderator" : ""}{pl.hasPlus ? " · Plus" : ""}</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2 self-start">
              <Button
                type="button"
                variant={pl.isVerified ? "outline" : "default"}
                aria-pressed={Boolean(pl.isVerified)}
                disabled={verifyDisabled}
                className="rounded-full text-xs font-black"
                onClick={onToggleVerified}
              >
                {verifying ? <Loader2 className="h-4 w-4 animate-spin" /> : <BadgeCheck className="h-4 w-4" />}
                {pl.isVerified ? "Remove verification badge" : "Add verification badge"}
              </Button>
              <Link href={profilePath(pl.username)} className="rounded-full border border-border bg-white px-4 py-2 text-xs font-black hover:bg-muted dark:bg-[#101114]">Flux profile</Link>
            </div>
          </div>
          {loading ? <p className="mt-3 flex items-center gap-2 text-xs font-bold text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p> : null}
          {pl.bio ? <p className="mt-4 text-sm leading-6">{pl.bio}</p> : null}
          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <MiniStat label="Played Flux Rec" value={pl.everPlayed ? "Yes" : "Not yet"} />
            <MiniStat label="Status" value={pl.online ? "Online now" : "Offline"} />
            <MiniStat label="Level" value={pl.level ?? 1} />
            <MiniStat label="XP" value={pl.xp ?? 0} />
            <MiniStat label="Friends" value={detail.friendCount} />
            <MiniStat label="Rooms created" value={detail.roomCount} />
            <MiniStat label="Photos" value={detail.photoCount} />
            <MiniStat label="Website linked" value={(pl.websiteLinked ?? pl.source === "website") ? "Yes" : "No"} />
            <MiniStat label="Verified" value={pl.isVerified ? "Yes" : "No"} />
            <MiniStat label="Signup device" value={pl.signupPlatform || pl.signupDevice || "Not recorded"} />
            <MiniStat label="Last device" value={pl.lastPlatform || pl.lastDevice || "Not recorded"} />
            <MiniStat label="Playing on" value={pl.online ? (pl.currentPlatform || pl.currentDevice || "Not recorded") : "Offline"} />
            <MiniStat label="Signed up" value={pl.createdAt ? new Date(pl.createdAt).toLocaleDateString() : "—"} />
            <MiniStat label="Last login" value={pl.lastLoginTime ? new Date(pl.lastLoginTime).toLocaleDateString() : "Never"} />
          </div>
          <p className="mt-4 text-xs leading-5 text-muted-foreground">Account created {fmt(pl.createdAt)} · {pl.lastLoginTime ? `Last login ${fmt(pl.lastLoginTime)}` : pl.everPlayed ? "Last login not recorded" : "Never logged in to the game"}{pl.online ? (pl.currentRoom ? ` · Online now in room: ${pl.currentRoom.name}` : " · Online now (lobby/dorm)") : " · Offline"} · Signup device: {pl.signupPlatform || pl.signupDevice || "not recorded (older account)"}{pl.lastPlatform || pl.lastDevice ? ` · Last device: ${pl.lastPlatform || pl.lastDevice}` : ""}</p>

          <h4 className="mt-7 text-base font-black">Rooms ({detail.roomCount})</h4>
          {detail.rooms.length ? <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">{detail.rooms.map((r) => (
            <article key={String(r.roomId)} className="overflow-hidden rounded-2xl border border-border">
              <RoomThumb imageName={r.imageName} name={r.name} />
              <div className="p-3"><p className="truncate text-sm font-black">{r.name}</p><p className="text-[11px] text-muted-foreground">{formatCount(r.visits)} visits</p></div>
            </article>))}</div>
          : <p className="mt-2 text-sm text-muted-foreground">No rooms created yet.</p>}

          <h4 className="mt-7 text-base font-black">Pictures ({detail.photoCount})</h4>
          {detail.photos.length ? <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">{detail.photos.map((ph, i) => (
            <a key={ph.id ?? i} href={ph.imageUrl} target="_blank" rel="noreferrer"><img src={ph.imageUrl} alt="" loading="lazy" onError={(e) => { const fb = gameImageFallbackUrl(ph.imageUrl); if (fb && e.currentTarget.src !== fb) e.currentTarget.src = fb; }} className="aspect-square w-full rounded-2xl object-cover" /></a>))}</div>
          : <p className="mt-2 text-sm text-muted-foreground">No pictures yet.</p>}

          <h4 className="mt-7 text-base font-black">Friends ({detail.friendCount})</h4>
          {detail.friends.length ? <div className="mt-3 flex flex-wrap gap-2">{detail.friends.map((f) => (
            <button key={f.accountId} type="button" onClick={() => onOpen(f.accountId)} className="flex items-center gap-2 rounded-full border border-border py-1 pl-1 pr-3 text-xs font-black hover:bg-muted">
              <GameAvatar profileImage={f.profileImage} name={f.displayName || f.username} size={26} />@{f.username}{f.isVerified ? <VerifiedBadge /> : null}</button>))}</div>
          : <p className="mt-2 text-sm text-muted-foreground">No friends yet.</p>}
        </div>
      </div>
    </div>, document.body
  );
}


function RoomThumb({ imageName, name }: { imageName?: string | null; name: string }) {
  const raw = imageName?.trim() || "";
  const primary = raw && !isDefaultGameProfileImage(raw) ? gameAvatarUrl(raw) : null;
  const fallback = gameImageFallbackUrl(raw);
  const [failed, setFailed] = useState<string[]>([]);
  const url =
    primary && !failed.includes(primary) ? primary
    : fallback && fallback !== primary && !failed.includes(fallback) ? fallback
    : null;
  if (!url) return <div className="grid aspect-video place-items-center bg-muted"><Gamepad2 className="h-6 w-6 text-muted-foreground" /></div>;
  const fail = () => setFailed((prev) => (prev.includes(url) ? prev : [...prev, url]));
  return <img src={url} alt={name} loading="lazy" onError={fail} onLoad={(e) => { if (e.currentTarget.naturalWidth <= 2) fail(); }} className="aspect-video w-full object-cover" />;
}

function Metric({ icon: Icon, label, value }: { icon: typeof Users; label: string; value: string }) { return <div className="rounded-[22px] border border-black/7 bg-white p-4 dark:border-white/10 dark:bg-[#101114]"><Icon className="h-5 w-5 text-violet-500" /><p className="mt-4 text-2xl font-black">{value}</p><p className="mt-1 text-[9px] font-black uppercase tracking-wider text-muted-foreground">{label}</p></div>; }
function MiniStat({ label, value }: { label: string; value: string | number }) { return <div className="rounded-2xl bg-muted/60 p-3"><p className="truncate text-lg font-black">{typeof value === "number" ? formatCount(value) : value}</p><p className="mt-1 text-[9px] font-black uppercase tracking-wider text-muted-foreground">{label}</p></div>; }
function Empty({ icon: Icon, title, text }: { icon: typeof Eye; title: string; text: string }) { return <div className="grid min-h-[360px] place-items-center rounded-[28px] border border-dashed border-border bg-card text-center"><div><Icon className="mx-auto h-8 w-8 text-muted-foreground" /><h2 className="mt-4 text-xl font-black">{title}</h2><p className="mt-2 max-w-md text-sm text-muted-foreground">{text}</p></div></div>; }
function AuditList({ logs }: { logs: Array<Record<string, unknown>> }) { return <div className="mt-4 divide-y divide-border">{logs.length ? logs.map((entry) => <div key={String(entry.id)} className="flex items-start gap-3 py-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-muted"><WandSparkles className="h-4 w-4" /></span><div className="min-w-0 flex-1"><p className="truncate text-sm font-black">{String(entry.action || "admin_action").replaceAll("_", " ")}</p><p className="mt-1 truncate text-[10px] text-muted-foreground">Target {String(entry.targetUid || "system")} · Admin {String(entry.adminId || "owner")}</p></div></div>) : <p className="py-8 text-center text-sm text-muted-foreground">No audit entries yet.</p>}</div>; }
