import { AiPauseNotice } from "./states";
import { AskLexi } from "./ask-lexi";
import { lexiSectionForPath, setLexiScreen } from "@/lib/ask-lexi";
import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  LayoutDashboard,
  Mic,
  Library,
  BookOpen,
  Sparkles,
  Languages,
  Layers,
  CalendarDays,
  GraduationCap,
  Settings,
  CircleHelp,
  Menu,
  X,
  Bell,
  LogOut,
  LogIn,
  TrendingUp,
  BookA,
  LifeBuoy,
  Network,
  Presentation,
  ClipboardList,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  AudioLines,
  LibraryBig,
  PencilLine,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LogoSymbol } from "./logo";
import { useProfile, useSignOut } from "@/hooks/use-student";
import { initials } from "@/lib/auth-helpers";
import {
  activeGroupId,
  isActivePath,
  navigationSections,
  type NavIcon,
  type NavLink,
} from "@/lib/navigation";

const icons: Record<NavIcon, LucideIcon> = {
  overview: LayoutDashboard,
  courses: BookOpen,
  calendar: CalendarDays,
  studio: AudioLines,
  live: Mic,
  lectures: Library,
  notes: Sparkles,
  recovery: LifeBuoy,
  slides: Presentation,
  library: LibraryBig,
  dictionary: BookA,
  vocabulary: Languages,
  practice: Layers,
  concept: Network,
  assignment: ClipboardList,
  exam: GraduationCap,
  lecturePractice: PencilLine,
  progress: TrendingUp,
  settings: Settings,
  help: CircleHelp,
};

const COLLAPSE_KEY = "lexi-sidebar-collapsed";

export function Brand() {
  return (
    <Link to="/" className="brand">
      <span className="brand-mark">
        <LogoSymbol />
      </span>
      <span className="brand-name">Lexi Bridge</span>
    </Link>
  );
}

export function Shell({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}) {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => {
    const active = activeGroupId(path);
    return new Set(active ? [active] : []);
  });
  const { user, profile, isLoading } = useProfile();
  const signOut = useSignOut();

  // The menu width is a display preference for this device only.
  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      /* storage unavailable: keep the default */
    }
  }, []);

  // Open the group of the page the student lands on, without closing the others.
  useEffect(() => {
    const active = activeGroupId(path);
    if (active) setOpenGroups((current) => (current.has(active) ? current : new Set(current).add(active)));
  }, [path]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Ask Lexi always knows which screen it is on; leaving a screen ends that screen's conversation.
  useEffect(() => {
    setLexiScreen(path, lexiSectionForPath(path, title));
  }, [path, title]);

  const setCollapsedPreference = (value: boolean) => {
    setCollapsed(value);
    try {
      window.localStorage.setItem(COLLAPSE_KEY, value ? "1" : "0");
    } catch {
      /* ignore */
    }
  };

  const toggleGroup = (id: string) => {
    if (collapsed) {
      setCollapsedPreference(false);
      setOpenGroups((current) => new Set(current).add(id));
      return;
    }
    setOpenGroups((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const displayName = profile?.full_name || user?.email || "";
  const badge = user ? initials(profile?.full_name || user.email) : "";

  const renderLink = (link: NavLink, child = false) => {
    const Icon = icons[link.icon];
    const active = isActivePath(path, link.to);
    return (
      <Link
        key={link.to}
        to={link.to}
        onClick={() => setOpen(false)}
        className={`nav-item ${child ? "nav-child" : ""} ${active ? "active" : ""}`}
        aria-current={active ? "page" : undefined}
        title={collapsed ? link.label : undefined}
      >
        <Icon aria-hidden />
        <span className="nav-text">{link.label}</span>
        {link.to === "/live-lecture" && <span className="nav-dot" aria-hidden />}
      </Link>
    );
  };

  return (
    <div className="shell" data-collapsed={collapsed ? "true" : "false"}>
      {open && <button type="button" className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setOpen(false)} />}

      <aside className={`sidebar ${open ? "open" : ""}`} aria-label="Workspace navigation">
        <div className="sidebar-head">
          <Brand />
          <Button
            className="mobile-menu"
            variant="ghost"
            size="icon"
            aria-label="Close navigation"
            onClick={() => setOpen(false)}
          >
            <X />
          </Button>
          <Button
            className="collapse-toggle"
            variant="ghost"
            size="icon"
            aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
            aria-pressed={collapsed}
            title={collapsed ? "Expand navigation" : "Collapse navigation"}
            onClick={() => setCollapsedPreference(!collapsed)}
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </Button>
        </div>

        <nav className="sidebar-nav">
          {navigationSections.map((section) => (
            <div key={section.label} className="nav-section">
              <p className="nav-label">{section.label}</p>
              {section.entries.map((entry) => {
                if (!("children" in entry)) return renderLink(entry);
                const Icon = icons[entry.icon];
                const expanded = !collapsed && openGroups.has(entry.id);
                const containsActive = entry.children.some((child) => isActivePath(path, child.to));
                return (
                  <div key={entry.id}>
                    <button
                      type="button"
                      className={`nav-item nav-group ${containsActive ? "contains-active" : ""}`}
                      aria-expanded={expanded}
                      aria-controls={`nav-group-${entry.id}`}
                      title={collapsed ? entry.label : undefined}
                      onClick={() => toggleGroup(entry.id)}
                    >
                      <Icon aria-hidden />
                      <span className="nav-text">{entry.label}</span>
                      <ChevronDown className={`nav-chevron ${expanded ? "open" : ""}`} aria-hidden />
                    </button>
                    <div id={`nav-group-${entry.id}`} className="nav-children" hidden={!expanded}>
                      {entry.children.map((child) => renderLink(child, true))}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="student">
          {user ? (
            <>
              <span className="avatar">{badge}</span>
              <div className="flex-1 min-w-0 nav-text">
                <p className="text-xs font-semibold truncate">{displayName}</p>
                <p className="small mt-1 truncate">{user.email}</p>
              </div>
              <Button
                className="nav-text"
                variant="ghost"
                size="icon"
                aria-label="Log out"
                title="Log out"
                onClick={() => void signOut()}
              >
                <LogOut size={16} />
              </Button>
            </>
          ) : isLoading ? (
            <span className="avatar" aria-hidden />
          ) : (
            <>
              <span className="avatar" aria-hidden>
                <LogIn size={16} />
              </span>
              <div className="flex-1 nav-text">
                <p className="text-xs font-semibold">Not signed in</p>
                <Link to="/login" className="small mt-1 text-primary block">
                  Login
                </Link>
              </div>
            </>
          )}
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              className="mobile-menu"
              aria-label="Open navigation"
              onClick={() => setOpen(true)}
            >
              <Menu />
            </Button>
            <span className="topbar-title truncate">{title}</span>
          </div>

          <div className="flex items-center gap-3">
            <div className="notice-wrap">
              <Button
                variant="ghost"
                size="icon"
                aria-label="Notifications"
                aria-expanded={noticeOpen}
                onClick={() => setNoticeOpen((value) => !value)}
              >
                <Bell size={19} />
              </Button>
              {noticeOpen && (
                <div className="notice-popover" role="status">
                  <p className="font-semibold text-sm">You’re all caught up</p>
                  <p className="small mt-1">No new notifications.</p>
                </div>
              )}
            </div>

            {user ? (
              <Link to="/settings" aria-label="Account settings" className="avatar size-8 text-xs">
                {badge}
              </Link>
            ) : (
              !isLoading && (
                <Button asChild variant="outline" size="sm">
                  <Link to="/login">Login</Link>
                </Button>
              )
            )}
          </div>
        </header>

        <div className="content">{children}</div>
      </main>
      {user && <AskLexi />}
      <AiPauseNotice />
    </div>
  );
}
