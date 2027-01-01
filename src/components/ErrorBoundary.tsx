import React from 'react';
import { parseFriendlyError } from '../lib/firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: parseFriendlyError(error),
    };
  }

  componentDidCatch(error: unknown) {
    console.error('Unhandled application error:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-dvh flex items-center justify-center p-6 bg-[var(--canvas)] text-[var(--ink)]">
        <div className="w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <h1 className="text-xl font-semibold text-[var(--ink)]">Unable to display this page</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)] leading-relaxed">
            {this.state.message || 'An unexpected error interrupted rendering.'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex items-center justify-center rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors"
          >
            Reload Portal
          </button>
        </div>
      </div>
    );
  }
}
