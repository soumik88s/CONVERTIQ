import { LogIn, LogOut, Moon, Sun, User, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import type { ThemeMode } from '../types/conversion';
import { BrandLogo } from './BrandLogo';

interface HeaderProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
}

const PRIMARY_NAV_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/image-to-text', label: 'Image to Text' },
  { to: '/voice-to-text', label: 'Voice to Text' },
  { to: '/text-to-voice', label: 'Text to Voice' },
  { to: '/contact', label: 'Contact' },
];

export function Header({ theme, onToggleTheme }: HeaderProps) {
  const { authReady, user, profile, logout } = useAuth();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  const navLinks = [
    ...PRIMARY_NAV_LINKS,
    ...(authReady && user ? [{ to: '/history', label: 'History' }] : []),
    ...(authReady && user?.role === 'admin' ? [{ to: '/admin', label: 'Admin' }] : []),
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:gap-8">
        <Link
          to="/"
          className="shrink-0 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4"
          aria-label="CONVERTIQ Home"
        >
          <BrandLogo />
        </Link>

        <nav aria-label="Primary navigation" className="hidden items-center gap-5 md:flex">
          {navLinks.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 border-b-2 py-1 text-sm font-medium transition-colors duration-150 ${
                  isActive
                    ? 'border-[var(--text-primary)] text-[var(--text-primary)]'
                    : 'border-transparent text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {authReady && user ? (
            <div className="flex items-center gap-1.5 sm:gap-2">
              <Link
                to="/account"
                title={`Signed in as ${user.email || 'user'}`}
                className="inline-flex h-9 max-w-[78px] items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-subtle)] sm:h-10 sm:max-w-[160px] sm:gap-2 sm:px-3"
              >
                <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {profile?.displayName || user.displayName || user.email}
                </span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                aria-label="Logout"
                className="inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] disabled:opacity-50 sm:h-10 sm:gap-1.5 sm:px-3"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Logout</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 sm:gap-2">
              <Link
                to="/login"
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-subtle)] sm:h-10 sm:px-3"
              >
                <LogIn className="hidden h-3.5 w-3.5 sm:inline-block" aria-hidden="true" />
                <span>Login</span>
              </Link>
              <Link
                to="/signup"
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md bg-[var(--accent-surface)] px-2.5 text-xs font-semibold text-[var(--accent-text)] transition-colors duration-150 hover:bg-[var(--accent-surface-hover)] sm:h-10 sm:px-3"
              >
                <UserPlus className="hidden h-3.5 w-3.5 sm:inline-block" aria-hidden="true" />
                <span>Sign Up</span>
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-subtle)] sm:h-10 sm:w-10"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Compact mobile navigation */}
      <nav
        aria-label="Mobile navigation"
        className="flex items-center gap-4 overflow-x-auto border-t border-[var(--border-subtle)] px-4 py-2 md:hidden"
      >
        {navLinks.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              `whitespace-nowrap shrink-0 text-xs font-medium transition-colors duration-150 ${
                isActive
                  ? 'text-[var(--text-primary)] underline underline-offset-4'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
    </header>
  );
}
