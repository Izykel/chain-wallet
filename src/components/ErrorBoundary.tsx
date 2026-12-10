import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from './Button';

interface State {
  error: Error | null;
}

/** A failed lazy chunk usually means a new version was deployed while this tab was open. */
const isChunkError = (e: Error) => /dynamically imported module|Loading chunk|Importing a module script failed/i.test(e.message);

/**
 * Last line of defence: if a page throws while rendering, show a calm screen with a way out
 * instead of a blank app. Uses the same layout as the 404 page.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled UI error', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const update = isChunkError(error);
    return (
      <main className="auth" role="alert">
        <div className="auth__card center stack-16">
          <p className="t-heading">{update ? 'Chain Wallet was updated' : 'Something went wrong'}</p>
          <p className="t-body muted">
            {update ? 'Reload to get the latest version.' : 'This screen hit an unexpected problem. Your balance and requests are safe on our servers.'}
          </p>
          <Button onClick={() => window.location.reload()}>Reload</Button>
          {!update && (
            <Button variant="secondary" onClick={() => window.location.assign(import.meta.env.BASE_URL)}>
              Back to home
            </Button>
          )}
        </div>
      </main>
    );
  }
}
