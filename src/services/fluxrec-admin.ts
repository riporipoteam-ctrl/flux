import { FLUX_TOKEN_STORAGE_KEY } from "@/services/fluxrec-pairing";

const API_BASE = "https://api.ripo-ripoteam.workers.dev";

async function adminCall<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  const token = window.localStorage.getItem(FLUX_TOKEN_STORAGE_KEY);
  const res = await fetch(`${API_BASE}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `Admin request failed (${res.status})`);
  return data;
}

export interface GamePlayer {
  accountId: number;
  username: string;
  displayName?: string;
  profileImage?: string;
  isDeveloper?: boolean;
  isModerator?: boolean;
}

export const searchGamePlayers = (q: string) =>
  adminCall<{ players: GamePlayer[] }>(`/api/admin/v1/players/search?q=${encodeURIComponent(q)}`);

export const grantGameTokens = (username: string, amount: number) =>
  adminCall("/api/admin/v1/tokens/grant", { username, amount });

export const grantRoomBoosts = (username: string, count: number) =>
  adminCall("/api/admin/v1/boosts/grant", { username, count });

/** months: 1, 2, 12… 0 = never expires, -1 = remove. */
export const setGamePlus = (username: string, durationMonths: number) =>
  adminCall("/api/admin/v1/membership/set", { username, duration_months: durationMonths });

/** durationMinutes: 0 = permanent. Online players are kicked to their dorm
 *  and shown the native ban message with the reason. */
export const banGamePlayer = (
  username: string,
  reason: string,
  durationMinutes: number,
  voiceBan = false
) =>
  adminCall("/api/admin/v1/bans/create", {
    username,
    reason,
    duration_minutes: durationMinutes,
    voice_ban: voiceBan,
  });

export const liftGameBan = (username: string) =>
  adminCall("/api/admin/v1/bans/lift", { username });

export const listGameBans = () => adminCall<{ bans: unknown[] }>("/api/admin/v1/bans/list");

export const listOnlinePlayers = () =>
  adminCall<{ players: unknown[] }>("/api/admin/v1/players/online");

export interface LoadingScreen {
  id: string;
  title: string;
  description: string;
  imageName: string;
  imageUrl: string;
  active: boolean;
  createdAt: string;
  /** ISO instant the screen stops rotating; null = permanent. */
  expiresAt: string | null;
  expired: boolean;
  remainingMs: number | null;
}

export type LoadingScreenDuration = "1h" | "1d" | "7d" | "30d" | "permanent" | "custom";

export const listLoadingScreens = () =>
  adminCall<{ screens: LoadingScreen[] }>("/api/admin/v1/loading-screens/list");

export async function publishLoadingScreen(
  title: string,
  description: string,
  image: File,
  duration: LoadingScreenDuration = "permanent",
  custom?: { months: number; days: number }
) {
  const token = window.localStorage.getItem(FLUX_TOKEN_STORAGE_KEY);
  const form = new FormData();
  form.set("title", title);
  form.set("description", description);
  form.set("image", image);
  form.set("duration", duration);
  if (duration === "custom") {
    form.set("custom_months", String(custom?.months ?? 0));
    form.set("custom_days", String(custom?.days ?? 0));
  }
  const res = await fetch(`${API_BASE}/api/admin/v1/loading-screens/create`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: form,
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error || `Publish failed (${res.status})`);
  return data;
}

export const deleteLoadingScreen = (id: string) =>
  adminCall("/api/admin/v1/loading-screens/delete", { id });

export const toggleLoadingScreen = (id: string, active: boolean) =>
  adminCall("/api/admin/v1/loading-screens/toggle", { id, active });

export interface BanAppeal {
  id: number;
  username: string;
  code: string | null;
  message: string;
  created_at: string;
}

export const listBanAppeals = () =>
  adminCall<{ appeals: BanAppeal[] }>("/api/admin/v1/ban-appeals/list");

export interface OfficialAnnouncement {
  announcementId: number;
  title: string;
  body: string;
  imageName: string;
  imageUrl: string;
  createdAt: string;
}

export const listAnnouncements = () =>
  adminCall<{ announcements: OfficialAnnouncement[] }>("/api/admin/v1/announcements/list");

/** Image optional. Pushes live to every online player's Official tab. */
export async function publishAnnouncement(title: string, body: string, image?: File | null) {
  const token = window.localStorage.getItem(FLUX_TOKEN_STORAGE_KEY);
  const form = new FormData();
  form.set("title", title);
  form.set("body", body);
  if (image) form.set("image", image);
  const res = await fetch(`${API_BASE}/api/admin/v1/announcements/create`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: form,
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error || `Publish failed (${res.status})`);
  return data;
}

export const deleteAnnouncement = (id: number) =>
  adminCall("/api/admin/v1/announcements/delete", { id });

export interface GameReport {
  id: number;
  kind: string;
  targetId: string | number | null;
  category: number;
  details: string | null;
  reporterId: number;
  reporterUsername: string;
  reportedId: number;
  reportedUsername: string;
  roomId: number | null;
  banned: boolean;
  resolvedAt: string | null;
  createdAt: string;
}

export const listGameReports = (kind?: string) =>
  adminCall<{ reports: GameReport[] }>(
    `/api/admin/v1/reports/list${kind ? `?kind=${encodeURIComponent(kind)}` : ""}`
  );

export const resolveGameReport = (id: number) =>
  adminCall("/api/admin/v1/reports/resolve", { id });
