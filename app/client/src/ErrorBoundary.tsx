/**
 * Replaces the whole app with the error message and stack when a render throws, instead of a blank page.
 * It must be a class component: React only exposes render-error catching through
 * getDerivedStateFromError and componentDidCatch, which function components cannot use.
 */
import React, { Component } from 'react';
import type { ReactNode } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@databricks/appkit-ui/react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: React.ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  // Logs the error and component stack to the console. The fallback screen shows the same details.
  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error);
    console.error('Error details:', errorInfo);
    this.setState({
      error,
      errorInfo,
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-background p-4">
          <Card className="max-w-2xl mx-auto mt-8">
            <CardHeader>
              <CardTitle className="text-destructive">Application Error</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div>
                  <h3 className="font-semibold mb-2">Error Message:</h3>
                  <pre className="bg-muted p-3 rounded text-sm overflow-auto">{this.state.error?.toString()}</pre>
                </div>
                {this.state.errorInfo && (
                  <div>
                    <h3 className="font-semibold mb-2">Component Stack:</h3>
                    <pre className="bg-muted p-3 rounded text-sm overflow-auto">
                      {this.state.errorInfo.componentStack}
                    </pre>
                  </div>
                )}
                {this.state.error?.stack && (
                  <div>
                    <h3 className="font-semibold mb-2">Stack Trace:</h3>
                    <pre className="bg-muted p-3 rounded text-sm overflow-auto max-h-96">{this.state.error.stack}</pre>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}
