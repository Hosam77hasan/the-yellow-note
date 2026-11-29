import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'حدث خطأ غير متوقع في التطبيق.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0A110D] text-[#E8F0EC] flex items-center justify-center p-6 text-center">
          <div className="glass-panel max-w-md w-full rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-extrabold text-[#6CC497]">تنبيه من Cash Dash</h2>
            <p className="text-xs text-[#9BB3A4] break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="white-key w-full min-h-[44px] rounded-2xl text-sm font-extrabold"
            >
              إعادة تشغيل التطبيق
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
