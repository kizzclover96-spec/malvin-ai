import React, { lazy, Suspense } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import LandingPage from './pages/system/LandingPage';
import About from './pages/system/About';
import CookieBanner from './components/addons/CookieBanner';

const AssistantLogin = lazy(() => import('./pages/assistant/AssistantLogin'));
const StudioAuthGate = lazy(() => import('./pages/assistant/StudioAuthGate'));
const AleXAnalyticsPanel = lazy(() => import('./components/admin/AleXAnalyticsPanel'));
const AleXSecurityCentre = lazy(() => import('./components/admin/AleXSecurityCentre'));
const Terms = lazy(() => import('./pages/system/Terms'));
const Privacy = lazy(() => import('./pages/system/Privacy'));
const CookiePolicy = lazy(() => import('./pages/system/CookiePolicy'));
const CommunityGuidelines = lazy(() => import('./pages/system/CommunityGuidelines'));
const AiTransparencyNotice = lazy(() => import('./pages/system/AiTransparencyNotice'));
const FAQ = lazy(() => import('./pages/system/FAQ'));
const RefundPolicy = lazy(() => import('./pages/system/RefundPolicy'));
const Impressum = lazy(() => import('./pages/system/Impressum'));
const ReloopDeleteAccount = lazy(() => import('./pages/system/ReloopDeleteAccount'));

export default function App() {
  return (
    <div className="App" style={{ minHeight: '100vh' }}>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/assistant/login" element={<AssistantLogin />} />
          <Route path="/assistant/studio" element={<StudioAuthGate />} />
          <Route path="/assistant/admin" element={
            <StudioAuthGate>
              <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
                <Link to="/assistant/studio">Back to Studio</Link>
                <h1 className="my-4 text-2xl">Studio administration</h1>
                <AleXSecurityCentre />
                <AleXAnalyticsPanel />
              </main>
            </StudioAuthGate>
          } />
          <Route path="/terms" element={<Terms />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/cookiePolicy" element={<CookiePolicy />} />
          <Route path="/communityGuidelines" element={<CommunityGuidelines />} />
          <Route path="/aiTransparencyNotice" element={<AiTransparencyNotice />} />
          <Route path="/about" element={<About />} />
          <Route path="/faq" element={<FAQ />} />
          <Route path="/refund-policy" element={<RefundPolicy />} />
          <Route path="/impressum" element={<Impressum />} />
          <Route path="/reloop/delete-account" element={<ReloopDeleteAccount />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <CookieBanner />
    </div>
  );
}
