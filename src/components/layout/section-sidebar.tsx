"use client";

/**
 * Rec.net-style left sidebar (215px, Noto Sans 16/600, 56px rows, active
 * Flux blue) for internal sections that lacked structure: admin, mod,
 * settings, studio music, and the signed-in list pages. Shop and Creator
 * Hub already ship their own measured sidebar and are not wrapped here.
 * On phone the sidebar becomes a horizontal scroll strip so every section
 * stays reachable (rec.net drops it; Flux keeps navigation).
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BadgeCheck,
  Bell,
  Bookmark,
  Bot,
  CircleHelp,
  Coins,
  Compass,
  Crown,
  Eye,
  FileWarning,
  Gamepad2,
  Gift,
  LayoutDashboard,
  List,
  Mail,
  MessageSquareWarning,
  Music,
  Palette,
  PenSquare,
  ScrollText,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Sticker,
  Trophy,
  User,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";

type Item = { label: string; href: string; icon: LucideIcon; tab?: string };
type Section = { title: string; items: Item[] };

const ADMIN: Section = {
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

const MOD: Section = {
  title: "Moderation",
  items: [
    { label: "Moderator menu", href: "/mod", icon: ShieldCheck },
    { label: "Admin", href: "/admin", icon: LayoutDashboard },
    { label: "Moderators", href: "/moderators", icon: Users },
    { label: "Reporting", href: "/reporting", icon: FileWarning },
    { label: "Code of conduct", href: "/code-of-conduct", icon: ScrollText },
  ],
};

const SETTINGS: Section = {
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

const YOU: Section = {
  title: "You",
  items: [
    { label: "Explore", href: "/explore", icon: Compass },
    { label: "Notifications", href: "/notifications", icon: Bell },
    { label: "Messages", href: "/messages", icon: Mail },
    { label: "Activity", href: "/activity", icon: Activity },
    { label: "Groups", href: "/groups", icon: Users },
    { label: "Lists", href: "/lists", icon: List },
    { label: "Bookmarks", href: "/bookmarks", icon: Bookmark },
    { label: "Create", href: "/create", icon: PenSquare },
    { label: "Gifts", href: "/gifts", icon: Gift },
    { label: "Rewards", href: "/rewards", icon: Trophy },
    { label: "Stickers", href: "/stickers", icon: Sticker },
    { label: "Premium", href: "/premium", icon: Crown },
    { label: "Settings", href: "/settings", icon: Settings },
  ],
};

const STUDIO: Section = {
  title: "Studio",
  items: [
    { label: "Studio", href: "/studio", icon: Sparkles },
    { label: "Music", href: "/studio/music", icon: Music },
    { label: "AskAI", href: "/ask-ai", icon: Bot },
    { label: "Agents", href: "/ask-ai/agents", icon: Bot },
    { label: "Creator Hub", href: "/creators", icon: BadgeCheck },
  ],
};

const HELP: Section = {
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

const GAMES: Section = {
  title: "Games",
  items: [
    { label: "Games", href: "/games", icon: Gamepad2 },
    { label: "Arcade", href: "/games/arcade", icon: Trophy },
    { label: "Flux Rec", href: "/flux-rec", icon: Sparkles },
    { label: "Licenses", href: "/games/licenses", icon: ScrollText },
    { label: "Coins", href: "/gifts", icon: Coins },
  ],
};

export function sectionForPath(pathname: string): Section | null {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (p === "/admin") return ADMIN;
  if (p === "/mod") return MOD;
  if (p.startsWith("/settings")) return SETTINGS;
  if (p === "/studio/music") return STUDIO;
  if (["/help", "/support", "/reporting", "/report", "/code-of-conduct", "/conduct", "/appeal"].includes(p)) return HELP;
  if (["/games", "/games/licenses", "/flux-rec"].includes(p)) return GAMES;
  if (
    ["/explore", "/notifications", "/messages", "/activity", "/groups", "/group", "/lists", "/bookmarks", "/create", "/gifts", "/rewards", "/stickers", "/premium"].includes(p)
  )
    return YOU;
  return null;
}

export function SectionSidebarLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const section = sectionForPath(pathname);
  const [adminTab, setAdminTab] = useState<string>("overview");

  useEffect(() => {
    const read = () =>
      setAdminTab(new URLSearchParams(window.location.search).get("tab") || "overview");
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [pathname]);

  if (!section) return <>{children}</>;
  const routePath = pathname.replace(/\/+$/, "") || "/";

  return (
    <div className="rn-section">
      <aside className="rn-side" aria-label={section.title}>
        <p className="rn-side-title">{section.title}</p>
        <nav className="rn-side-nav rn-section-nav">
          {section.items.map((item) => {
            const itemPath = item.href.split("?")[0].replace(/\/+$/, "") || "/";
            const active = item.tab
              ? routePath === "/admin" && adminTab === item.tab
              : routePath === itemPath;
            const Icon = item.icon;
            return (
              <Link
                key={item.href + item.label}
                href={item.href}
                className={active ? "is-active" : ""}
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  if (item.tab) {
                    setAdminTab(item.tab);
                    window.dispatchEvent(
                      new CustomEvent("flux-admin-tab", { detail: item.tab }),
                    );
                  }
                }}
              >
                <Icon size={20} aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>
      <div className="rn-section-main rn-internal">{children}</div>
    </div>
  );
}
