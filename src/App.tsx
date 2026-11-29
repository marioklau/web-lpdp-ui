import { lazy, Suspense, useEffect, useState } from 'react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import ThankYouPopup from '@/components/ThankYouPopup';
import Home from '@/pages/Home';
import { ContentProvider } from '@/lib/content';
import { SitePulseProvider } from '@/lib/sitePulse';
import type { Page } from '@/types';

const Jejak = lazy(() => import('@/pages/Jejak'));
const Peta = lazy(() => import('@/pages/Peta'));
const Surat = lazy(() => import('@/pages/Surat'));
const Pasar = lazy(() => import('@/pages/Pasar'));
const Kos = lazy(() => import('@/pages/Kos'));
const Aspirasi = lazy(() => import('@/pages/Aspirasi'));
const Admin = lazy(() => import('@/pages/Admin'));

function PageFallback() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-navy-200 border-t-navy-700" />
    </div>
  );
}

function App() {
  const [page, setPage] = useState<Page>('home');
  const [anchor, setAnchor] = useState<string | undefined>();

  const navigate = (p: Page, a?: string) => {
    setPage(p);
    setAnchor(a);
    if (!a) window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Scroll to anchor when navigating within home
  useEffect(() => {
    if (page === 'home' && anchor) {
      const t = setTimeout(() => {
        const el = document.getElementById(anchor);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
        setAnchor(undefined);
      }, 80);
      return () => clearTimeout(t);
    }
  }, [page, anchor]);

  return (
    <ContentProvider>
      <SitePulseProvider>
        <div className="min-h-screen flex flex-col bg-white">
          <Navbar page={page} onNavigate={navigate} />
          <div className="flex-1">
            <Suspense fallback={<PageFallback />}>
              {page === 'home' && <Home onNavigate={navigate} />}
              {page === 'jejak' && <Jejak />}
              {page === 'peta' && <Peta />}
              {page === 'surat' && <Surat />}
              {page === 'pasar' && <Pasar />}
              {page === 'kos' && <Kos />}
              {page === 'aspirasi' && <Aspirasi />}
              {page === 'admin' && <Admin />}
            </Suspense>
          </div>
          <Footer onNavigate={navigate} />
          {page !== 'admin' && <ThankYouPopup />}
        </div>
      </SitePulseProvider>
    </ContentProvider>
  );
}

export default App;
