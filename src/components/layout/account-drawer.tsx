"use client";

/**
 * THE rec.net account sidebar / drawer (Lane J, 2027-01-02) — one
 * implementation for every surface:
 *  - desktop internal pages: vertical sidebar (identity header, section
 *    nav rows, active Flux blue, sign out) via SectionSidebarLayout;
 *  - phone: slide-in drawer with the same identity + sections.
 * The phone lane's top-nav hamburger should render <AccountDrawer>
 * instead of its own inline drawer so there is exactly one menu.
 * Class contract matches the phone lane (rn-drawer*).
 */

import { useEffect, useRef } from "react";
import Link from "next/link";
import {
  Activity,
  Bell,
  Bookmark,
  Compass,
  Crown,
  Download,
  Gift,
  Home,
  LayoutDashboard,
  List,
  LogIn,
  LogOut,
  Mail,
  PenSquare,
  Rocket,
  Search,
  Settings,
  ShoppingCart,
  Sticker,
  Trophy,
  User,
  UserPlus,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { UserAvatar } from "@/components/shared/user-avatar";
import { FluxRecLogo } from "@/components/recnet/flux-rec-logo";
import { profilePath } from "@/lib/routes";

export type AccountNavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Active-match prefix when it differs from href. */
  match?: string;
  tab?: string;
};
export type AccountNavSection = { title: string; items: AccountNavItem[] };

/** Signed-in "You" menu — replaces the old chip grid. */
export function accountSections(username: string | null, isAdmin: boolean): AccountNavSection[] {
  if (!username) {
    return [
      {
        title: "Flux Rec",
        items: [
          { label: "Home", href: "/home", icon: Home },
          { label: "Explore", href: "/explore", icon: Compass },
          { label: "Shop", href: "/shop", icon: ShoppingCart },
          { label: "Creator Hub", href: "/creators", icon: Rocket, match: "/creator" },
          { label: "Download", href: "/download/", icon: Download },
        ],
      },
    ];
  }
  return [
    {
      title: "You",
      items: [
        { label: "Profile", href: profilePath(username), icon: User, match: profilePath(username) },
        { label: "Notifications", href: "/notifications", icon: Bell },
        { label: "Messages", href: "/messages", icon: Mail },
        { label: "Activity", href: "/activity", icon: Activity },
        { label: "Bookmarks", href: "/bookmarks", icon: Bookmark },
        { label: "Lists", href: "/lists", icon: List },
      ],
    },
    {
      title: "Discover",
      items: [
        { label: "Home", href: "/home", icon: Home },
        { label: "Explore", href: "/explore", icon: Compass },
        { label: "Clubs", href: "/clubs", icon: Users },
        { label: "Shop", href: "/shop", icon: ShoppingCart },
        { label: "Creator Hub", href: "/creators", icon: Rocket, match: "/creator" },
        { label: "Create", href: "/create", icon: PenSquare },
      ],
    },
    {
      title: "Account",
      items: [
        { label: "Gifts", href: "/gifts", icon: Gift },
        { label: "Rewards", href: "/rewards", icon: Trophy },
        { label: "Stickers", href: "/stickers", icon: Sticker },
        { label: "Premium", href: "/premium", icon: Crown },
        { label: "Settings", href: "/settings", icon: Settings },
        ...(isAdmin
          ? [{ label: "Admin", href: "/admin", icon: LayoutDashboard } as AccountNavItem]
          : []),
        { label: "Download", href: "/download/", icon: Download },
      ],
    },
  ];
}

export function isAccountItemActive(pathname: string, item: AccountNavItem): boolean {
  const match = (item.match || item.href.split("?")[0]).replace(/\/+$/, "") || "/";
  const path = pathname.replace(/\/+$/, "") || "/";
  return path === match || path.startsWith(`${match}/`);
}

export function AccountIdentity({
  onNavigate,
  compact,
}: {
  onNavigate?: () => void;
  compact?: boolean;
}) {
  const { profile } = useAuth();
  if (!profile?.username) return null;
  return (
    <Link
      href={profilePath(profile.username)}
      className={`rn-drawer-identity${compact ? " is-compact" : ""}`}
      onClick={onNavigate}
    >
      <UserAvatar user={profile} size={compact ? "sm" : "md"} clickable={false} />
      <span>
        <b>{profile.displayName || profile.username}</b>
        <small>@{profile.username}</small>
      </span>
    </Link>
  );
}

export function AccountNavSections({
  sections,
  pathname,
  activeTab,
  onNavigate,
  onSearch,
  onSignOut,
}: {
  sections: AccountNavSection[];
  pathname: string;
  activeTab?: string;
  onNavigate?: () => void;
  onSearch?: () => void;
  onSignOut?: () => void;
}) {
  return (
    <nav className="rn-drawer-nav" aria-label="Account menu">
      {sections.map((section, sectionIndex) => (
        <div key={section.title} className="rn-drawer-section">
          <p className="rn-drawer-section-title">{section.title}</p>
          {section.items.map((item) => {
            const active = item.tab
              ? pathname.replace(/\/+$/, "") === "/admin" && activeTab === item.tab
              : isAccountItemActive(pathname, item);
            const Icon = item.icon;
            return (
              <Link
                key={item.href + item.label}
                href={item.href}
                className={active ? "is-active" : ""}
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  if (item.tab) {
                    window.dispatchEvent(
                      new CustomEvent("flux-admin-tab", { detail: item.tab }),
                    );
                  }
                  onNavigate?.();
                }}
              >
                <Icon size={22} aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
          {sectionIndex === 0 && onSearch ? (
            <button type="button" onClick={onSearch}>
              <Search size={22} aria-hidden="true" />
              <span>Search</span>
            </button>
          ) : null}
        </div>
      ))}
      {onSignOut ? (
        <>
          <hr className="rn-drawer-divider" />
          <button type="button" className="rn-drawer-signout" onClick={onSignOut}>
            <LogOut size={22} aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </>
      ) : null}
    </nav>
  );
}

/**
 * Phone drawer. Same props shape the phone lane built for its inline
 * drawer, so the shell hamburger can swap to this without other changes.
 */
export function AccountDrawer({
  pathname,
  signedIn,
  onClose,
  onSearch,
  onSignOut,
  sections,
}: {
  pathname: string;
  signedIn: boolean;
  onClose: () => void;
  onSearch?: () => void;
  onSignOut?: () => void;
  /** Override nav (e.g. admin/settings sections); defaults to account menu. */
  sections?: AccountNavSection[];
}) {
  const { profile } = useAuth();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const navSections =
    sections ??
    accountSections(
      signedIn ? profile?.username ?? null : null,
      Boolean(profile?.isAdmin || profile?.isOwner),
    );

  return (
    <>
      <button
        type="button"
        className="rn-drawer-overlay"
        aria-label="Close menu"
        onClick={onClose}
      />
      <aside id="rn-drawer" className="rn-drawer" aria-label="Menu">
        <div className="rn-drawer-head">
          <Link href="/home" aria-label="Flux Rec home" onClick={onClose}>
            <FluxRecLogo size={40} />
          </Link>
          <button
            ref={closeRef}
            type="button"
            className="rn-drawer-close"
            aria-label="Close menu"
            onClick={onClose}
          >
            <X size={24} />
          </button>
        </div>

        {signedIn && profile?.username ? (
          <AccountIdentity onNavigate={onClose} />
        ) : (
          <div className="rn-drawer-auth">
            <Link href="/login" className="is-primary" onClick={onClose}>
              <LogIn size={18} /> Login
            </Link>
            <Link href="/signup" className="is-outline" onClick={onClose}>
              <UserPlus size={18} /> Sign up
            </Link>
          </div>
        )}

        <AccountNavSections
          sections={navSections}
          pathname={pathname}
          onNavigate={onClose}
          onSearch={
            onSearch
              ? () => {
                  onClose();
                  onSearch();
                }
              : undefined
          }
          onSignOut={
            signedIn && onSignOut
              ? () => {
                  onClose();
                  onSignOut();
                }
              : undefined
          }
        />
      </aside>
    </>
  );
}
