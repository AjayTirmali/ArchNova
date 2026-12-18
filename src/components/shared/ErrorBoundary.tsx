"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";

export class ErrorBoundary extends Component<{ children: ReactNode; label?: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[homecraft] ${this.props.label ?? "view"} crashed`, error, info.componentStack);
  }
  render() {
    if (this.state.error)
      return (
        <div className="grid h-full place-items-center p-6 text-center">
          <div>
            <div className="text-sm font-semibold text-red-300">Something went wrong in the {this.props.label ?? "view"}.</div>
            <p className="mt-1 max-w-sm text-xs text-slate-400">Your project data is safe (autosaved). {this.state.error.message}</p>
            <button className="mt-3 rounded bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700" onClick={() => this.setState({ error: null })}>Try again</button>
          </div>
        </div>
      );
    return this.props.children;
  }
}
