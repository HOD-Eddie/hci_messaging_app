import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError, apiRequest, rateLimitMessage } from '../../lib/api'
import { sessionQueryKey } from '../../lib/session'
import { useChatStore } from '../../lib/chatStore'
import type { AuthUser } from '../../lib/types'
import { Spinner } from '../../components/Spinner'
import styles from './Settings.module.css'

interface AccountSettingsProps {
  user: AuthUser
  onRequestSignOut: () => void
}

export function AccountSettings({ user, onRequestSignOut }: AccountSettingsProps) {
  const queryClient = useQueryClient()
  const unsentCount = useChatStore((s) => s.outboxOrder.length)
  const [name, setName] = useState(user.displayName)
  const [nameError, setNameError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setName(user.displayName)
  }, [user.displayName])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitting) return
    setFormError(null)
    setStatus(null)
    const trimmed = name.trim()
    if (!trimmed) {
      setNameError('Enter a display name.')
      nameRef.current?.focus()
      return
    }
    if (trimmed.length > 64) {
      setNameError('Keep your display name to 64 characters or fewer.')
      nameRef.current?.focus()
      return
    }
    setNameError(null)
    setSubmitting(true)
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/account', {
        method: 'PATCH',
        body: { displayName: trimmed },
      })
      queryClient.setQueryData(sessionQueryKey, res.user)
      setName(res.user.displayName)
      setStatus('Display name saved.')
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setFormError(rateLimitMessage(err.retryAfterMs))
        } else {
          setFormError(err.message)
        }
      } else {
        setFormError('Something went wrong. Try again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div>
      <h3 className={styles.sectionTitle}>Account</h3>
      <p className={styles.sectionLead}>
        Manage how you appear in conversations and sign out on this device.
      </p>

      <form className={styles.accountForm} onSubmit={handleSubmit} noValidate>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="account-display-name">
            Display name
          </label>
          <input
            ref={nameRef}
            id="account-display-name"
            name="displayName"
            type="text"
            autoComplete="name"
            maxLength={64}
            className={`${styles.input} ${nameError ? styles.inputError : ''}`}
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              if (nameError) setNameError(null)
              if (status) setStatus(null)
            }}
            aria-invalid={nameError ? 'true' : undefined}
            aria-describedby={
              nameError
                ? 'account-name-error account-name-hint'
                : 'account-name-hint'
            }
            disabled={submitting}
            required
          />
          <p id="account-name-hint" className={styles.hint}>
            This is the name other people see in your conversations.
          </p>
          {nameError && (
            <p id="account-name-error" className={styles.fieldError} role="alert">
              {nameError}
            </p>
          )}
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor="account-email">
            Email
          </label>
          <input
            id="account-email"
            name="email"
            type="email"
            className={styles.input}
            value={user.email}
            readOnly
            aria-describedby="account-email-hint"
          />
          <p id="account-email-hint" className={styles.hint}>
            Email can't be changed.
          </p>
        </div>

        {formError && (
          <p className={styles.formAlert} role="alert">
            {formError}
          </p>
        )}

        <div className={styles.formRowActions}>
          <button
            type="submit"
            className={styles.saveButton}
            disabled={submitting}
            aria-busy={submitting}
          >
            {submitting ? (
              <>
                <Spinner />
                Saving…
              </>
            ) : (
              'Save changes'
            )}
          </button>
          <p className={styles.inlineStatus} role="status">
            {status ?? ''}
          </p>
        </div>
      </form>

      <div className={styles.signOutBlock}>
        <h4 className={styles.subheading}>Sign out</h4>
        <p className={styles.signOutText}>
          Signing out ends this session and removes locally stored messages and
          queued sends from this device.
        </p>
        {unsentCount > 0 && (
          <p className={styles.unsentNote}>
            You have {unsentCount} unsent{' '}
            {unsentCount === 1 ? 'message' : 'messages'} on this device.
          </p>
        )}
        <button
          type="button"
          className={styles.signOutButton}
          onClick={onRequestSignOut}
        >
          Sign out
        </button>
      </div>
    </div>
  )
}
