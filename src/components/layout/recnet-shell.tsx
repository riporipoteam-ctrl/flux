"use client";

/**
 * RecNet-style global shell for Flux social (slice 1, 2027-01-02).
 * Structure matches rec.net / recroom.network: black top nav, logo left,
 * Shop + Creator Hub bold links, search modal, Login/avatar, solid
 * Download pill, gear menu, floating + create, footer, mobile bottom nav.
 * Every element is wired to the real Flux services — no mock data.
 * Branding swap only: exact Flux Rec snow logo in the nav.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Bookmark,
  CalendarDays,
  Compass,
  DoorOpen,
  Download,
  Home,
  LayoutDashboard,
  LogIn,
  LogOut,
  Megaphone,
  Menu,
  MessageCircle,
  Plus,
  Rocket,
  Search,
  ShoppingCart,
  Settings,
  User,
  UserPlus,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { useTheme } from "@/contexts/theme-context";
import { updateUserProfile } from "@/services/users";
import type { ThemeMode } from "@/types";
import { UserAvatar } from "@/components/shared/user-avatar";
import { SafeImg } from "@/components/shared/safe-img";
import { FluxRecLogo } from "@/components/recnet/flux-rec-logo";
import { profilePath, roomPath } from "@/lib/routes";
import { searchFluxWithStatus, type FluxSearchResult } from "@/services/flux-search";
import { fetchFluxRecRooms, type FluxRecRoom } from "@/data/flux-rec-rooms";
import { getEvents, type FluxEvent } from "@/services/events";
import { eventPath } from "@/lib/routes";

type SearchTab = "people" | "rooms" | "events" | "posts";

const SEARCH_TABS: { id: SearchTab; label: string }[] = [
  { id: "people", label: "People" },
  { id: "rooms", label: "Rooms" },
  { id: "events", label: "Events" },
  { id: "posts", label: "Posts" },
];

const BACKGROUNDS: { id: Extract<ThemeMode, "light" | "dim" | "dark">; label: string }[] = [
  { id: "light", label: "Light" },
  { id: "dim", label: "Dim" },
  { id: "dark", label: "Lights out" },
];

export function RecNetShell({ children }: { children: React.ReactNode }) {
  const { user, profile, signOut, refreshProfile } = useAuth();
  const { theme, resolved, setTheme } = useTheme();

  const pickBackground = (next: ThemeMode) => {
    setTheme(next);
    if (user) {
      void updateUserProfile(user.uid, { settings: { theme: next } })
        .then(() => refreshProfile())
        .catch(() => {
          /* the local choice still stands */
        });
    }
  };
  const pathname = usePathname() || "";
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);
  const [menu, setMenu] = useState<"gear" | "avatar" | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [fabHidden, setFabHidden] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSearchOpen(false);
        setMenu(null);
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Drawer: lock page scroll while open, close on navigation.
  useEffect(() => {
    if (!drawerOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [drawerOpen]);
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // Floating + hides while scrolling down so it never covers post
  // actions; it returns on scroll up or near the top.
  useEffect(() => {
    let lastY = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        if (y > 240 && y > lastY + 2) setFabHidden(true);
        else if (y < lastY - 2 || y <= 240) setFabHidden(false);
        lastY = y;
        ticking = false;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const signedIn = Boolean(user && profile?.username);
  // Messages is a full-page inbox: no create FAB over the composer,
  // no footer under the thread, no main padding eating its height.
  const isMessages = pathname === "/messages" || pathname.startsWith("/messages/");

  return (
    <div className={`rn-shell${isMessages ? " rn-shell--messages" : ""}`}>
      <a href="#main-content" className="flux-skip-link">
        Skip to content
      </a>
      <header className="rn-topnav">
        <div className="rn-topnav-inner">
          <button
            type="button"
            className="rn-hamburger"
            aria-label={drawerOpen ? "Close menu" : "Open menu"}
            aria-expanded={drawerOpen}
            aria-controls="rn-drawer"
            aria-haspopup="dialog"
            onClick={() => setDrawerOpen((open) => !open)}
          >
            <Menu size={24} />
          </button>
          <Link href="/home" className="rn-logo" aria-label="Flux Rec home">
            <FluxRecLogo size={54} />
          </Link>
          <nav className="rn-topnav-links" aria-label="Primary">
            <Link href="/shop" className={pathname.startsWith("/shop") ? "is-active" : ""}>
              Shop
            </Link>
            <Link
              href="/creators"
              className={pathname.startsWith("/creator") ? "is-active" : ""}
            >
              Creator Hub
            </Link>
          </nav>
          <div className="rn-topnav-right">
            <button
              type="button"
              className="rn-icon-btn"
              aria-label="Search Flux"
              onClick={() => setSearchOpen(true)}
            >
              <Search size={22} />
            </button>
            {signedIn ? (
              <>
                <Link href="/notifications" className="rn-icon-btn" aria-label="Notifications">
                  <Bell size={22} />
                </Link>
                <Link href="/messages" className="rn-icon-btn rn-hide-mobile" aria-label="Messages">
                  <MessageCircle size={22} />
                </Link>
                <div className="rn-menu-wrap">
                  <button
                    type="button"
                    className="rn-avatar-btn"
                    aria-label="Account menu"
                    aria-haspopup="menu"
                    aria-expanded={menu === "avatar"}
                    onClick={() => setMenu(menu === "avatar" ? null : "avatar")}
                  >
                    <UserAvatar user={profile!} size="sm" clickable={false} />
                  </button>
                  {menu === "avatar" ? (
                    <div className="rn-menu" role="menu">
                      <Link href={profilePath(profile!.username)} onClick={() => setMenu(null)}>
                        <User size={17} /> @{profile!.username}
                      </Link>
                      <Link href="/bookmarks" onClick={() => setMenu(null)}>
                        <Bookmark size={17} /> Bookmarks
                      </Link>
                      <Link href="/clubs" onClick={() => setMenu(null)}>
                        <Users size={17} /> Clubs
                      </Link>
                      <Link href="/settings" onClick={() => setMenu(null)}>
                        <Settings size={17} /> Settings
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setMenu(null);
                          void signOut().then(() => router.replace("/login"));
                        }}
                      >
                        <LogOut size={17} /> Sign out
                      </button>
                    </div>
                  ) : null}
                </div>
              </>
            ) : (
              <Link href="/login" className="rn-login-pill">
                Login
              </Link>
            )}
            <Link href="/download/" className="rn-download-pill" aria-label="Download Flux Rec">
              <Download size={20} /> <span>Download</span>
            </Link>
            {/* Gear: desktop only; on phone Settings lives in the drawer. */}
            <div className="rn-menu-wrap rn-gear-wrap">
              <button
                type="button"
                className="rn-icon-btn"
                aria-label="Settings and support"
                aria-haspopup="menu"
                aria-expanded={menu === "gear"}
                onClick={() => setMenu(menu === "gear" ? null : "gear")}
              >
                <Settings size={22} />
              </button>
              {menu === "gear" ? (
                <div className="rn-menu" role="menu">
                  <div className="rn-menu-theme">
                    <p>Background</p>
                    <div className="rn-menu-theme-row" role="group" aria-label="Background">
                      {BACKGROUNDS.map((background) => {
                        const selected =
                          theme === background.id ||
                          (theme === "system" && resolved === background.id);
                        return (
                          <button
                            key={background.id}
                            type="button"
                            aria-pressed={selected}
                            className={selected ? "is-active" : ""}
                            onClick={() => pickBackground(background.id)}
                          >
                            {background.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <Link href="/settings/display" onClick={() => setMenu(null)}>
                    Display
                  </Link>
                  <Link href="/support" onClick={() => setMenu(null)}>
                    Support
                  </Link>
                  <Link href="/moderators" onClick={() => setMenu(null)}>
                    Moderators
                  </Link>
                  <Link href="/radio" onClick={() => setMenu(null)}>
                    Radio
                  </Link>
                </div>
              ) : null}
            </div>
          </div>
        </div>
        <div className="rn-topstrip" aria-hidden="true" />
      </header>

      <main className="rn-main" id="main-content" tabIndex={-1}>
        {children}
      </main>

      {isMessages ? null : (
      <footer className="rn-footer">
        <Link href="/home" aria-label="Flux Rec home"><FluxRecLogo size={34} /></Link>
        <Link href="/download/">Download Flux Rec</Link>
        <Link href="/creators">Creators</Link>
        <Link href="/moderators">Moderators</Link>
        <Link href="/radio">Radio</Link>
        <a href="https://discord.gg/VaRBcQMbB" target="_blank" rel="noopener noreferrer">
          Discord
        </a>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/support">Support</Link>
      </footer>
      )}

      {signedIn && !isMessages ? (
        <Link
          href="/create"
          className={`rn-create-fab${fabHidden ? " is-hidden" : ""}`}
          aria-label="Create post"
          aria-hidden={fabHidden || undefined}
          tabIndex={fabHidden ? -1 : undefined}
        >
          <Plus size={28} />
        </Link>
      ) : null}

      {drawerOpen ? (
        <MobileDrawer
          pathname={pathname}
          signedIn={signedIn}
          profile={profile}
          onClose={() => setDrawerOpen(false)}
          onSearch={() => {
            setDrawerOpen(false);
            setSearchOpen(true);
          }}
          onSignOut={() => {
            setDrawerOpen(false);
            void signOut().then(() => router.replace("/login"));
          }}
        />
      ) : null}

      <nav className="rn-bottomnav" aria-label="Mobile">
        <Link href="/shop" className={pathname.startsWith("/shop") ? "is-active" : ""}>
          <ShoppingCart size={24} />
          <span>Shop</span>
        </Link>
        <Link href="/home" className={pathname.startsWith("/home") ? "is-active" : ""}>
          <Home size={24} />
          <span>Home</span>
        </Link>
        <Link href="/creators" className={pathname.startsWith("/creator") ? "is-active" : ""}>
          <Rocket size={24} />
          <span>Creator Hub</span>
        </Link>
      </nav>

      {searchOpen ? <SearchModal onClose={() => setSearchOpen(false)} /> : null}
    </div>
  );
}

type DrawerItem = { label: string; href: string; icon: LucideIcon; match?: string };

/**
 * Sidebar drawer (Lane H phone, Lane A desktop+phone): the hamburger
 * left of the logo in the top nav opens the full rec.net-style
 * navigation on every screen size. Slide-in from the left, overlay
 * tap, Esc and the close button all dismiss it. Signed-out variant
 * leads with Login / Sign up and keeps the public pages reachable.
 */
function MobileDrawer({
  pathname,
  signedIn,
  profile,
  onClose,
  onSearch,
  onSignOut,
}: {
  pathname: string;
  signedIn: boolean;
  profile: ReturnType<typeof useAuth>["profile"];
  onClose: () => void;
  onSearch: () => void;
  onSignOut: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const isAdmin = Boolean(profile?.isAdmin || profile?.isOwner);
  const items: DrawerItem[] = signedIn
    ? [
        { label: "Home", href: "/home", icon: Home },
        { label: "Explore", href: "/explore", icon: Compass },
        { label: "Notifications", href: "/notifications", icon: Bell },
        { label: "Messages", href: "/messages", icon: MessageCircle },
        {
          label: "Profile",
          href: profilePath(profile!.username),
          icon: User,
          match: profilePath(profile!.username),
        },
        { label: "Rooms", href: "/rooms", icon: DoorOpen },
        { label: "Events", href: "/events", icon: CalendarDays },
        { label: "News", href: "/news", icon: Megaphone },
        { label: "Clubs", href: "/clubs", icon: Users },
        { label: "Shop", href: "/shop", icon: ShoppingCart },
        { label: "Creator Hub", href: "/creators", icon: Rocket, match: "/creator" },
        { label: "Settings", href: "/settings", icon: Settings },
        ...(isAdmin
          ? [{ label: "Admin", href: "/admin", icon: LayoutDashboard } as DrawerItem]
          : []),
        { label: "Download", href: "/download/", icon: Download },
      ]
    : [
        { label: "Home", href: "/home", icon: Home },
        { label: "Explore", href: "/explore", icon: Compass },
        { label: "Rooms", href: "/rooms", icon: DoorOpen },
        { label: "Events", href: "/events", icon: CalendarDays },
        { label: "News", href: "/news", icon: Megaphone },
        { label: "Clubs", href: "/clubs", icon: Users },
        { label: "Shop", href: "/shop", icon: ShoppingCart },
        { label: "Creator Hub", href: "/creators", icon: Rocket, match: "/creator" },
        { label: "Download", href: "/download/", icon: Download },
      ];

  const isActive = (item: DrawerItem) => {
    const match = (item.match || item.href).replace(/\/+$/, "");
    return pathname === match || pathname.startsWith(`${match}/`);
  };

  return (
    <>
      <button
        type="button"
        className="rn-drawer-overlay"
        aria-label="Close menu"
        onClick={onClose}
      />
      <aside id="rn-drawer" className="rn-drawer" role="dialog" aria-modal="true" aria-label="Menu">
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

        {signedIn && profile ? (
          <Link
            href={profilePath(profile.username)}
            className="rn-drawer-identity"
            onClick={onClose}
          >
            <UserAvatar user={profile} size="md" clickable={false} />
            <span>
              <b>{profile.displayName || profile.username}</b>
              <small>@{profile.username}</small>
            </span>
          </Link>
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

        <nav className="rn-drawer-nav" aria-label="All pages">
          {items.slice(0, 2).map((item) => (
            <DrawerLink key={item.label} item={item} active={isActive(item)} onClose={onClose} />
          ))}
          <button type="button" onClick={onSearch}>
            <Search size={22} aria-hidden="true" /> Search
          </button>
          {items.slice(2).map((item) => (
            <DrawerLink key={item.label} item={item} active={isActive(item)} onClose={onClose} />
          ))}
          {signedIn ? (
            <>
              <hr className="rn-drawer-divider" />
              <button type="button" className="rn-drawer-signout" onClick={onSignOut}>
                <LogOut size={22} aria-hidden="true" /> Sign out
              </button>
            </>
          ) : null}
        </nav>
      </aside>
    </>
  );
}

function DrawerLink({
  item,
  active,
  onClose,
}: {
  item: DrawerItem;
  active: boolean;
  onClose: () => void;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      className={active ? "is-active" : ""}
      aria-current={active ? "page" : undefined}
      onClick={onClose}
    >
      <Icon size={22} aria-hidden="true" /> {item.label}
    </Link>
  );
}

function SearchModal({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [tab, setTab] = useState<SearchTab>("people");
  const [query, setQuery] = useState("");
  const [peoplePosts, setPeoplePosts] = useState<FluxSearchResult[]>([]);
  const [rooms, setRooms] = useState<FluxRecRoom[]>([]);
  const [events, setEvents] = useState<FluxEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef(0);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const run = useCallback(async (q: string, activeTab: SearchTab) => {
    const clean = q.trim();
    requestRef.current += 1;
    const id = requestRef.current;
    if (clean.length < 2) {
      setPeoplePosts([]);
      setRooms([]);
      setEvents([]);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      if (activeTab === "people" || activeTab === "posts") {
        const outcome = await searchFluxWithStatus(clean, {
          kinds: activeTab === "people" ? ["person"] : ["post"],
          max: 20,
        });
        if (id === requestRef.current) {
          setPeoplePosts(outcome.results);
          // Empty + game backend unreachable is "unknown", not "no match".
          if (
            activeTab === "people" &&
            outcome.results.length === 0 &&
            !outcome.gameReachable
          ) {
            setError(
              "Couldn't reach Flux Rec accounts right now. Check your connection and try again."
            );
          }
        }
      } else if (activeTab === "rooms") {
        const all = (await fetchFluxRecRooms()) || [];
        const needle = clean.toLowerCase().replace(/^\^/, "");
        if (id === requestRef.current)
          setRooms(
            all
              .filter(
                (r) =>
                  r.name.toLowerCase().includes(needle) ||
                  (r.creatorName || "").toLowerCase().includes(needle) ||
                  r.tags.some((t) => t.toLowerCase().includes(needle)),
              )
              .slice(0, 20),
          );
      } else {
        const all = await getEvents(40);
        const needle = clean.toLowerCase();
        if (id === requestRef.current)
          setEvents(
            all
              .filter(
                (e) =>
                  e.title.toLowerCase().includes(needle) ||
                  e.description.toLowerCase().includes(needle) ||
                  (e.host?.username || "").toLowerCase().includes(needle),
              )
              .slice(0, 20),
          );
      }
    } catch {
      if (id === requestRef.current) {
        setPeoplePosts([]);
        setRooms([]);
        setEvents([]);
        setError("Search couldn't load right now. Try again in a moment.");
      }
    } finally {
      if (id === requestRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void run(query, tab), 180);
    return () => clearTimeout(t);
  }, [query, tab, run]);

  const hrefs: string[] =
    tab === "rooms"
      ? rooms.map((room) => roomPath(room.name))
      : tab === "events"
        ? events.map((event) => eventPath(event.id))
        : peoplePosts.map((result) => result.href);

  // Fresh query/tab/results: highlight the first row so Enter always has
  // a target, and keep the highlight inside the list as it shrinks.
  useEffect(() => {
    setActiveIndex(hrefs.length > 0 && !loading ? 0 : -1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, tab, loading, hrefs.length]);

  useEffect(() => {
    if (activeIndex < 0) return;
    document
      .getElementById(`rn-search-option-${activeIndex}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const openActive = useCallback(() => {
    const href = hrefs[activeIndex] ?? hrefs[0];
    if (!href) return;
    onClose();
    router.push(href);
  }, [hrefs, activeIndex, onClose, router]);

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (hrefs.length === 0) return;
      e.preventDefault();
      const delta = e.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((current) => {
        const next = current < 0 ? (delta > 0 ? 0 : hrefs.length - 1) : current + delta;
        return (next + hrefs.length) % hrefs.length;
      });
    } else if (e.key === "Home" && hrefs.length > 0) {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === "End" && hrefs.length > 0) {
      e.preventDefault();
      setActiveIndex(hrefs.length - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      openActive();
    }
  };

  const empty =
    !loading &&
    !error &&
    query.trim().length >= 2 &&
    hrefs.length === 0;

  const rowProps = (index: number) => ({
    id: `rn-search-option-${index}`,
    role: "option" as const,
    "aria-selected": index === activeIndex,
    className: `rn-search-row${index === activeIndex ? " is-active" : ""}`,
    onMouseEnter: () => setActiveIndex(index),
    onClick: onClose,
  });

  return (
    <div className="rn-search-backdrop" role="dialog" aria-modal="true" aria-label="Search Flux">
      <button type="button" className="rn-search-scrim" aria-label="Close search" onClick={onClose} />
      <div className="rn-search-modal">
        <div className="rn-search-head">
          <Search size={22} aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="Search people, rooms, events, posts…"
            aria-label="Search query"
            role="combobox"
            aria-expanded={hrefs.length > 0}
            aria-controls="rn-search-listbox"
            aria-activedescendant={
              activeIndex >= 0 ? `rn-search-option-${activeIndex}` : undefined
            }
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
          />
          {query ? (
            <button
              type="button"
              className="rn-icon-btn"
              aria-label="Clear search"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
            >
              <X size={20} />
            </button>
          ) : null}
          <button type="button" className="rn-search-esc" aria-label="Close search" onClick={onClose}>
            Esc
          </button>
        </div>
        <div className="rn-search-tabs" role="tablist" aria-label="Search type">
          {SEARCH_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={tab === t.id ? "is-active" : ""}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div
          className="rn-search-results"
          id="rn-search-listbox"
          role="listbox"
          aria-label={`${tab} results`}
          aria-busy={loading}
        >
          {loading ? (
            <div className="rn-search-skeletons" role="status" aria-label="Searching">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="rn-search-skeleton" aria-hidden="true">
                  <span className="rn-search-skel-avatar" />
                  <span className="rn-search-skel-lines">
                    <span />
                    <span />
                  </span>
                </div>
              ))}
              <p className="rn-search-note">Searching…</p>
            </div>
          ) : query.trim().length < 2 ? (
            <p className="rn-search-note">
              Type at least 2 characters to search Flux. People search
              matches usernames from the start.
            </p>
          ) : error ? (
            <p className="rn-search-note rn-search-error" role="alert">{error}</p>
          ) : empty ? (
            <p className="rn-search-note">
              No {tab} match “{query.trim()}”.
              {tab === "people"
                ? " People match by username from the start, or by display name on Flux social."
                : ""}
            </p>
          ) : tab === "rooms" ? (
            rooms.map((room, index) => (
              <Link key={room.id} href={roomPath(room.name)} {...rowProps(index)}>
                {room.imageUrl ? (
                  <SafeImg src={room.imageUrl} alt="" className="rn-search-thumb" />
                ) : (
                  <span className="rn-search-thumb rn-search-thumb-empty" />
                )}
                <span>
                  <b className="rn-room-name">^{room.name}</b>
                  <small>
                    {room.creatorName ? `@${room.creatorName} · ` : ""}
                    {room.visits.toLocaleString()} visits · {room.cheers.toLocaleString()} cheers
                  </small>
                  {room.description ? (
                    <small className="rn-search-desc">{room.description}</small>
                  ) : null}
                </span>
              </Link>
            ))
          ) : tab === "events" ? (
            events.map((event, index) => (
              <Link key={event.id} href={eventPath(event.id)} {...rowProps(index)}>
                {event.coverUrl ? (
                  <SafeImg src={event.coverUrl} alt="" className="rn-search-thumb" />
                ) : (
                  <span className="rn-search-thumb rn-search-thumb-empty" />
                )}
                <span>
                  <b>{event.title}</b>
                  <small>
                    {event.host?.username ? `@${event.host.username} · ` : ""}
                    {event.attendeeCount} attending
                  </small>
                </span>
              </Link>
            ))
          ) : (
            peoplePosts.map((result, index) => (
              <Link key={result.id} href={result.href} {...rowProps(index)}>
                {result.imageUrl ? (
                  <SafeImg src={result.imageUrl} alt="" className="rn-search-avatar" />
                ) : (
                  <span className="rn-search-avatar rn-search-thumb-empty rn-search-initial" aria-hidden="true">
                    {(result.title || "?").trim().charAt(0).toUpperCase()}
                  </span>
                )}
                <span>
                  <b>{result.title}</b>
                  <small>
                    {result.subtitle}
                    {result.meta ? ` · ${result.meta}` : ""}
                  </small>
                  {result.description ? <small className="rn-search-desc">{result.description}</small> : null}
                </span>
              </Link>
            ))
          )}
        </div>
        <div className="rn-search-foot" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
          <span><kbd>Enter</kbd> open</span>
          <span><kbd>Esc</kbd> close</span>
        </div>
      </div>
    </div>
  );
}
