import { Component, ReactNode } from 'react';
import { ErrorBox } from './UI';
import { tr } from '../lib/i18n';

/** Keeps the menu usable when a page crashes or its chunk is gone after a deploy. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <ErrorBox message={tr('Sayfa gösterilirken bir hata oluştu.')} onRetry={() => window.location.reload()} />;
  }
}
