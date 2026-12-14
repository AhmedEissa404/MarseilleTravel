import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button, LoadingState } from './ui/primitives';
import { isChunkLoadError, reloadOnceForChunkError } from '../utils/chunkError';

/**
 * Keeps one broken page from white-screening the whole app.
 *
 * Before this existed, any throw while a section rendered — most often a
 * lazy chunk that no longer exists after a new deploy, while the open tab
 * still holds the old file names — unmounted everything into a blank white
 * screen, and only a manual reload brought the page back.
 *
 * Now the shell (sidebar, top bar) stays alive, a stale-chunk failure
 * reloads the page once by itself, and anything else shows a calm Arabic
 * message with retry / reload instead of blank white. Navigating to another
 * section (a new `resetKey`) clears the error so the boundary never traps
 * the user on the failed page.
 */

interface PageErrorBoundaryProps {
  children: ReactNode;
  /** Changing this (the active section) resets a caught error. */
  resetKey?: string;
  /** Compact fallback for a small lazy piece (a chart, a modal). */
  compact?: boolean;
  /** Shown as an extra «إغلاق» action, for modal boundaries. */
  onClose?: () => void;
}

interface PageErrorBoundaryState {
  error: Error | null;
  reloading: boolean;
}

export default class PageErrorBoundary extends Component<
  PageErrorBoundaryProps,
  PageErrorBoundaryState
> {
  state: PageErrorBoundaryState = { error: null, reloading: false };

  static getDerivedStateFromError(error: Error): Partial<PageErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Page render failed:', error, info.componentStack);
    if (isChunkLoadError(error) && reloadOnceForChunkError()) {
      this.setState({ reloading: true });
    }
  }

  componentDidUpdate(prevProps: PageErrorBoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null, reloading: false });
    }
  }

  private retry = () => {
    this.setState({ error: null, reloading: false });
  };

  private reload = () => {
    window.location.reload();
  };

  render() {
    const { error, reloading } = this.state;
    if (!error) return this.props.children;

    if (reloading) {
      return <LoadingState label="جاري تحديث الصفحة…" />;
    }

    const chunkError = isChunkLoadError(error);

    if (this.props.compact) {
      return (
        <div
          className="flex flex-col items-center gap-2 px-4 py-8 text-center"
          role="alert"
        >
          <p className="text-sm font-semibold text-ink">تعذر تحميل هذا الجزء</p>
          <p className="max-w-sm text-sm text-muted">
            {chunkError
              ? 'يبدو أن نسخة جديدة من الموقع نزلت. حدّث الصفحة وهيشتغل.'
              : 'حصل خطأ أثناء العرض. جرّب تاني أو حدّث الصفحة.'}
          </p>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
            <Button variant="primary" size="sm" onClick={this.reload}>
              إعادة تحميل الصفحة
            </Button>
            <Button size="sm" onClick={this.retry}>
              إعادة المحاولة
            </Button>
            {this.props.onClose ? (
              <Button size="sm" onClick={this.props.onClose}>
                إغلاق
              </Button>
            ) : null}
          </div>
        </div>
      );
    }

    return (
      <div
        className="flex flex-col items-center gap-2 rounded-xl border border-line bg-surface px-6 py-14 text-center shadow-card"
        role="alert"
      >
        <p className="text-base font-bold text-ink">الصفحة دي ما فتحتش</p>
        <p className="max-w-md text-sm leading-relaxed text-muted">
          {chunkError
            ? 'يبدو أن نسخة جديدة من الموقع نزلت وانت فاتح الصفحة. إعادة تحميل الصفحة هتجيب النسخة الجديدة وتفتحها على طول.'
            : 'حصل خطأ أثناء فتح الصفحة. جرّب إعادة المحاولة، ولو فضلت كده حدّث الصفحة أو افتح قسم تاني من القائمة.'}
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <Button variant="primary" onClick={this.reload}>
            إعادة تحميل الصفحة
          </Button>
          <Button onClick={this.retry}>إعادة المحاولة</Button>
          {this.props.onClose ? (
            <Button onClick={this.props.onClose}>إغلاق</Button>
          ) : null}
        </div>
      </div>
    );
  }
}
