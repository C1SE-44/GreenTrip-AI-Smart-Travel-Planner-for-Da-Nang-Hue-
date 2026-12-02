import React, { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error caught by ErrorBoundary:', error, errorInfo);
    this.setState({ errorInfo });
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 32, fontFamily: 'sans-serif', maxWidth: 640, margin: '48px auto', background: '#fff', border: '1px solid #e5e7eb', borderRadius: 20, boxShadow: '0 10px 25px rgba(0,0,0,0.06)' }}>
          <h2 style={{ color: '#111827', fontSize: 20, fontWeight: 700, marginBottom: 10 }}>
            Đã xảy ra sự cố hiển thị
          </h2>
          <p style={{ color: '#4b5563', fontSize: 14, lineHeight: 1.6, marginBottom: 20 }}>
            Rất tiếc, trang vừa gặp trục trặc tạm thời khi tải nội dung. Bạn hãy tải lại trang để tiếp tục chuyến đi của mình.
          </p>
          {import.meta.env.DEV && (
            <>
              <p style={{ color: '#b91c1c', fontSize: 13, marginBottom: 8 }}>
                {this.state.error?.message || 'Lỗi không xác định'}
              </p>
              <pre style={{ background: '#f8fafc', padding: 14, borderRadius: 8, fontSize: 12, overflowX: 'auto', color: '#1e293b', border: '1px solid #e2e8f0', marginBottom: 16 }}>
                {this.state.error?.stack}
              </pre>
              {this.state.errorInfo && (
                <details style={{ marginBottom: 18 }}>
                  <summary style={{ cursor: 'pointer', color: '#6b7280', fontSize: 13, fontWeight: 600 }}>Chi tiết Component Stack</summary>
                  <pre style={{ background: '#f1f5f9', padding: 12, borderRadius: 8, fontSize: 11, overflowX: 'auto', marginTop: 8 }}>
                    {this.state.errorInfo.componentStack}
                  </pre>
                </details>
              )}
            </>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{ padding: '10px 20px', background: '#065f46', color: '#fff', border: 'none', borderRadius: 9999, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}
            >
              Tải lại trang
            </button>
            <button
              type="button"
              onClick={() => {
                localStorage.clear();
                window.location.reload();
              }}
              style={{ padding: '10px 18px', background: '#f3f4f6', color: '#111827', border: '1px solid #d1d5db', borderRadius: 9999, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}
            >
              Đặt lại dữ liệu tạm &amp; Tải lại
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
