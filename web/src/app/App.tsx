import { lazy, Suspense, useEffect, useRef } from 'react'
import {
  BrowserRouter,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { registerLiveRegion } from '../lib/announce'

const LandingPage = lazy(() => import('../features/landing/LandingPage'))
const LoginPage = lazy(() => import('../features/auth/LoginPage'))
const SignupPage = lazy(() => import('../features/auth/SignupPage'))
const NotFoundPage = lazy(() => import('../components/NotFoundPage'))
const QueryProvider = lazy(() => import('./QueryProvider'))
const ProtectedLayout = lazy(() => import('./ProtectedLayout'))

function LiveRegion() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    registerLiveRegion(ref.current)
    return () => registerLiveRegion(null)
  }, [])
  return (
    <div
      ref={ref}
      className="sr-only"
      aria-live="polite"
      aria-atomic="true"
    />
  )
}

function AppRoutes() {
  const location = useLocation()

  useEffect(() => {
    const path = location.pathname
    if (path === '/') {
      document.title = 'HCI Messenger — Messages that keep up with you'
    } else if (path === '/login') {
      document.title = 'Sign in · HCI Messenger'
    } else if (path === '/signup') {
      document.title = 'Create account · HCI Messenger'
    } else if (!path.startsWith('/app') && !path.startsWith('/settings')) {
      document.title = 'Page not found · HCI Messenger'
    }
  }, [location.pathname])

  return (
    <>
      <Suspense
        fallback={
          <div className="route-loading" role="status" aria-live="polite">
            <span className="sr-only">Loading…</span>
          </div>
        }
      >
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route
            path="/login"
            element={
              <QueryProvider>
                <LoginPage />
              </QueryProvider>
            }
          />
          <Route
            path="/signup"
            element={
              <QueryProvider>
                <SignupPage />
              </QueryProvider>
            }
          />
          <Route
            path="/app"
            element={
              <QueryProvider>
                <ProtectedLayout />
              </QueryProvider>
            }
          />
          <Route
            path="/app/c/:conversationId"
            element={
              <QueryProvider>
                <ProtectedLayout />
              </QueryProvider>
            }
          />
          <Route
            path="/settings"
            element={
              <QueryProvider>
                <ProtectedLayout />
              </QueryProvider>
            }
          />
          <Route
            path="/settings/:section"
            element={
              <QueryProvider>
                <ProtectedLayout />
              </QueryProvider>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
      <LiveRegion />
    </>
  )
}

export function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </ErrorBoundary>
  )
}
