import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';

import { AccountMenu } from '@/features/auth/AccountMenu';
import { SessionGate } from '@/features/auth/SessionGate';
import { SessionProvider } from '@/features/auth/SessionProvider';
import { CycleFlow } from '@/features/club/CycleFlow';

import { AppProviders } from './AppProviders';
import { AppRoutes } from './AppRoutes';
import { AppShell } from './AppShell';
import { PATHS } from './paths';
import type { AppServices } from './services';

import { DEMO_BUILD } from '@/services';

/** Only demo builds include the demo bar (and, through it, the demo's data). */
const DemoBar = DEMO_BUILD
  ? lazy(() => import('@/features/auth/DemoBar').then(({ DemoBar: bar }) => ({ default: bar })))
  : null;

/** The book reader comes with pdf.js: fetched only when a book is opened. */
const ReaderPage = lazy(() =>
  import('@/features/reader/ReaderPage').then(({ ReaderPage: page }) => ({ default: page })),
);

export function App({ services }: { services: AppServices }) {
  return (
    <AppProviders services={services}>
      <SessionProvider>
        <BrowserRouter basename={import.meta.env.BASE_URL}>
          {DemoBar && (
            <Suspense fallback={null}>
              <DemoBar />
            </Suspense>
          )}
          <SessionGate>
            <CycleFlow />
            <Routes>
              {/* The reader takes the whole window: no header, no tabs. */}
              <Route
                path={`${PATHS.reader}/:cycleId`}
                element={
                  <Suspense fallback={null}>
                    <ReaderPage />
                  </Suspense>
                }
              />
              {/* The same book in another language: `/ler/<rodada>/en`. */}
              <Route
                path={`${PATHS.reader}/:cycleId/:language`}
                element={
                  <Suspense fallback={null}>
                    <ReaderPage />
                  </Suspense>
                }
              />
              <Route
                path="*"
                element={
                  <AppShell clubName={services.config.clubName} account={<AccountMenu />}>
                    <AppRoutes />
                  </AppShell>
                }
              />
            </Routes>
          </SessionGate>
        </BrowserRouter>
      </SessionProvider>
    </AppProviders>
  );
}
