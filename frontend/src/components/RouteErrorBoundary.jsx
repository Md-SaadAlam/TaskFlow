import { Component } from 'react';
import ErrorMessage from './ErrorMessage';

export default class RouteErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <main id="main-content" className="mx-auto flex min-h-screen max-w-3xl items-center p-6">
          <ErrorMessage
            message="This page could not be displayed. Try loading it again."
            onRetry={() => window.location.reload()}
          />
        </main>
      );
    }
    return this.props.children;
  }
}
