import { useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useTheme } from '../hooks/useTheme';
import { CustomCursor } from '../components/CustomCursor';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';

interface MainLayoutProps {
  children: ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();

  useEffect(() => {
    if (!location.hash) {
      window.scrollTo(0, 0);
    }
  }, [location.pathname, location.hash]);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Non-blocking lightweight route accent bar */}
      <div
        key={location.pathname}
        aria-hidden="true"
        className="route-preloader-bar pointer-events-none fixed left-0 top-0 z-50 h-0.5 w-full bg-[var(--text-primary)]"
      />

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-[var(--accent-surface)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--accent-text)]"
      >
        Skip to main content
      </a>

      <CustomCursor />

      <Header theme={theme} onToggleTheme={toggleTheme} />

      <main id="main-content" className="flex-1">
        {children}
      </main>

      <Footer />
    </div>
  );
}
