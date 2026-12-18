import { Component } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';

/**
 * Generic error boundary.
 *
 * - Wrapping a dashboard tab: pass showHome={false} so the fallback offers
 *   only Retry (the parent can pass onRetry to remount the tab cleanly).
 * - Wrapping the whole app: default props render Retry plus a
 *   "Back to home" link.
 *
 * Retry clears the error AND remounts the children (keyed wrapper), so a
 * crashed subtree comes back with fresh state.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, attempt: 0 };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Full details stay in the console for debugging.
    console.error('ErrorBoundary caught:', error, info?.componentStack);
  }

  handleRetry = () => {
    this.props.onRetry?.();
    this.setState(prev => ({ error: null, attempt: prev.attempt + 1 }));
  };

  render() {
    const { error, attempt } = this.state;

    if (error) {
      return (
        <div
          className="card"
          role="alert"
          style={{
            textAlign: 'center',
            padding: '2.5rem 1.5rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <span className="icon-badge"><AlertTriangle size={22} /></span>
          <h3>Something went wrong</h3>
          <p style={{ color: 'var(--text-dim)', margin: 0 }}>
            {this.props.hint || 'This section hit an unexpected error. Your data is safe.'}
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button type="button" className="btn btn-primary" onClick={this.handleRetry}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                <RefreshCw size={15} /> Retry
              </span>
            </button>
            {this.props.showHome !== false && (
              <Link className="btn btn-ghost" to="/">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Home size={15} /> Back to home
                </span>
              </Link>
            )}
          </div>
        </div>
      );
    }

    // Keyed wrapper remounts the children on every retry attempt.
    return <div key={attempt} style={{ display: 'contents' }}>{this.props.children}</div>;
  }
}
