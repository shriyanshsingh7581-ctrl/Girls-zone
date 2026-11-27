import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { StoreProvider } from './context/StoreContext';
import { StorefrontPage } from './pages/StorefrontPage';
import { AdminPage } from './pages/AdminPage';
import { LegalPoliciesPage } from './pages/LegalPoliciesPage';

interface ErrorBoundaryState {
  hasError: boolean;
}

class StoreErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error('Application render error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FFFDFB] text-[#1E1116] flex items-center justify-center p-6">
          <div className="max-w-md w-full text-center space-y-4 p-8 rounded-2xl bg-[#FDF6F6] border border-[#C89D7C]/35">
            <h1 className="text-2xl font-serif-luxury font-bold text-[#1E1116]">
              Girlz Zone
            </h1>
            <p className="text-xs sm:text-sm text-[#1E1116]/75">
              Something went wrong while loading this page. Please reload to continue shopping.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-2.5 rounded-xl bg-[#1E1116] text-[#FFFDFB] text-xs font-semibold hover:bg-[#C89D7C] hover:text-[#1E1116] transition-colors cursor-pointer"
            >
              Reload Store
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <StoreErrorBoundary>
      <StoreProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<StorefrontPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/contact-us" element={<LegalPoliciesPage policyType="contact-us" />} />
            <Route path="/terms-and-conditions" element={<LegalPoliciesPage policyType="terms-and-conditions" />} />
            <Route path="/privacy-policy" element={<LegalPoliciesPage policyType="privacy-policy" />} />
            <Route path="/refund-policy" element={<LegalPoliciesPage policyType="refund-policy" />} />
            <Route path="/shipping-policy" element={<LegalPoliciesPage policyType="shipping-policy" />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </StoreProvider>
    </StoreErrorBoundary>
  );
}
