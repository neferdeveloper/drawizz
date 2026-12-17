import { Component, type ErrorInfo, type ReactNode } from 'react';
import { t } from '../i18n';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    if (import.meta.env.DEV) {
      // Development diagnostics only; never logs board contents.
      console.error('Drawizz render error:', error.message, info.componentStack?.slice(0, 400));
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="fatal-screen">
          <h1>{t('fatal.title')}</h1>
          <p>{t('fatal.copy')}</p>
          <button
            type="button"
            className="btn btn-primary btn-md"
            onClick={() => window.location.reload()}
          >
            {t('fatal.reload')}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
