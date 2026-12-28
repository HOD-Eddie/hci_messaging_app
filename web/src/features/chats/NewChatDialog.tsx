import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Dialog } from '../../components/Dialog'
import { Spinner } from '../../components/Spinner'
import { ApiError, apiRequest, rateLimitMessage } from '../../lib/api'
import styles from './Dialogs.module.css'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface NewChatDialogProps {
  open: boolean
  sheet?: boolean
  onClose: () => void
  onCreated: (conversationId: string) => void
}

export function NewChatDialog({ open, sheet = false, onClose, onCreated }: NewChatDialogProps) {
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const focusAfterResponseError = useRef(false)

  useEffect(() => {
    if (!open) {
      setEmail('')
      setEmailError(null)
      setFormError(null)
      setSubmitting(false)
      return
    }
    const timer = window.setTimeout(() => {
      inputRef.current?.focus()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [open])

  useEffect(() => {
    if (submitting || !focusAfterResponseError.current) return
    focusAfterResponseError.current = false
    inputRef.current?.focus()
  }, [submitting])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitting) return
    setFormError(null)
    const trimmed = email.trim()
    if (!trimmed) {
      setEmailError('Enter the email address of the person you want to message.')
      inputRef.current?.focus()
      return
    }
    if (!EMAIL_RE.test(trimmed)) {
      setEmailError('Enter a valid email address, like alex@example.com.')
      inputRef.current?.focus()
      return
    }
    setEmailError(null)
    setSubmitting(true)
    try {
      const res = await apiRequest<{ conversationId: string }>(
        '/api/conversations',
        {
          method: 'POST',
          body: { email: trimmed.toLowerCase() },
        }
      )
      setEmail('')
      onCreated(res.conversationId)
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 404 || err.code === 'NOT_FOUND') {
          setEmailError('No account matches that email.')
        } else if (err.status === 429) {
          setFormError(rateLimitMessage(err.retryAfterMs))
        } else if (err.code === 'INVALID_REQUEST') {
          setFormError(err.message)
        } else {
          setFormError(err.message)
        }
      } else {
        setFormError('Something went wrong. Try again.')
      }
      focusAfterResponseError.current = true
    } finally {
      setSubmitting(false)
    }
  }

  const describedBy =
    [
      emailError ? 'new-chat-email-error' : 'new-chat-email-hint',
      formError ? 'new-chat-form-error' : null,
    ]
      .filter(Boolean)
      .join(' ') || undefined

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titleId="new-chat-title"
      title="New chat"
      sheet={sheet}
    >
      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <p className={styles.intro}>
          Enter the email address of the person you want to message. If they
          have an account, we'll open your one-to-one chat.
        </p>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="new-chat-email">
            Email
          </label>
          <input
            ref={inputRef}
            id="new-chat-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="off"
            className={`${styles.input} ${emailError ? styles.inputError : ''}`}
            placeholder="alex@example.com"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value)
              if (emailError) setEmailError(null)
              if (formError) setFormError(null)
            }}
            aria-invalid={emailError ? 'true' : undefined}
            aria-describedby={describedBy}
            disabled={submitting}
            required
          />
          {emailError ? (
            <p id="new-chat-email-error" className={styles.fieldError} role="alert">
              {emailError}
            </p>
          ) : (
            <p id="new-chat-email-hint" className={styles.hint}>
              You can start a chat with anyone who has an HCI Messenger account.
            </p>
          )}
        </div>

        {formError && (
          <p id="new-chat-form-error" className={styles.formAlert} role="alert">
            {formError}
          </p>
        )}

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={styles.primaryButton}
            disabled={submitting}
            aria-busy={submitting}
            aria-describedby={
              [emailError ? 'new-chat-email-error' : null, formError ? 'new-chat-form-error' : null]
                .filter(Boolean)
                .join(' ') || undefined
            }
          >
            {submitting ? (
              <>
                <Spinner />
                Starting chat…
              </>
            ) : (
              'Start chat'
            )}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
