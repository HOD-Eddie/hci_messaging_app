import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { OutboxRecord } from '../../lib/idb'
import type { Message } from '../../lib/types'
import { useChatStore } from '../../lib/chatStore'
import { announce } from '../../lib/announce'
import { copyToClipboard } from '../../lib/clipboard'
import {
  avatarHue,
  dayKey,
  formatDateDivider,
  formatFullTimestamp,
  formatMessageTime,
  initialsFor,
} from '../../lib/format'
import { LinkifiedText } from '../../lib/linkify'
import { DelayedLoader } from '../../components/Spinner'
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckIcon,
  ClockIcon,
} from '../../components/Icons'
import { Composer } from './Composer'
import { MessageDetailsDialog } from './MessageDetailsDialog'
import styles from './Thread.module.css'

const EMPTY_MESSAGES: Message[] = []
const GROUP_WINDOW_MS = 5 * 60 * 1000

type RawItem =
  | {
      kind: 'confirmed'
      message: Message
      senderKey: string
      at: number
      iso: string
    }
  | {
      kind: 'pending'
      record: OutboxRecord
      senderKey: string
      at: number
      iso: string
    }

type DisplayEntry =
  | { kind: 'date'; key: string; label: string }
  | {
      kind: 'message'
      key: string
      raw: RawItem
      groupStart: boolean
      groupEnd: boolean
      showSent: boolean
    }

function pendingStatusLabel(record: OutboxRecord): string {
  if (record.status === 'failed') return 'Not sent.'
  if (record.status === 'sending') return 'Sending…'
  return 'Waiting for connection'
}

interface ThreadProps {
  conversationId: string
  compact: boolean
  onBack: () => void
}

export function Thread({ conversationId, compact, onBack }: ThreadProps) {
  const ownerId = useChatStore((s) => s.ownerId) ?? ''
  const conv = useChatStore((s) => s.conversations[conversationId])
  const confirmed = useChatStore(
    (s) => s.messagesByConversation[conversationId] ?? EMPTY_MESSAGES
  )
  const loaded = useChatStore((s) => s.loadedConversations[conversationId] ?? false)
  const hasMoreOlder = useChatStore((s) => s.hasMoreOlder[conversationId] ?? false)
  const loadingOlder = useChatStore((s) => s.loadingOlder[conversationId] ?? false)
  const outbox = useChatStore((s) => s.outbox)
  const outboxOrder = useChatStore((s) => s.outboxOrder)
  const connection = useChatStore((s) => s.connection)
  const windowFocused = useChatStore((s) => s.windowFocused)
  const activeConversationId = useChatStore((s) => s.activeConversationId)

  const refreshConversations = useChatStore((s) => s.refreshConversations)
  const loadLatestMessages = useChatStore((s) => s.loadLatestMessages)
  const loadOlderMessages = useChatStore((s) => s.loadOlderMessages)
  const markRead = useChatStore((s) => s.markRead)
  const sendMessage = useChatStore((s) => s.sendMessage)
  const retryMessage = useChatStore((s) => s.retryMessage)
  const deleteOutboxMessage = useChatStore((s) => s.deleteOutboxMessage)

  const [checkingConversation, setCheckingConversation] = useState(false)
  const [checkedConversation, setCheckedConversation] = useState(false)
  const [loadingMessages, setLoadingMessages] = useState(!loaded)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [showNewPill, setShowNewPill] = useState(false)
  const [detailsMessage, setDetailsMessage] = useState<Message | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [clock, setClock] = useState(() => Date.now())

  const headingRef = useRef<HTMLHeadingElement>(null)
  const focusedHeadingFor = useRef<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const pinnedRef = useRef(true)
  const scrollStateRef = useRef({ conversationId: '', lastKey: '', initialized: false })
  const pendingAnchorRef = useRef<{
    prevHeight: number
    prevTop: number
    prevFirstId: string
  } | null>(null)
  const copyTimerRef = useRef<number | undefined>(undefined)

  useEffect(() => {
    return () => window.clearTimeout(copyTimerRef.current)
  }, [])

  const pending = useMemo(() => {
    const records: OutboxRecord[] = []
    for (const id of outboxOrder) {
      const record = outbox[id]
      if (record && record.conversationId === conversationId) records.push(record)
    }
    records.sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt))
    return records
  }, [outbox, outboxOrder, conversationId])

  const rateLimitedUntil = pending.reduce(
    (max, record) =>
      record.status === 'failed' && record.retryAt
        ? Math.max(max, record.retryAt)
        : max,
    0
  )

  useEffect(() => {
    if (rateLimitedUntil <= Date.now()) {
      setClock(Date.now())
      return
    }
    const timer = window.setInterval(() => {
      const now = Date.now()
      setClock(now)
      if (now >= rateLimitedUntil) window.clearInterval(timer)
    }, 500)
    return () => window.clearInterval(timer)
  }, [rateLimitedUntil])

  // Record when the first optimistic paint for a newly submitted message lands.
  const lastPendingOrder = pending.reduce(
    (max, record) => Math.max(max, record.order),
    -1
  )
  const paintedOrderRef = useRef(-1)
  useLayoutEffect(() => {
    if (lastPendingOrder > paintedOrderRef.current) {
      paintedOrderRef.current = lastPendingOrder
      try {
        performance.mark('hci:send:pending-paint')
      } catch {
        // performance API unavailable
      }
    }
  }, [lastPendingOrder])

  const rawItems = useMemo<RawItem[]>(() => {
    const items: RawItem[] = []
    for (const message of confirmed) {
      items.push({
        kind: 'confirmed',
        message,
        senderKey: message.senderId,
        at: new Date(message.createdAt).getTime(),
        iso: message.createdAt,
      })
    }
    for (const record of pending) {
      items.push({
        kind: 'pending',
        record,
        senderKey: ownerId,
        at: new Date(record.createdAt).getTime(),
        iso: record.createdAt,
      })
    }
    return items
  }, [confirmed, pending, ownerId])

  const entries = useMemo<DisplayEntry[]>(() => {
    const result: DisplayEntry[] = []
    let currentDay = ''
    let index = 0
    while (index < rawItems.length) {
      const clusterStart = index
      let clusterEnd = index
      while (clusterEnd + 1 < rawItems.length) {
        const current = rawItems[clusterEnd]
        const next = rawItems[clusterEnd + 1]
        if (!current || !next) break
        const currentDayKey = dayKey(current.iso)
        const nextDayKey = dayKey(next.iso)
        if (currentDayKey !== nextDayKey) break
        if (current.senderKey !== next.senderKey) break
        const earlier = current.at <= next.at ? current : next
        const later = current.at <= next.at ? next : current
        if (later.at - earlier.at > GROUP_WINDOW_MS) break
        clusterEnd += 1
      }
      const first = rawItems[clusterStart]
      if (first) {
        const firstDay = dayKey(first.iso)
        if (firstDay !== currentDay) {
          currentDay = firstDay
          result.push({
            kind: 'date',
            key: `date-${firstDay}-${clusterStart}`,
            label: formatDateDivider(first.iso),
          })
        }
      }
      let lastOwnIndex = -1
      for (let i = clusterStart; i <= clusterEnd; i += 1) {
        const item = rawItems[i]
        if (
          item &&
          (item.kind === 'pending' ||
            (item.kind === 'confirmed' && item.senderKey === ownerId))
        ) {
          lastOwnIndex = i
        }
      }
      for (let i = clusterStart; i <= clusterEnd; i += 1) {
        const item = rawItems[i]
        if (!item) continue
        const key =
          item.kind === 'confirmed'
            ? `m-${item.message.id}`
            : `p-${item.record.clientMessageId}`
        result.push({
          kind: 'message',
          key,
          raw: item,
          groupStart: i === clusterStart,
          groupEnd: i === clusterEnd,
          showSent: i === lastOwnIndex,
        })
      }
      index = clusterEnd + 1
    }
    return result
  }, [rawItems, ownerId])

  const otherName = conv?.otherUserName ?? 'this person'
  const firstName = otherName.trim().split(/\s+/)[0] || otherName

  // Resolve deep links whose conversation is not in the local cache yet.
  useEffect(() => {
    if (conv) {
      setCheckedConversation(true)
      return
    }
    let cancelled = false
    setCheckingConversation(true)
    void refreshConversations().finally(() => {
      if (cancelled) return
      setCheckingConversation(false)
      setCheckedConversation(true)
    })
    return () => {
      cancelled = true
    }
  }, [conv, conversationId, refreshConversations])

  // Load the latest 50 messages when this conversation has not been loaded yet.
  useEffect(() => {
    if (!conv || loaded) {
      if (loaded) setLoadingMessages(false)
      return
    }
    let cancelled = false
    setLoadingMessages(true)
    void loadLatestMessages(conversationId).finally(() => {
      if (!cancelled) setLoadingMessages(false)
    })
    return () => {
      cancelled = true
    }
  }, [conv, loaded, conversationId, loadLatestMessages, loadAttempt])

  // On compact layouts, selecting a conversation moves focus to the thread heading.
  useEffect(() => {
    if (!compact || !conv) return
    if (focusedHeadingFor.current === conversationId) return
    focusedHeadingFor.current = conversationId
    const timer = window.setTimeout(() => {
      headingRef.current?.focus()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [compact, conv, conversationId])

  const lastConfirmedSeq =
    confirmed.length > 0 ? (confirmed[confirmed.length - 1]?.seq ?? 0) : 0

  // Mark the thread read whenever it is visible and focused.
  useEffect(() => {
    if (!conv || !loaded) return
    if (activeConversationId !== conversationId) return
    if (!windowFocused || document.visibilityState !== 'visible') return
    markRead(conversationId)
  }, [
    conv,
    loaded,
    lastConfirmedSeq,
    pending.length,
    activeConversationId,
    windowFocused,
    markRead,
    conversationId,
  ])

  const lastRaw = rawItems[rawItems.length - 1]
  const lastKey = !lastRaw
    ? ''
    : lastRaw.kind === 'confirmed'
      ? `m-${lastRaw.message.id}`
      : `p-${lastRaw.record.clientMessageId}`

  // Keep the viewport pinned to the bottom unless the reader scrolled up.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const state = scrollStateRef.current
    if (state.conversationId !== conversationId) {
      state.conversationId = conversationId
      state.lastKey = lastKey
      state.initialized = rawItems.length > 0
      pinnedRef.current = true
      setShowNewPill(false)
      if (rawItems.length > 0) el.scrollTop = el.scrollHeight
      return
    }
    if (rawItems.length === 0) {
      state.lastKey = ''
      state.initialized = false
      return
    }
    if (state.lastKey !== lastKey) {
      const lastIsPending = lastRaw?.kind === 'pending'
      const lastIsIncoming =
        lastRaw?.kind === 'confirmed' && lastRaw.message.senderId !== ownerId
      if (!state.initialized) {
        state.initialized = true
        pinnedRef.current = true
        setShowNewPill(false)
        el.scrollTop = el.scrollHeight
      } else if (pinnedRef.current || lastIsPending) {
        pinnedRef.current = true
        setShowNewPill(false)
        el.scrollTop = el.scrollHeight
      } else if (lastIsIncoming) {
        setShowNewPill(true)
      }
    }
    state.lastKey = lastKey
  }, [rawItems, lastKey, lastRaw, conversationId, ownerId])

  const firstConfirmedId = confirmed[0]?.id ?? ''

  // Preserve the anchored message's pixel position after prepending older messages.
  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current
    const el = scrollRef.current
    if (!anchor || !el) return
    if (anchor.prevFirstId === firstConfirmedId) return
    pendingAnchorRef.current = null
    const delta = el.scrollHeight - anchor.prevHeight
    if (delta > 0) el.scrollTop = anchor.prevTop + delta
  }, [firstConfirmedId])

  function handleScroll() {
    const el = scrollRef.current
    if (!el) return
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight
    const near = distance <= 80
    pinnedRef.current = near
    if (near && showNewPill) setShowNewPill(false)
  }

  function scrollToBottom(smooth: boolean) {
    const el = scrollRef.current
    if (!el) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    pinnedRef.current = true
    setShowNewPill(false)
    if (smooth && !reduce) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
    } else {
      el.scrollTop = el.scrollHeight
    }
  }

  function handleLoadOlder() {
    const el = scrollRef.current
    if (el) {
      pendingAnchorRef.current = {
        prevHeight: el.scrollHeight,
        prevTop: el.scrollTop,
        prevFirstId: firstConfirmedId,
      }
    }
    void loadOlderMessages(conversationId)
  }

  async function handleCopy(record: OutboxRecord) {
    const ok = await copyToClipboard(record.text)
    if (!ok) {
      announce('Could not copy message.')
      return
    }
    setCopiedId(record.clientMessageId)
    announce('Message copied.')
    window.clearTimeout(copyTimerRef.current)
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedId((current) =>
        current === record.clientMessageId ? null : current
      )
    }, 1600)
  }

  if (!conv) {
    const offline = connection === 'offline'
    return (
      <section className={styles.thread} aria-label="Conversation">
        {compact && (
          <header className={styles.header}>
            <div className={styles.headerInner}>
              <button
                type="button"
                className={styles.backButton}
                onClick={onBack}
                aria-label="Back to chats"
              >
                <ArrowLeftIcon size={20} />
                Back
              </button>
              <h2 className={styles.headerTitle}>Conversation</h2>
            </div>
          </header>
        )}
        <div className={styles.body}>
          {!checkedConversation && checkingConversation ? (
            <DelayedLoader active label="Opening conversation…" />
          ) : !checkedConversation ? (
            <DelayedLoader active label="Opening conversation…" />
          ) : (
            <div className={styles.stateBox}>
              <h2 className={styles.stateTitle}>
                {offline ? "You're offline" : 'Conversation not found'}
              </h2>
              <p className={styles.stateText}>
                {offline
                  ? "This conversation isn't saved on this device yet. Reconnect to load it."
                  : "This conversation doesn't exist or you no longer have access to it."}
              </p>
              <button type="button" className={styles.stateButton} onClick={onBack}>
                Back to chats
              </button>
            </div>
          )}
        </div>
      </section>
    )
  }

  const hasAny = rawItems.length > 0
  const offline = connection === 'offline'

  let bodyContent: ReactNode
  if (!loaded) {
    if (loadingMessages) {
      bodyContent = <DelayedLoader active label="Loading messages…" />
    } else {
      bodyContent = (
        <div className={styles.stateBox}>
          <p className={styles.stateText}>
            {offline
              ? "You're offline. Messages will load when you reconnect."
              : "Messages couldn't load right now."}
          </p>
          <button
            type="button"
            className={styles.stateButton}
            onClick={() => setLoadAttempt((value) => value + 1)}
          >
            Try again
          </button>
        </div>
      )
    }
  } else if (!hasAny) {
    bodyContent = (
      <div className={styles.emptyThread}>
        <p className={styles.emptyThreadText}>
          This is the start of your conversation with {otherName}. Say hello.
        </p>
      </div>
    )
  } else {
    bodyContent = (
      <div
        className={styles.scrollArea}
        ref={scrollRef}
        onScroll={handleScroll}
      >
        {loadingOlder && (
          <div
            className={styles.topProgress}
            role="progressbar"
            aria-label="Loading earlier messages"
          >
            <span className={styles.topProgressBar} />
          </div>
        )}
        <div className={styles.messagesColumn}>
          <div
            className={styles.logRegion}
            role="log"
            aria-label={`Messages with ${otherName}`}
            aria-live="polite"
            aria-relevant="additions"
            aria-atomic="false"
          >
          <ol className={styles.messageList}>
            {hasMoreOlder ? (
              <li className={styles.loadOlderRow}>
                <button
                  type="button"
                  className={styles.loadOlderButton}
                  onClick={handleLoadOlder}
                  disabled={loadingOlder}
                >
                  {loadingOlder ? 'Loading earlier messages…' : 'Load earlier messages'}
                </button>
              </li>
            ) : (
              <li className={styles.beginning}>Beginning of conversation</li>
            )}
            {entries.map((entry) => {
              if (entry.kind === 'date') {
                return (
                  <li key={entry.key} className={styles.dayDivider}>
                    <span className={styles.datePill}>{entry.label}</span>
                  </li>
                )
              }
              const raw = entry.raw
              const isPending = raw.kind === 'pending'
              const isOwn = isPending || raw.message.senderId === ownerId
              const fullTime = formatFullTimestamp(raw.iso)
              let ariaStatus = isOwn ? 'Sent' : 'Received'
              if (isPending) ariaStatus = pendingStatusLabel(raw.record)
              const ariaLabel = isPending
                ? `You, ${fullTime}, ${ariaStatus}`
                : `${isOwn ? 'You' : otherName}, ${fullTime}, ${ariaStatus}`
              const text = isPending ? raw.record.text : raw.message.body
              const failed = isPending && raw.record.status === 'failed'
              const bubbleClass = [
                styles.bubble,
                failed ? styles.bubbleFailed : '',
                entry.groupStart ? '' : styles.bubbleGrouped,
                entry.groupEnd ? styles.bubbleGroupEnd : '',
              ]
                .filter(Boolean)
                .join(' ')
              const itemClass = [
                styles.msgItem,
                isOwn ? styles.msgOwn : styles.msgIncoming,
                entry.groupStart ? styles.msgGroupStart : '',
              ]
                .filter(Boolean)
                .join(' ')

              return (
                <li key={entry.key} className={itemClass} aria-label={ariaLabel}>
                  <div className={bubbleClass}>
                    <p className={styles.bubbleText}>
                      <LinkifiedText text={text} />
                    </p>
                    {isPending ? (
                      <div className={styles.pendingMeta}>
                        {failed ? (
                          <AlertTriangleIcon size={14} />
                        ) : (
                          <ClockIcon size={14} />
                        )}
                        <span>{ariaStatus}</span>
                      </div>
                    ) : (
                      entry.groupEnd && (
                        <div className={styles.metaRow}>
                          <button
                            type="button"
                            className={styles.metaButton}
                            onClick={() => setDetailsMessage(raw.message)}
                            aria-haspopup="dialog"
                            aria-label={`Message details: ${
                              isOwn ? 'sent' : `from ${otherName}`
                            }, ${fullTime}${isOwn ? ', Sent' : ''}`}
                          >
                            <time dateTime={raw.message.createdAt}>
                              {formatMessageTime(raw.message.createdAt)}
                            </time>
                            {isOwn && entry.showSent && (
                              <span className={styles.metaStatus}>
                                <CheckIcon size={13} />
                                Sent
                              </span>
                            )}
                          </button>
                        </div>
                      )
                    )}
                  </div>
                  {isPending && raw.record.status === 'failed' && (
                    <div
                      className={styles.failedActions}
                      role="group"
                      aria-label="Not sent message actions"
                    >
                      {raw.record.retryAt !== undefined &&
                        raw.record.retryAt > clock && (
                          <span className={styles.retryCountdown}>
                            Try again in{' '}
                            {Math.max(
                              1,
                              Math.ceil((raw.record.retryAt - clock) / 1000)
                            )}{' '}
                            s
                          </span>
                        )}
                      <button
                        type="button"
                        className={styles.actionButton}
                        disabled={
                          raw.record.retryAt !== undefined &&
                          raw.record.retryAt > clock
                        }
                        onClick={() => retryMessage(raw.record.clientMessageId)}
                      >
                        Retry
                      </button>
                      <span className={styles.actionDot} aria-hidden="true">
                        ·
                      </span>
                      <button
                        type="button"
                        className={styles.actionButton}
                        onClick={() => void handleCopy(raw.record)}
                      >
                        {copiedId === raw.record.clientMessageId ? 'Copied' : 'Copy'}
                      </button>
                      <span className={styles.actionDot} aria-hidden="true">
                        ·
                      </span>
                      <button
                        type="button"
                        className={`${styles.actionButton} ${styles.actionButtonDanger}`}
                        onClick={() =>
                          deleteOutboxMessage(raw.record.clientMessageId)
                        }
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
          </div>
        </div>
      </div>
    )
  }

  return (
    <section className={styles.thread} aria-label={`Conversation with ${otherName}`}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          {compact && (
            <button
              type="button"
              className={styles.backButton}
              onClick={onBack}
              aria-label="Back to chats"
            >
              <ArrowLeftIcon size={20} />
              Back
            </button>
          )}
          <span
            className={styles.headerAvatar}
            aria-hidden="true"
            style={{
              background: `hsl(${avatarHue(conv.otherUserId ?? conv.id)} 52% 84%)`,
              color: `hsl(${avatarHue(conv.otherUserId ?? conv.id)} 58% 24%)`,
            }}
          >
            {initialsFor(otherName)}
          </span>
          <h2
            ref={headingRef}
            className={styles.headerTitle}
            tabIndex={-1}
          >
            {otherName}
          </h2>
        </div>
      </header>

      <div className={styles.body}>
        {bodyContent}
        {showNewPill && loaded && hasAny && (
          <button
            type="button"
            className={styles.newPill}
            onClick={() => scrollToBottom(true)}
          >
            New messages
          </button>
        )}
      </div>

      <footer className={styles.composerDock}>
        <Composer
          conversationId={conversationId}
          otherName={firstName}
          offline={offline}
          onSend={(text) => sendMessage(conversationId, text)}
        />
      </footer>

      <MessageDetailsDialog
        message={detailsMessage}
        own={detailsMessage?.senderId === ownerId}
        otherName={otherName}
        sheet={compact}
        onClose={() => setDetailsMessage(null)}
      />
    </section>
  )
}
