import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { Limits } from '@hci-messenger/shared'
import { SendIcon, SmileIcon } from '../../components/Icons'
import { useMediaQuery } from '../../lib/hooks'
import styles from './Composer.module.css'

const EmojiPicker = lazy(() => import('./EmojiPicker'))

const MAX_TEXTAREA_HEIGHT = 216

interface ComposerProps {
  conversationId: string
  otherName: string
  offline: boolean
  onSend: (text: string) => boolean | void
}

export function Composer({
  conversationId,
  otherName,
  offline,
  onSend,
}: ComposerProps) {
  const [text, setText] = useState('')
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [pickerMounted, setPickerMounted] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const emojiWrapRef = useRef<HTMLDivElement>(null)

  const compact = useMediaQuery('(max-width: 767px)')
  const coarse = useMediaQuery('(pointer: coarse)')
  const enterInsertsNewline = compact || coarse

  const firstName = otherName.trim().split(/\s+/)[0] || otherName
  const inputId = `composer-input-${conversationId}`
  const hintId = `composer-hint-${conversationId}`

  const trimmedEmpty = text.trim().length === 0
  const overBy = text.length - Limits.maxMessageLength
  const remaining = Limits.maxMessageLength - text.length
  const canSend = !trimmedEmpty && overBy <= 0

  let hint = ''
  let hintIsError = false
  if (overBy > 0) {
    hint = `Your message is ${overBy} ${
      overBy === 1 ? 'character' : 'characters'
    } over the 4,000-character limit.`
    hintIsError = true
  } else if (remaining <= Limits.counterThreshold) {
    hint = `${remaining.toLocaleString('en-US')} characters left`
  } else if (trimmedEmpty) {
    hint = 'Type a message to send'
  }

  useLayoutEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    const nextHeight = Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT)
    el.style.height = `${Math.max(48, nextHeight)}px`
    el.style.overflowY = el.scrollHeight > MAX_TEXTAREA_HEIGHT ? 'auto' : 'hidden'
  }, [text])

  useEffect(() => {
    if (!emojiOpen) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (target && emojiWrapRef.current?.contains(target)) return
      setEmojiOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [emojiOpen])

  useEffect(() => {
    setEmojiOpen(false)
    setText('')
  }, [conversationId])

  function submit() {
    if (!canSend) return
    const outgoing = text.trim()
    const accepted = onSend(outgoing)
    if (accepted === false) {
      textareaRef.current?.focus()
      return
    }
    setText('')
    setEmojiOpen(false)
    textareaRef.current?.focus()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey) return
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (enterInsertsNewline) return
    event.preventDefault()
    submit()
  }

  function openEmoji() {
    setPickerMounted(true)
    setEmojiOpen((value) => !value)
  }

  function insertEmoji(emoji: string) {
    const el = textareaRef.current
    const start = el?.selectionStart ?? text.length
    const end = el?.selectionEnd ?? text.length
    const next = text.slice(0, start) + emoji + text.slice(end)
    const caret = start + emoji.length
    setText(next)
    setEmojiOpen(false)
    window.requestAnimationFrame(() => {
      const target = textareaRef.current
      target?.focus()
      target?.setSelectionRange(caret, caret)
    })
  }

  function closeEmoji() {
    setEmojiOpen(false)
    textareaRef.current?.focus()
  }

  return (
    <div className={styles.composer}>
      <div className={styles.hintRow}>
        <span
          id={hintId}
          className={`${styles.hint} ${hintIsError ? styles.hintError : ''}`}
        >
          {hint}
        </span>
      </div>
      {offline && (
        <p className={styles.offlineNotice}>
          You're offline. Messages will send when you reconnect.
        </p>
      )}
      <div className={styles.row}>
        <div className={styles.emojiWrap} ref={emojiWrapRef}>
          <button
            type="button"
            className={styles.emojiButton}
            onClick={openEmoji}
            aria-label="Insert emoji"
            aria-haspopup="dialog"
            aria-expanded={emojiOpen}
          >
            <SmileIcon size={22} />
          </button>
          {emojiOpen && pickerMounted && (
            <Suspense
              fallback={
                <div className={styles.pickerLoading} role="status">
                  Loading emoji…
                </div>
              }
            >
              <EmojiPicker onSelect={insertEmoji} onClose={closeEmoji} />
            </Suspense>
          )}
        </div>
        <label htmlFor={inputId} className="sr-only">
          Message {firstName}
        </label>
        <textarea
          ref={textareaRef}
          id={inputId}
          className={styles.textarea}
          rows={1}
          value={text}
          placeholder={`Message ${firstName}`}
          aria-label={`Message ${firstName}`}
          aria-describedby={hint ? hintId : undefined}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKeyDown}
          autoComplete="off"
          enterKeyHint={enterInsertsNewline ? 'enter' : 'send'}
        />
        <button
          type="button"
          className={styles.sendButton}
          aria-label="Send"
          aria-disabled={canSend ? undefined : 'true'}
          aria-describedby={hint ? hintId : undefined}
          title={canSend ? 'Send' : hint}
          onMouseDown={(event) => event.preventDefault()}
          onClick={submit}
        >
          <SendIcon size={20} />
        </button>
      </div>
    </div>
  )
}
