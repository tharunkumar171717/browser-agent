import { Component, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error("[agent] UI crashed:", error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="app" style={{ padding: 16 }}>
        <p className="msg error">Something went wrong: {this.state.error.message}</p>
        <button className="primary" onClick={() => location.reload()}>Reload panel</button>
      </div>
    );
  }
}

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
