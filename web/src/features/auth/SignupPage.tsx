import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { AuthLayout } from './AuthLayout'
import styles from './Auth.module.css'
import { ApiError, apiRequest, rateLimitMessage } from '../../lib/api'
import { safeNextPath, sessionQueryKey, useSession } from '../../lib/session'
import { Spinner } from '../../components/Spinner'
import { EyeIcon, EyeOffIcon } from '../../components/Icons'
import type { AuthUser } from '../../lib/types'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface FieldErrors {
  name?: string
  email?: string
  password?: string
}

function passwordStrength(value: string): {
  score: 0 | 1 | 2 | 3
  label: string
  tone: 'weak' | 'fair' | 'strong'
} {
  if (value.length < 12) {
    const score = value.length >= 8 ? 1 : 0
    return { score: score as 0 | 1, label: 'Too short — use at least 12 characters', tone: 'weak' }
  }
  let points = 1
  if (value.length >= 16) points += 1
  const variety =
    (/[a-z]/.test(value) ? 1 : 0) +
    (/[A-Z]/.test(value) ? 1 : 0) +
    (/\d/.test(value) ? 1 : 0) +
    (/[^A-Za-z0-9]/.test(value) ? 1 : 0)
  if (variety >= 3) points += 1
  if (value.length >= 20 && variety >= 3) points = 3
  const score = Math.min(3, points) as 1 | 2 | 3
  if (score === 1) return { score, label: 'Fair — add length or variety', tone: 'fair' }
  if (score === 2) return { score, label: 'Good password', tone: 'fair' }
  return { score, label: 'Strong password', tone: 'strong' }
}

export default function SignupPage() {
  const [searchParams] = useSearchParams()
  const next = safeNextPath(searchParams.get('next'))
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: sessionUser } = useSession()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)

  const nameRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const passwordTouched = useRef(false)
  const focusAfterResponseError = useRef<'email' | null>(null)

  const target = next ?? '/app'

  useEffect(() => {
    if (password && !passwordTouched.current) {
      passwordTouched.current = true
    }
  }, [password])

  useEffect(() => {
    if (submitting || !focusAfterResponseError.current) return
    focusAfterResponseError.current = null
    emailRef.current?.focus()
  }, [submitting])

  if (sessionUser) {
    return <Navigate to={target} replace />
  }

  const strength = password ? passwordStrength(password) : null

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitting) return
    setFormError(null)
    const errors: FieldErrors = {}
    const trimmedName = name.trim()
    const trimmedEmail = email.trim()
    if (!trimmedName) errors.name = 'Enter your name.'
    else if (trimmedName.length > 64) errors.name = 'Keep your name to 64 characters or fewer.'
    if (!trimmedEmail) errors.email = 'Enter your email address.'
    else if (!EMAIL_RE.test(trimmedEmail)) {
      errors.email = 'Enter a valid email address, like alex@example.com.'
    }
    if (!password) errors.password = 'Choose a password.'
    else if (password.length < 12) {
      errors.password = 'Use at least 12 characters.'
    } else if (password.length > 128) {
      errors.password = 'Keep your password to 128 characters or fewer.'
    }
    setFieldErrors(errors)
    if (errors.name) {
      nameRef.current?.focus()
      return
    }
    if (errors.email) {
      emailRef.current?.focus()
      return
    }
    if (errors.password) {
      passwordRef.current?.focus()
      return
    }

    setSubmitting(true)
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/signup', {
        method: 'POST',
        body: {
          email: trimmedEmail,
          password,
          displayName: trimmedName,
        },
      })
      queryClient.setQueryData(sessionQueryKey, res.user)
      navigate(target, { replace: true })
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setFormError(rateLimitMessage(err.retryAfterMs))
        } else if (err.code === 'EMAIL_IN_USE') {
          setFieldErrors({
            email: 'An account with this email already exists. Sign in instead.',
          })
          focusAfterResponseError.current = 'email'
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

  const signInHref = next ? `/login?next=${encodeURIComponent(next)}` : '/login'

  return (
    <AuthLayout>
      <h1 id="signup-heading" className={styles.title}>
        Create your account
      </h1>
      <p className={styles.subtitle}>
        A name, an email, and a password. That's all you need.
      </p>

      <form
        className={styles.form}
        onSubmit={handleSubmit}
        noValidate
        aria-labelledby="signup-heading"
      >
        <div className={styles.field}>
          <label className={styles.label} htmlFor="signup-name">
            Name
          </label>
          <input
            ref={nameRef}
            id="signup-name"
            name="name"
            type="text"
            autoComplete="name"
            className={`${styles.input} ${fieldErrors.name ? styles.inputError : ''}`}
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              if (fieldErrors.name) {
                setFieldErrors((prev) => ({ ...prev, name: undefined }))
              }
            }}
            aria-invalid={fieldErrors.name ? 'true' : undefined}
            aria-describedby={fieldErrors.name ? 'signup-name-error' : undefined}
            placeholder="Alex Rivera"
            disabled={submitting}
            required
          />
          {fieldErrors.name && (
            <p id="signup-name-error" className={styles.fieldError} role="alert">
              {fieldErrors.name}
            </p>
          )}
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor="signup-email">
            Email
          </label>
          <input
            ref={emailRef}
            id="signup-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            className={`${styles.input} ${fieldErrors.email ? styles.inputError : ''}`}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value)
              if (fieldErrors.email) {
                setFieldErrors((prev) => ({ ...prev, email: undefined }))
              }
            }}
            aria-invalid={fieldErrors.email ? 'true' : undefined}
            aria-describedby={fieldErrors.email ? 'signup-email-error' : undefined}
            placeholder="alex@example.com"
            disabled={submitting}
            required
          />
          {fieldErrors.email && (
            <p id="signup-email-error" className={styles.fieldError} role="alert">
              {fieldErrors.email}
            </p>
          )}
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor="signup-password">
            Password
          </label>
          <div className={styles.inputWrap}>
            <input
              ref={passwordRef}
              id="signup-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              className={`${styles.input} ${styles.inputWithButton} ${
                fieldErrors.password ? styles.inputError : ''
              }`}
              value={password}
              onChange={(event) => {
                passwordTouched.current = true
                setPassword(event.target.value)
                if (fieldErrors.password) {
                  setFieldErrors((prev) => ({ ...prev, password: undefined }))
                }
              }}
              aria-invalid={fieldErrors.password ? 'true' : undefined}
              aria-describedby={`signup-password-hint${
                strength ? ' signup-password-strength' : ''
              }${fieldErrors.password ? ' signup-password-error' : ''}`}
              disabled={submitting}
              required
            />
            <button
              type="button"
              className={styles.visibilityButton}
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              disabled={submitting}
            >
              {showPassword ? <EyeOffIcon size={20} /> : <EyeIcon size={20} />}
            </button>
          </div>
          <p id="signup-password-hint" className={styles.hint}>
            At least 12 characters
          </p>
          {passwordTouched.current && password && strength && (
            <div
              id="signup-password-strength"
              className={styles.strength}
              role="status"
            >
              <span className={styles.strengthBars} aria-hidden="true">
                {[0, 1, 2].map((index) => {
                  const filled = index < Math.max(1, strength.score)
                  const toneClass =
                    strength.tone === 'weak'
                      ? styles.strengthBarWeak
                      : strength.tone === 'fair'
                        ? styles.strengthBarFair
                        : styles.strengthBarStrong
                  return (
                    <span
                      key={index}
                      className={`${styles.strengthBar} ${filled ? toneClass : ''}`}
                    />
                  )
                })}
              </span>
              <span>{strength.label}</span>
            </div>
          )}
          {fieldErrors.password && (
            <p
              id="signup-password-error"
              className={styles.fieldError}
              role="alert"
            >
              {fieldErrors.password}
            </p>
          )}
        </div>

        {formError && (
          <p id="signup-form-error" className={styles.formAlert} role="alert">
            {formError}
          </p>
        )}

        <button
          type="submit"
          className={styles.primaryButton}
          disabled={submitting}
          aria-busy={submitting}
          aria-describedby={formError ? 'signup-form-error' : 'signup-terms'}
        >
          {submitting ? (
            <>
              <Spinner />
              Creating account…
            </>
          ) : (
            'Create account'
          )}
        </button>

        <p id="signup-terms" className={styles.terms}>
          By creating an account, you agree to keep your conversations
          respectful and to our{' '}
          <a href="/#privacy">Terms of use</a> and{' '}
          <a href="/#privacy">Privacy summary</a>.
        </p>

        <div className={styles.footerRow}>
          <span>Already have an account?</span>
          <Link className={styles.textLink} to={signInHref}>
            Sign in
          </Link>
        </div>
      </form>
    </AuthLayout>
  )
}
