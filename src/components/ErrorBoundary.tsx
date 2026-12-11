import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[CONVERTIQ ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto max-w-2xl px-4 py-16">
          <div className="steel-surface space-y-4 rounded-lg p-6">
            <p className="font-mono text-xs uppercase tracking-wider text-red-600 dark:text-red-400">
              Runtime Error
            </p>
            <h1 className="text-xl font-bold text-[var(--text-primary)]">
              Something went wrong
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Please reload the page to continue using CONVERTIQ.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-10 items-center rounded-md bg-[var(--accent-surface)] px-4 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-surface-hover)]"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
