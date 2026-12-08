
import { Link, useRouterState } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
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
  ArrowUpRight,
  LogOut,
  LogIn,
  Target,
  BookA,
  LifeBuoy,
  Network,
  Presentation,
  ClipboardList,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LogoSymbol } from "./logo";
import { useProfile, useSignOut } from "@/hooks/use-student";
import { initials } from "@/lib/auth-helpers";

export function Brand() {
  return (
    <Link to="/" className="brand">
      <span className="brand-mark">
        <LogoSymbol />
      </span>
      <span>LEXI BRIDGE</span>
    </Link>
  );
}


const navigation = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/live-lecture", label: "Live Lecture", icon: Mic },
  { to: "/courses", label: "My Courses", icon: BookOpen },
  { to: "/lectures", label: "My Lectures", icon: Library },
  { to: "/notes", label: "AI Notes", icon: Sparkles },
  { to: "/vocabulary", label: "My Vocabulary", icon: Languages },
  { to: "/practice", label: "Vocabulary Practice", icon: Layers },
  {
    to: "/lecture-content-practice",
    label: "Lecture Practice",
    icon: Sparkles,
  },
  {
    to: "/exam-preparation",
    label: "Exam Preparation",
    icon: GraduationCap,
  },
  { to: "/understanding", label: "Understanding Gaps", icon: Target },
  { to: "/dictionary", label: "Academic Dictionary", icon: BookA },
  { to: "/lecture-recovery", label: "Lecture Recovery", icon: LifeBuoy },
  { to: "/concept-map", label: "Concept Map", icon: Network },
  { to: "/slide-connections", label: "Slide Connections", icon: Presentation },
  { to: "/assignments", label: "Assignment Decoder", icon: ClipboardList },
  { to: "/calendar", label: "Calendar", icon: CalendarDays },
] as const;

export function Shell({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}) {
  const [open, setOpen] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { user, profile, isLoading } = useProfile();
  const signOut = useSignOut();

  const displayName = profile?.full_name || user?.email || "";
  const badge = user ? initials(profile?.full_name || user.email) : "";

  return (
    <div className="shell">
      <aside className={`sidebar ${open ? "open" : ""}`}>
        <div className="flex items-center justify-between">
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
        </div>

        <p className="small ml-11 mt-2">
          Your learning, without limits.
        </p>

        <p className="nav-label">WORKSPACE</p>

        <nav>
          {navigation.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              onClick={() => setOpen(false)}
              className={`nav-item ${
                path === n.to || path.startsWith(`${n.to}/`)
                  ? "active"
                  : ""
              }`}
            >
              <n.icon />
              {n.label}

              {n.to === "/live-lecture" && (
                <span className="ml-auto size-1.5 rounded-full bg-success" />
              )}
            </Link>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="rounded-lg bg-secondary p-4 mb-6">
            <Sparkles size={18} className="text-primary mb-2" />

            <p className="font-semibold text-xs">
              A little progress, every day.
            </p>

            <p className="small mt-2 leading-relaxed">
              Your next big idea starts with understanding.
            </p>

            <Link
              to="/practice"
              className="text-primary flex items-center gap-1 text-xs font-semibold mt-3"
            >
              Keep learning <ArrowUpRight size={14} />
            </Link>
          </div>

          <Link
            to="/settings"
            className={`nav-item ${
              path === "/settings" ? "active" : ""
            }`}
          >
            <Settings />
            Settings
          </Link>

          <Link to="/help" className="nav-item">
            <CircleHelp />
            Help & Support
          </Link>

          <div className="student">
            {user ? (
              <>
                <span className="avatar">{badge}</span>

                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold truncate">
                    {displayName}
                  </p>

                  <p className="small mt-1 truncate">
                    {user.email}
                  </p>
                </div>

                <Button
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

                <div className="flex-1">
                  <p className="text-xs font-semibold">
                    Not signed in
                  </p>

                  <Link
                    to="/login"
                    className="small mt-1 text-primary block"
                  >
                    Login
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="mobile-menu"
              aria-label="Open navigation"
              onClick={() => setOpen(true)}
            >
              <Menu />
            </Button>

            <span className="text-muted-foreground">
              Workspace
              <span className="mx-3 text-border">/</span>
              <span className="text-foreground font-medium">
                {title}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Notifications"
              onClick={() =>
                window.alert(
                  "You’re all caught up. No new notifications.",
                )
              }
            >
              <Bell size={19} />
            </Button>

            {user ? (
              <Link
                to="/settings"
                aria-label="Account settings"
                className="avatar size-8 text-xs"
              >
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
    </div>
  );
}
