import { startTransition, useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useChatStore } from '../../lib/chatStore'
import { socket } from '../../lib/socket'
import {
  beginSigningOut,
  logoutRequest,
  sessionQueryKey,
} from '../../lib/session'
import { useMediaQuery } from '../../lib/hooks'
import { initialsFor } from '../../lib/format'
import { ApiError } from '../../lib/api'
import type { AuthUser } from '../../lib/types'
import { Logo } from '../../components/Logo'
import { ChatIcon, SettingsIcon } from '../../components/Icons'
import { DelayedLoader, Spinner } from '../../components/Spinner'
import { ConversationList } from './ConversationList'
import { Thread } from './Thread'
import { NewChatDialog } from './NewChatDialog'
import { AccountMenuDialog, SignOutConfirmDialog } from './AccountDialogs'
import { SettingsDialog, type SettingsSection } from './SettingsDialog'
import styles from './Chat.module.css'

function conversationIdFromPath(pathname: string): string | null {
  if (!pathname.startsWith('/app/c/')) return null
  const raw = pathname.slice('/app/c/'.length)
  if (!raw || raw.includes('/')) return null
  try {
    return decodeURIComponent(raw)
  } catch {
    return null
  }
}

function settingsInfo(pathname: string): {
  open: boolean
  rawSection: string
  section: SettingsSection
} {
  if (pathname !== '/settings' && !pathname.startsWith('/settings/')) {
    return { open: false, rawSection: '', section: 'appearance' }
  }
  const rawSection = pathname.startsWith('/settings/')
    ? pathname.slice('/settings/'.length)
    : ''
  return {
    open: true,
    rawSection,
    section: rawSection === 'account' ? 'account' : 'appearance',
  }
}

export function ChatShell({ user }: { user: AuthUser }) {
  const location = useLocation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const compact = useMediaQuery('(max-width: 767px)')
  const expanded = useMediaQuery('(min-width: 1024px)')

  const phase = useChatStore((s) => s.phase)
  const connection = useChatStore((s) => s.connection)
  const storedActiveId = useChatStore((s) => s.activeConversationId)
  const outboxCount = useChatStore((s) => s.outboxOrder.length)
  const totalUnread = useChatStore((s) =>
    Object.values(s.conversations).reduce((sum, conv) => sum + conv.unread, 0)
  )

  const [newChatOpen, setNewChatOpen] = useState(false)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const [restoreFocusId, setRestoreFocusId] = useState<string | null>(null)
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false)
  const [signOutBusy, setSignOutBusy] = useState(false)
  const [signOutError, setSignOutError] = useState<string | null>(null)
  const [showReconnectBanner, setShowReconnectBanner] = useState(false)
  const [showStillTrying, setShowStillTrying] = useState(false)

  const pathname = location.pathname
  const routeConversationId = conversationIdFromPath(pathname)
  const settings = settingsInfo(pathname)
  const settingsOpen = settings.open
  const settingsSection = settings.section
  const activeConversationId = routeConversationId ?? (settingsOpen ? storedActiveId : null)

  const locationFromRaw = (location.state as { from?: unknown } | null)?.from
  const returnPath =
    typeof locationFromRaw === 'string' && locationFromRaw.startsWith('/app')
      ? locationFromRaw
      : null
  const settingsOrigin = settingsOpen ? (returnPath ?? '/app') : pathname

  // Hydrate the local cache and open the real-time connection for this account.
  useEffect(() => {
    let cancelled = false
    void useChatStore
      .getState()
      .init(user)
      .then(() => {
        if (cancelled) return
      })
    return () => {
      cancelled = true
      useChatStore.getState().reset()
    }
    // Only re-initialize when the authenticated account changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id])

  // Track window focus and visibility so unread counts only clear while reading.
  useEffect(() => {
    const onFocus = () => useChatStore.getState().setWindowFocused(true)
    const onBlur = () => useChatStore.getState().setWindowFocused(false)
    const onVisibility = () =>
      useChatStore
        .getState()
        .setWindowFocused(
          document.visibilityState === 'visible' && document.hasFocus()
        )
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onBlur)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  // Keep the active conversation aligned with the route.
  useEffect(() => {
    if (settingsOpen) return
    useChatStore.getState().setActiveConversation(routeConversationId)
  }, [routeConversationId, settingsOpen, phase])

  // Unknown settings sections fall back to Appearance.
  useEffect(() => {
    if (
      settingsOpen &&
      settings.rawSection !== '' &&
      settings.rawSection !== 'appearance' &&
      settings.rawSection !== 'account'
    ) {
      navigate('/settings/appearance', { replace: true, state: location.state })
    }
  }, [settingsOpen, settings.rawSection, navigate, location.state])

  // Reflect total unread conversations in the document title.
  useEffect(() => {
    document.title = totalUnread > 0 ? `(${totalUnread}) HCI Messenger` : 'HCI Messenger'
  }, [totalUnread])

  useEffect(() => {
    if (phase === 'idle') document.title = 'HCI Messenger'
  }, [phase])

  // Only surface the connection banner once degradation lasts longer than
  // 1.5 s, and escalate the copy if reconnecting takes over 10 s.
  useEffect(() => {
    if (connection !== 'reconnecting') {
      setShowReconnectBanner(false)
      setShowStillTrying(false)
      return
    }
    const bannerTimer = window.setTimeout(() => setShowReconnectBanner(true), 1500)
    const stillTryingTimer = window.setTimeout(
      () => setShowStillTrying(true),
      10_000
    )
    return () => {
      window.clearTimeout(bannerTimer)
      window.clearTimeout(stillTryingTimer)
    }
  }, [connection])

  const handleFocusRestored = useCallback(() => {
    setRestoreFocusId(null)
  }, [])

  function openSettings(section: SettingsSection) {
    if (settingsOpen) {
      navigate(`/settings/${section}`, {
        replace: true,
        state: location.state,
      })
      return
    }
    navigate(`/settings/${section}`, { state: { from: pathname } })
  }

  function closeSettings() {
    const fallback = storedActiveId
      ? `/app/c/${encodeURIComponent(storedActiveId)}`
      : '/app'
    navigate(returnPath ?? fallback, { replace: true })
  }

  function handleSelectConversation(conversationId: string) {
    navigate(`/app/c/${encodeURIComponent(conversationId)}`)
  }

  function handleBackToList() {
    if (activeConversationId) setRestoreFocusId(activeConversationId)
    navigate('/app')
  }

  function handleNewChatCreated(conversationId: string) {
    setNewChatOpen(false)
    navigate(`/app/c/${encodeURIComponent(conversationId)}`)
  }

  async function performSignOut() {
    if (signOutBusy) return
    setSignOutBusy(true)
    setSignOutError(null)
    try {
      await logoutRequest()
      setSignOutConfirmOpen(false)
      setAccountMenuOpen(false)
      beginSigningOut()
      queryClient.setQueryData(sessionQueryKey, null)
      useChatStore.getState().reset()
      startTransition(() => {
        navigate('/login', { replace: true })
      })
    } catch (err) {
      let message = 'Could not sign out. Try again.'
      if (err instanceof ApiError) {
        message =
          err.status === 0
            ? "Couldn't sign out. Check your connection and try again."
            : err.message
      }
      setSignOutError(message)
    } finally {
      setSignOutBusy(false)
    }
  }

  function requestSignOut() {
    if (outboxCount > 0) {
      setSignOutError(null)
      setSignOutConfirmOpen(true)
      return
    }
    void performSignOut()
  }

  if (phase !== 'ready') {
    return (
      <main id="chat-main" className={styles.fullLoader} tabIndex={-1}>
        <a className="skip-link" href="#chat-main">
          Skip to main content
        </a>
        <h1 className="sr-only">HCI Messenger chats</h1>
        <DelayedLoader active label="Loading your chats…" />
      </main>
    )
  }

  const railAccountActive = settingsOpen && settingsSection === 'account'
  const railSettingsActive = settingsOpen && settingsSection === 'appearance'

  return (
    <div className={styles.shellRoot}>
      <a className="skip-link" href="#chat-main">
        Skip to main content
      </a>

      {connection === 'reconnecting' && showReconnectBanner && (
        <div className={styles.connectionBanner} role="status" aria-live="polite">
          {showStillTrying ? (
            <>
              <span>Still trying to reconnect.</span>
              <button
                type="button"
                className={styles.bannerRetry}
                onClick={() => socket.reconnectNow()}
              >
                Retry
              </button>
            </>
          ) : (
            <>
              <Spinner />
              <span>Reconnecting…</span>
            </>
          )}
        </div>
      )}

      {signOutError && !signOutConfirmOpen && (
        <div className={styles.globalAlert} role="alert">
          <span>{signOutError}</span>
          <button type="button" onClick={() => setSignOutError(null)}>
            Dismiss
          </button>
        </div>
      )}

      <div className={styles.shell}>
        {expanded && (
          <nav className={styles.rail} aria-label="Primary navigation">
            <Logo className={styles.railLogo} wordmark={false} />
            <div className={styles.railNav}>
              <Link
                to="/app"
                className={`${styles.railItem} ${
                  !settingsOpen ? styles.railItemActive : ''
                }`}
                aria-current={!settingsOpen ? 'page' : undefined}
              >
                <ChatIcon size={22} />
                <span>Chats</span>
              </Link>
              <Link
                to="/settings/appearance"
                state={{ from: settingsOrigin }}
                className={`${styles.railItem} ${
                  railSettingsActive ? styles.railItemActive : ''
                }`}
                aria-current={railSettingsActive ? 'page' : undefined}
                onClick={(event) => {
                  if (
                    event.button !== 0 ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  ) {
                    return
                  }
                  event.preventDefault()
                  openSettings('appearance')
                }}
              >
                <SettingsIcon size={22} />
                <span>Settings</span>
              </Link>
            </div>
            <div className={styles.railSpacer} />
            <button
              type="button"
              className={`${styles.railItem} ${
                railAccountActive ? styles.railItemActive : ''
              }`}
              onClick={() => openSettings('account')}
              aria-label={`Account settings for ${user.displayName}`}
              aria-current={railAccountActive ? 'page' : undefined}
            >
              <span className={styles.railAvatar} aria-hidden="true">
                {initialsFor(user.displayName)}
              </span>
              <span>Account</span>
            </button>
          </nav>
        )}

        {compact ? (
          activeConversationId ? (
            <main id="chat-main" className={styles.threadPane} tabIndex={-1}>
              <h1 className="sr-only">HCI Messenger chats</h1>
              <Thread
                key={activeConversationId}
                conversationId={activeConversationId}
                compact
                onBack={handleBackToList}
              />
            </main>
          ) : (
            <ConversationList
              user={user}
              activeConversationId={activeConversationId}
              compact
              expanded={false}
              asMain
              restoreFocusId={restoreFocusId}
              onFocusRestored={handleFocusRestored}
              onSelect={handleSelectConversation}
              onNewChat={() => setNewChatOpen(true)}
              onOpenAccountMenu={() => setAccountMenuOpen(true)}
            />
          )
        ) : (
          <>
            <ConversationList
              user={user}
              activeConversationId={activeConversationId}
              compact={false}
              expanded={expanded}
              asMain={false}
              restoreFocusId={null}
              onFocusRestored={handleFocusRestored}
              onSelect={handleSelectConversation}
              onNewChat={() => setNewChatOpen(true)}
              onOpenAccountMenu={() => setAccountMenuOpen(true)}
            />
            <main id="chat-main" className={styles.threadPane} tabIndex={-1}>
              {activeConversationId ? (
                <Thread
                  key={activeConversationId}
                  conversationId={activeConversationId}
                  compact={false}
                  onBack={handleBackToList}
                />
              ) : (
                <div className={styles.emptyPane}>
                  <span className={styles.emptyPaneIcon} aria-hidden="true">
                    <ChatIcon size={28} />
                  </span>
                  <p className={styles.emptyPaneText}>
                    Pick a conversation or start a new one.
                  </p>
                  <button
                    type="button"
                    className={styles.emptyPaneButton}
                    onClick={() => setNewChatOpen(true)}
                  >
                    New chat
                  </button>
                </div>
              )}
            </main>
          </>
        )}
      </div>

      <NewChatDialog
        open={newChatOpen}
        sheet={compact}
        onClose={() => setNewChatOpen(false)}
        onCreated={handleNewChatCreated}
      />

      <AccountMenuDialog
        open={accountMenuOpen}
        user={user}
        sheet={compact}
        onClose={() => setAccountMenuOpen(false)}
        onOpenSettings={() => {
          setAccountMenuOpen(false)
          openSettings('appearance')
        }}
        onRequestSignOut={() => {
          setAccountMenuOpen(false)
          requestSignOut()
        }}
      />

      <SettingsDialog
        open={settingsOpen}
        section={settingsSection}
        compact={compact}
        user={user}
        onClose={closeSettings}
        onSelectSection={openSettings}
        onRequestSignOut={requestSignOut}
      />

      <SignOutConfirmDialog
        open={signOutConfirmOpen}
        sheet={compact}
        pendingCount={outboxCount}
        busy={signOutBusy}
        error={signOutError}
        onCancel={() => {
          if (signOutBusy) return
          setSignOutConfirmOpen(false)
          setSignOutError(null)
        }}
        onConfirm={() => void performSignOut()}
      />
    </div>
  )
}
