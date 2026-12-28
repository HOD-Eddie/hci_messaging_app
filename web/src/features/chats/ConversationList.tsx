import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { useChatStore } from '../../lib/chatStore'
import {
  avatarHue,
  formatConversationTime,
  initialsFor,
} from '../../lib/format'
import type { AuthUser, Conversation } from '../../lib/types'
import { ChatIcon, PlusIcon } from '../../components/Icons'
import styles from './ConversationList.module.css'

interface ConversationListProps {
  user: AuthUser
  activeConversationId: string | null
  compact: boolean
  expanded: boolean
  asMain: boolean
  restoreFocusId: string | null
  onFocusRestored: () => void
  onSelect: (conversationId: string) => void
  onNewChat: () => void
  onOpenAccountMenu: () => void
}

interface RowData {
  conv: Conversation
  preview: string
  at: string
}

export function ConversationList({
  user,
  activeConversationId,
  compact,
  expanded,
  asMain,
  restoreFocusId,
  onFocusRestored,
  onSelect,
  onNewChat,
  onOpenAccountMenu,
}: ConversationListProps) {
  const conversations = useChatStore((s) => s.conversations)
  const outbox = useChatStore((s) => s.outbox)
  const outboxOrder = useChatStore((s) => s.outboxOrder)
  const connection = useChatStore((s) => s.connection)

  const [focusedId, setFocusedId] = useState<string | null>(null)
  const rowRefs = useRef(new Map<string, HTMLButtonElement>())
  const typeaheadRef = useRef({ text: '', lastAt: 0 })

  const rows = useMemo<RowData[]>(() => {
    const pendingByConversation = new Map<string, { text: string; at: string; order: number }>()
    for (const id of outboxOrder) {
      const record = outbox[id]
      if (!record) continue
      const existing = pendingByConversation.get(record.conversationId)
      if (
        !existing ||
        record.order > existing.order ||
        (record.order === existing.order && record.createdAt > existing.at)
      ) {
        pendingByConversation.set(record.conversationId, {
          text: record.text,
          at: record.createdAt,
          order: record.order,
        })
      }
    }
    return Object.values(conversations)
      .map((conv) => {
        let preview = conv.lastBody ?? ''
        let at = conv.lastAt ?? conv.createdAt
        const pending = pendingByConversation.get(conv.id)
        if (pending && (!conv.lastAt || pending.at >= conv.lastAt)) {
          preview = pending.text
          at = pending.at
        }
        return {
          conv,
          preview: preview.replace(/\s+/g, ' ').trim(),
          at,
        }
      })
      .sort((a, b) => {
        const byActivity = b.at.localeCompare(a.at)
        if (byActivity !== 0) return byActivity
        return b.conv.createdAt.localeCompare(a.conv.createdAt)
      })
  }, [conversations, outbox, outboxOrder])

  const rowIds = useMemo(() => rows.map((row) => row.conv.id), [rows])
  const hasFocused = focusedId !== null && rowIds.includes(focusedId)
  const hasActive = activeConversationId !== null && rowIds.includes(activeConversationId)
  const tabbableId = hasFocused
    ? focusedId
    : hasActive
      ? activeConversationId
      : (rowIds[0] ?? null)

  function focusRow(id: string) {
    const el = rowRefs.current.get(id)
    if (el) {
      el.focus()
      setFocusedId(id)
    }
  }

  useEffect(() => {
    if (!restoreFocusId) return
    const el = rowRefs.current.get(restoreFocusId)
    if (el) {
      el.focus()
      setFocusedId(restoreFocusId)
    }
    onFocusRestored()
  }, [restoreFocusId, rows, onFocusRestored])

  function handleListKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    if (rows.length === 0) return
    const target = event.target as HTMLElement
    const rowEl = target.closest<HTMLElement>('[data-conversation-id]')
    const currentId = rowEl?.dataset.conversationId
    const currentIndex = Math.max(
      0,
      rowIds.findIndex((id) => id === currentId)
    )

    if (
      event.key === 'ArrowDown' ||
      event.key === 'ArrowUp' ||
      event.key === 'Home' ||
      event.key === 'End'
    ) {
      event.preventDefault()
      let nextIndex = currentIndex
      if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1) % rows.length
      else if (event.key === 'ArrowUp') {
        nextIndex = (currentIndex - 1 + rows.length) % rows.length
      } else if (event.key === 'Home') nextIndex = 0
      else nextIndex = rows.length - 1
      const nextId = rowIds[nextIndex]
      if (nextId) focusRow(nextId)
      return
    }

    if (
      event.key.length === 1 &&
      event.key !== ' ' &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      const now = Date.now()
      const state = typeaheadRef.current
      if (now - state.lastAt > 700) state.text = ''
      state.text += event.key.toLowerCase()
      state.lastAt = now
      const offset = state.text.length === 1 ? 1 : 0
      for (let step = 0; step < rows.length; step += 1) {
        const index = (currentIndex + offset + step) % rows.length
        const row = rows[index]
        if (!row) continue
        const name = (row.conv.otherUserName ?? '').toLowerCase()
        if (name.startsWith(state.text)) {
          event.preventDefault()
          focusRow(row.conv.id)
          return
        }
      }
    }
  }

  function ariaLabelFor(row: RowData): string {
    const name = row.conv.otherUserName ?? 'Conversation'
    if (row.conv.unread > 0) return `${name}, ${row.conv.unread} unread`
    return `${name}, no unread messages`
  }

  const Wrapper = asMain ? 'main' : 'aside'
  const offline = connection === 'offline'
  const avatarStyle = {
    background: `hsl(${avatarHue(user.id)} 50% 84%)`,
    color: `hsl(${avatarHue(user.id)} 56% 24%)`,
  }

  return (
    <Wrapper
      id={asMain ? 'chat-main' : undefined}
      className={`${styles.listPane} ${compact ? styles.listPaneCompact : ''}`}
      aria-label={asMain ? 'Chats' : 'Conversations'}
      tabIndex={asMain ? -1 : undefined}
    >
      <h1 className="sr-only">HCI Messenger chats</h1>
      <div className={styles.listHeader}>
        {!expanded && (
          <button
            type="button"
            className={styles.accountButton}
            onClick={onOpenAccountMenu}
            aria-label="Account and navigation"
            aria-haspopup="dialog"
          >
            <span className={styles.accountAvatar} style={avatarStyle} aria-hidden="true">
              {initialsFor(user.displayName)}
            </span>
          </button>
        )}
        <h2 className={styles.headerTitle}>Chats</h2>
        {offline && (
          <span className={styles.offlineChip}>
            <span className={styles.offlineDot} aria-hidden="true" />
            Offline
          </span>
        )}
        <span className={styles.headerSpacer} />
        {expanded && (
          <button
            type="button"
            className={styles.newChatButton}
            onClick={onNewChat}
            aria-label="New chat"
          >
            <PlusIcon size={22} />
          </button>
        )}
      </div>

      {rows.length === 0 ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden="true">
            <ChatIcon size={26} />
          </span>
          <p className={styles.emptyTitle}>No conversations yet</p>
          <p className={styles.emptyText}>
            Start a chat by entering the email address of someone you want to
            message.
          </p>
          <button type="button" className={styles.startButton} onClick={onNewChat}>
            Start a chat
          </button>
        </div>
      ) : (
        <div className={styles.listScroll}>
          <ul
            className={styles.list}
            onKeyDown={handleListKeyDown}
            aria-label="Conversation list"
          >
            {rows.map((row) => {
              const { conv } = row
              const name = conv.otherUserName ?? 'Conversation'
              const active = conv.id === activeConversationId
              const unread = conv.unread
              const hue = avatarHue(conv.otherUserId ?? conv.id)
              const preview = row.preview || 'No messages yet'
              const timeLabel = formatConversationTime(row.at)
              return (
                <li key={conv.id} className={styles.listItem}>
                  <button
                    type="button"
                    ref={(el) => {
                      if (el) rowRefs.current.set(conv.id, el)
                      else rowRefs.current.delete(conv.id)
                    }}
                    data-conversation-id={conv.id}
                    className={`${styles.row} ${active ? styles.rowActive : ''} ${
                      unread > 0 ? styles.rowUnread : ''
                    }`}
                    tabIndex={conv.id === tabbableId ? 0 : -1}
                    aria-current={active ? 'true' : undefined}
                    aria-label={ariaLabelFor(row)}
                    onClick={() => {
                      setFocusedId(conv.id)
                      onSelect(conv.id)
                    }}
                    onFocus={() => setFocusedId(conv.id)}
                  >
                    <span
                      className={styles.avatar}
                      aria-hidden="true"
                      style={{
                        background: `hsl(${hue} 52% 84%)`,
                        color: `hsl(${hue} 58% 24%)`,
                      }}
                    >
                      {initialsFor(name)}
                    </span>
                    <span className={styles.rowMain}>
                      <span className={styles.rowTop}>
                        <span className={styles.rowName}>{name}</span>
                        <time className={styles.rowTime} dateTime={row.at}>
                          {timeLabel}
                        </time>
                      </span>
                      <span className={styles.rowBottom}>
                        <span className={styles.preview}>{preview}</span>
                        {unread > 0 && (
                          <>
                            <span className={styles.unreadDot} aria-hidden="true" />
                            <span className={styles.badge} aria-hidden="true">
                              {unread > 99 ? '99+' : unread}
                            </span>
                          </>
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {!expanded && (
        <button
          type="button"
          className={styles.fab}
          onClick={onNewChat}
          aria-label="New chat"
        >
          <PlusIcon size={26} />
        </button>
      )}
    </Wrapper>
  )
}
