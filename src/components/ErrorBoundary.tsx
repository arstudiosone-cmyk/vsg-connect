import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import {
  getUserFriendlyErrorMessage,
  isDynamicImportError,
} from '../utils/errorClassification';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
}

interface State {
  hasError: boolean;
  errorMessage: string;
  isChunkError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
    isChunkError: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected application error occurred.',
      isChunkError: isDynamicImportError(error),
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    if (import.meta.env.PROD) {
      console.error('Application ErrorBoundary caught an error.');
    } else {
      console.error('Application ErrorBoundary caught:', error, errorInfo);
    }
  }

  private handleRecover = () => {
    if (this.state.isChunkError && typeof window !== 'undefined') {
      window.location.reload();
      return;
    }
    this.setState({ hasError: false, errorMessage: '', isChunkError: false });
  };

  public render() {
    if (this.state.hasError) {
      let friendly = this.state.isChunkError
        ? 'A newer version of VSG Connect is available. Please reload this view to continue.'
        : import.meta.env.PROD
          ? getUserFriendlyErrorMessage(
              this.state.errorMessage,
              'An unexpected error interrupted this view. Please reload and try again.',
            )
          : this.state.errorMessage;
      if (!import.meta.env.PROD && !this.state.isChunkError) {
        try {
          const parsed = JSON.parse(this.state.errorMessage) as {
            error?: string;
            operationType?: string;
          };
          if (parsed.error) {
            friendly = `${parsed.error} (${parsed.operationType ?? 'operation'})`;
          }
        } catch {
          // Plain text message
        }
      }

      return (
        <div className="min-h-[100svh] w-full flex items-center justify-center bg-[#f3f6f5] dark:bg-[#050c14] text-slate-900 dark:text-slate-100 p-6">
          <div className="glass-surface max-w-lg w-full rounded-2xl p-8 text-center space-y-5">
            <div className="mx-auto w-12 h-12 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h1 className="text-xl font-semibold">
                {this.props.fallbackTitle || 'Something interrupted this view'}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 break-words">{friendly}</p>
            </div>
            <button
              type="button"
              onClick={this.handleRecover}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-sm font-medium transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Reload View
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
