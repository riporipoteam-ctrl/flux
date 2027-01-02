"use client";

/**
 * Rec.net internal sidebar (Lane C) + Lane J account menu: desktop gets
 * a proper vertical sidebar (avatar+name header, section nav rows,
 * active Flux blue, sign out); phone gets a slim identity bar whose
 * Menu button opens the shared AccountDrawer — the old chip grid is
 * gone. /messages is NOT wrapped here: it is a full page of its own.
 */

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  BadgeCheck,
  Bell,
  Bot,
  CircleHelp,
  Coins,
  Crown,
  Eye,
  FileWarning,
  Gamepad2,
  LayoutDashboard,
  Mail,
  Menu,
  MessageSquareWarning,
  Music,
  Palette,
  ScrollText,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Trophy,
  User,
  UserCheck,
  Users,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import {
  AccountDrawer,
  AccountIdentity,
  AccountNavSections,
  accountSections,
  type AccountNavSection,
} from "@/components/layout/account-drawer";

const ADMIN: AccountNavSection = {
  title: "Admin",
  items: [
    { label: "Overview", href: "/admin/?tab=overview", icon: LayoutDashboard, tab: "overview" },
    { label: "Flux Rec game", href: "/admin/?tab=fluxrec", icon: Gamepad2, tab: "fluxrec" },
    { label: "New accounts", href: "/admin/?tab=newaccounts", icon: UserCheck, tab: "newaccounts" },
    { label: "Users", href: "/admin/?tab=users", icon: Users, tab: "users" },
    { label: "Reports", href: "/admin/?tab=reports", icon: FileWarning, tab: "reports" },
    { label: "Content", href: "/admin/?tab=content", icon: Eye, tab: "content" },
    { label: "Audit logs", href: "/admin/?tab=logs", icon: MessageSquareWarning, tab: "logs" },
    { label: "Moderator menu", href: "/mod", icon: Shield },
    { label: "Settings", href: "/settings", icon: Settings },
  ],
};

const MOD: AccountNavSection = {
  title: "Moderation",
  items: [
    { label: "Moderator menu", href: "/mod", icon: ShieldCheck },
    { label: "Admin", href: "/admin", icon: LayoutDashboard },
    { label: "Moderators", href: "/moderators", icon: Users },
    { label: "Reporting", href: "/reporting", icon: FileWarning },
    { label: "Code of conduct", href: "/code-of-conduct", icon: ScrollText },
  ],
};

const SETTINGS: AccountNavSection = {
  title: "Settings",
  items: [
    { label: "Overview", href: "/settings", icon: Settings },
    { label: "Edit profile", href: "/settings/profile", icon: User },
    { label: "Accounts", href: "/settings/accounts", icon: BadgeCheck },
    { label: "Display", href: "/settings/display", icon: Palette },
    { label: "Notifications", href: "/notifications", icon: Bell },
    { label: "Premium", href: "/premium", icon: Crown },
    { label: "Help", href: "/help", icon: CircleHelp },
  ],
};

const STUDIO: AccountNavSection = {
  title: "Studio",
  items: [
    { label: "Studio", href: "/studio", icon: Sparkles },
    { label: "Music", href: "/studio/music", icon: Music },
    { label: "AskAI", href: "/ask-ai", icon: Bot },
    { label: "Agents", href: "/ask-ai/agents", icon: Bot },
    { label: "Creator Hub", href: "/creators", icon: BadgeCheck },
  ],
};

const HELP: AccountNavSection = {
  title: "Help",
  items: [
    { label: "Help", href: "/help", icon: CircleHelp },
    { label: "Support", href: "/support", icon: Mail },
    { label: "Reporting", href: "/reporting", icon: FileWarning },
    { label: "Report", href: "/report", icon: Shield },
    { label: "Code of conduct", href: "/code-of-conduct", icon: ScrollText },
    { label: "Appeal", href: "/appeal", icon: ScrollText },
  ],
};

const GAMES: AccountNavSection = {
  title: "Games",
  items: [
    { label: "Games", href: "/games", icon: Gamepad2 },
    { label: "Arcade", href: "/games/arcade", icon: Trophy },
    { label: "Flux Rec", href: "/flux-rec", icon: Sparkles },
    { label: "Licenses", href: "/games/licenses", icon: ScrollText },
    { label: "Coins", href: "/gifts", icon: Coins },
  ],
};

type SectionKind = "you" | "admin" | "mod" | "settings" | "studio" | "help" | "games";

function sectionKindForPath(pathname: string): SectionKind | null {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (p === "/admin") return "admin";
  if (p === "/mod") return "mod";
  if (p.startsWith("/settings")) return "settings";
  if (p === "/studio/music") return "studio";
  if (["/help", "/support", "/reporting", "/report", "/code-of-conduct", "/conduct", "/appeal"].includes(p)) return "help";
  if (["/games", "/games/licenses", "/flux-rec"].includes(p)) return "games";
  // NOTE: /messages deliberately absent — full-page inbox, no sidebar.
  if (
    ["/explore", "/notifications", "/messages", "/activity", "/clubs", "/club", "/groups", "/group", "/lists", "/bookmarks", "/create", "/gifts", "/rewards", "/stickers", "/premium"].includes(p)
  )
    return "you";
  return null;
}

const KIND_SECTION: Record<Exclude<SectionKind, "you">, AccountNavSection> = {
  admin: ADMIN,
  mod: MOD,
  settings: SETTINGS,
  studio: STUDIO,
  help: HELP,
  games: GAMES,
};

export function SectionSidebarLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const { user, profile, signOut } = useAuth();
  const kind = sectionKindForPath(pathname);
  const [adminTab, setAdminTab] = useState<string>("overview");
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const read = () =>
      setAdminTab(new URLSearchParams(window.location.search).get("tab") || "overview");
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [pathname]);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  if (!kind) return <>{children}</>;

  const signedIn = Boolean(user && profile?.username);
  const account = accountSections(
    signedIn ? profile!.username : null,
    Boolean(profile?.isAdmin || profile?.isOwner),
  );
  const sections: AccountNavSection[] =
    kind === "you" ? account : [KIND_SECTION[kind], ...account];
  const title = kind === "you" ? "You" : KIND_SECTION[kind].title;
  const doSignOut = () => {
    void signOut().then(() => router.replace("/login"));
  };

  return (
    <div className="rn-section">
      <aside className="rn-side" aria-label={title}>
        {/* Desktop: identity header + vertical section nav + sign out. */}
        <div className="rn-side-desktop">
          {signedIn ? <AccountIdentity /> : <p className="rn-side-title">{title}</p>}
          <AccountNavSections
            sections={sections}
            pathname={pathname}
            activeTab={adminTab}
            onSignOut={signedIn ? doSignOut : undefined}
          />
        </div>
        {/* Phone: slim identity bar; Menu opens the shared drawer. */}
        <div className="rn-side-phonebar">
          {signedIn ? (
            <AccountIdentity compact />
          ) : (
            <span className="rn-side-phonebar-title">{title}</span>
          )}
          <button
            type="button"
            className="rn-side-menu-btn"
            aria-label="Open menu"
            aria-haspopup="dialog"
            aria-expanded={drawerOpen}
            aria-controls="rn-drawer"
            onClick={() => setDrawerOpen(true)}
          >
            <Menu size={22} aria-hidden="true" />
            <span>Menu</span>
          </button>
        </div>
      </aside>
      <div className="rn-section-main rn-internal">{children}</div>
      {drawerOpen ? (
        <AccountDrawer
          pathname={pathname}
          signedIn={signedIn}
          sections={sections}
          onClose={() => setDrawerOpen(false)}
          onSignOut={doSignOut}
        />
      ) : null}
    </div>
  );
}
