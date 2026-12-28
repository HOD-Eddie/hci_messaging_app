import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { AuthLayout } from './AuthLayout'
import styles from './Auth.module.css'
import { ApiError, apiRequest, rateLimitMessage } from '../../lib/api'
import { safeNextPath, sessionQueryKey, useSession } from '../../lib/session'
import { Spinner } from '../../components/Spinner'
import { EyeIcon, EyeOffIcon } from '../../components/Icons'
import type { AuthUser } from '../../lib/types'

type Method = 'password' | 'code'
type CodeStage = 'request' | 'sent'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface FieldErrors {
  email?: string
  password?: string
  code?: string
}

export default function LoginPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const method: Method =
    searchParams.get('method') === 'code' ? 'code' : 'password'
  const next = safeNextPath(searchParams.get('next'))
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: sessionUser } = useSession()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [code, setCode] = useState('')
  const [codeStage, setCodeStage] = useState<CodeStage>('request')
  const [devCode, setDevCode] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [statusNotice, setStatusNotice] = useState<string | null>(null)

  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const codeRef = useRef<HTMLInputElement>(null)
  const previousMethod = useRef<Method>(method)
  const focusAfterStageChange = useRef(false)
  const focusAfterResponseError = useRef<'email' | 'password' | 'code' | null>(null)

  const target = next ?? '/app'

  useEffect(() => {
    if (previousMethod.current !== method) {
      previousMethod.current = method
      setFieldErrors({})
      setFormError(null)
      setStatusNotice(null)
      setDevCode(null)
      setCode('')
      if (method === 'code') {
        setCodeStage('request')
        emailRef.current?.focus()
      } else {
        passwordRef.current?.focus()
      }
    }
  }, [method])

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setInterval(() => {
      setCooldown((value) => {
        if (value <= 1) {
          window.clearInterval(timer)
          return 0
        }
        return value - 1
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldown > 0])

  useEffect(() => {
    if (codeStage === 'sent' && focusAfterStageChange.current) {
      focusAfterStageChange.current = false
      codeRef.current?.focus()
    }
  }, [codeStage])

  // Inputs are disabled while a request is in flight, so focus them only after
  // the submit state has been cleared on the committed render.
  useEffect(() => {
    if (submitting || !focusAfterResponseError.current) return
    const field = focusAfterResponseError.current
    focusAfterResponseError.current = null
    if (field === 'password') passwordRef.current?.focus()
    else if (field === 'code') codeRef.current?.focus()
    else emailRef.current?.focus()
  }, [submitting])

  if (sessionUser) {
    return <Navigate to={target} replace />
  }

  function switchMethod(nextMethod: Method) {
    if (nextMethod === method) return
    setPassword('')
    setFieldErrors({})
    setFormError(null)
    setStatusNotice(null)
    const params = new URLSearchParams(searchParams)
    if (nextMethod === 'code') params.set('method', 'code')
    else params.delete('method')
    setSearchParams(params, { replace: false })
  }

  function validateEmail(): boolean {
    const trimmed = email.trim()
    if (!trimmed) {
      setFieldErrors((prev) => ({ ...prev, email: 'Enter your email address.' }))
      emailRef.current?.focus()
      return false
    }
    if (!EMAIL_RE.test(trimmed)) {
      setFieldErrors((prev) => ({
        ...prev,
        email: 'Enter a valid email address, like alex@example.com.',
      }))
      emailRef.current?.focus()
      return false
    }
    return true
  }

  async function handlePasswordSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitting) return
    setFormError(null)
    setStatusNotice(null)
    const errors: FieldErrors = {}
    const trimmedEmail = email.trim()
    if (!trimmedEmail) errors.email = 'Enter your email address.'
    else if (!EMAIL_RE.test(trimmedEmail)) {
      errors.email = 'Enter a valid email address, like alex@example.com.'
    }
    if (!password) errors.password = 'Enter your password.'
    setFieldErrors(errors)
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
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: { email: trimmedEmail, password },
      })
      queryClient.setQueryData(sessionQueryKey, res.user)
      navigate(target, { replace: true })
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setFormError(rateLimitMessage(err.retryAfterMs))
        } else if (err.code === 'INVALID_CREDENTIALS' || err.status === 401) {
          setFormError("That email or password doesn't match. Try again.")
        } else if (err.status === 0) {
          setFormError(err.message)
        } else {
          setFormError(err.message)
        }
      } else {
        setFormError('Something went wrong. Try again.')
      }
      focusAfterResponseError.current = 'password'
    } finally {
      setSubmitting(false)
    }
  }

  async function requestCode(isResend: boolean) {
    if (submitting) return
    setFormError(null)
    setStatusNotice(null)
    setFieldErrors({})
    const trimmedEmail = email.trim()
    if (!validateEmail()) return
    setSubmitting(true)
    try {
      const res = await apiRequest<{ ok: boolean; devCode?: string }>(
        '/api/auth/code/request',
        {
          method: 'POST',
          body: { email: trimmedEmail },
        }
      )
      if (!isResend) focusAfterStageChange.current = true
      setDevCode(res.devCode ?? null)
      setCode('')
      setCooldown(30)
      setCodeStage('sent')
      setSubmitting(false)
      if (isResend) {
        setStatusNotice('A new code is on its way.')
        codeRef.current?.focus()
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setFormError(rateLimitMessage(err.retryAfterMs))
        setCooldown(Math.max(1, Math.ceil((err.retryAfterMs ?? 30000) / 1000)))
      } else if (err instanceof ApiError) {
        setFormError(err.message)
      } else {
        setFormError('Something went wrong. Try again.')
      }
      setSubmitting(false)
      focusAfterResponseError.current = codeStage === 'request' ? 'email' : 'code'
    }
  }

  async function handleCodeRequestSubmit(event: FormEvent) {
    event.preventDefault()
    await requestCode(false)
  }

  async function handleVerifySubmit(event: FormEvent) {
    event.preventDefault()
    if (submitting) return
    setFormError(null)
    setStatusNotice(null)
    const trimmedCode = code.replace(/\s+/g, '')
    if (!/^\d{6}$/.test(trimmedCode)) {
      setFieldErrors({
        code: 'Enter the 6-digit code from your email.',
      })
      codeRef.current?.focus()
      return
    }
    setFieldErrors({})
    setSubmitting(true)
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/code/verify', {
        method: 'POST',
        body: { email: email.trim(), code: trimmedCode },
      })
      queryClient.setQueryData(sessionQueryKey, res.user)
      navigate(target, { replace: true })
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setFormError(rateLimitMessage(err.retryAfterMs))
        } else if (err.code === 'INVALID_CODE' || err.status === 401) {
          setFieldErrors({
            code: "That code is incorrect or has expired. Check your email or request a new code.",
          })
        } else {
          setFormError(err.message)
        }
      } else {
        setFormError('Something went wrong. Try again.')
      }
      focusAfterResponseError.current = 'code'
    } finally {
      setSubmitting(false)
    }
  }

  function handleCodeKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' && event.nativeEvent.isComposing) {
      event.preventDefault()
    }
  }

  const signUpHref = next
    ? `/signup?next=${encodeURIComponent(next)}`
    : '/signup'

  const headingId = 'login-heading'

  return (
    <AuthLayout>
      <h1 id={headingId} className={styles.title}>
        Welcome back
      </h1>
      <p className={styles.subtitle}>
        Sign in to keep up with your conversations.
      </p>

      {method === 'password' && (
        <form
          className={styles.form}
          onSubmit={handlePasswordSubmit}
          noValidate
          aria-labelledby={headingId}
        >
          <div className={styles.field}>
            <label className={styles.label} htmlFor="login-email">
              Email
            </label>
            <input
              ref={emailRef}
              id="login-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              className={`${styles.input} ${
                fieldErrors.email ? styles.inputError : ''
              }`}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value)
                if (fieldErrors.email) {
                  setFieldErrors((prev) => ({ ...prev, email: undefined }))
                }
              }}
              aria-invalid={fieldErrors.email ? 'true' : undefined}
              aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
              placeholder="alex@example.com"
              disabled={submitting}
              required
            />
            {fieldErrors.email && (
              <p
                id="login-email-error"
                className={styles.fieldError}
                role="alert"
              >
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="login-password">
              Password
            </label>
            <div className={styles.inputWrap}>
              <input
                ref={passwordRef}
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                className={`${styles.input} ${styles.inputWithButton} ${
                  fieldErrors.password ? styles.inputError : ''
                }`}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value)
                  if (fieldErrors.password) {
                    setFieldErrors((prev) => ({ ...prev, password: undefined }))
                  }
                }}
                aria-invalid={fieldErrors.password ? 'true' : undefined}
                aria-describedby={
                  fieldErrors.password ? 'login-password-error' : undefined
                }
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
            {fieldErrors.password && (
              <p
                id="login-password-error"
                className={styles.fieldError}
                role="alert"
              >
                {fieldErrors.password}
              </p>
            )}
          </div>

          <div className={styles.inlineLinkRow}>
            <button
              type="button"
              className={`${styles.textLink} ${styles.rowLink}`}
              onClick={() => switchMethod('code')}
              disabled={submitting}
            >
              Forgot password?
            </button>
          </div>

          {formError && (
            <p
              id="login-form-error"
              className={styles.formAlert}
              role="alert"
            >
              {formError}
            </p>
          )}

          <button
            type="submit"
            className={styles.primaryButton}
            disabled={submitting}
            aria-describedby={formError ? 'login-form-error' : undefined}
            aria-busy={submitting}
          >
            {submitting ? (
              <>
                <Spinner />
                Signing in…
              </>
            ) : (
              'Sign in'
            )}
          </button>

          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => switchMethod('code')}
            disabled={submitting}
          >
            Email me a sign-in code
          </button>

          <div className={styles.footerRow}>
            <span>New here?</span>
            <Link className={styles.textLink} to={signUpHref}>
              Create account
            </Link>
          </div>
        </form>
      )}

      {method === 'code' && codeStage === 'request' && (
        <form
          className={styles.form}
          onSubmit={handleCodeRequestSubmit}
          noValidate
          aria-labelledby={headingId}
        >
          <div className={styles.field}>
            <label className={styles.label} htmlFor="login-code-email">
              Email
            </label>
            <input
              ref={emailRef}
              id="login-code-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              className={`${styles.input} ${
                fieldErrors.email ? styles.inputError : ''
              }`}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value)
                if (fieldErrors.email) {
                  setFieldErrors((prev) => ({ ...prev, email: undefined }))
                }
              }}
              aria-invalid={fieldErrors.email ? 'true' : undefined}
              aria-describedby={
                fieldErrors.email ? 'login-code-email-error' : undefined
              }
              placeholder="alex@example.com"
              disabled={submitting}
              required
            />
            {fieldErrors.email && (
              <p
                id="login-code-email-error"
                className={styles.fieldError}
                role="alert"
              >
                {fieldErrors.email}
              </p>
            )}
          </div>

          <p className={styles.hint}>
            We'll email you a 6-digit code. No password needed.
          </p>

          {formError && (
            <p
              id="login-code-form-error"
              className={styles.formAlert}
              role="alert"
            >
              {formError}
            </p>
          )}

          <button
            type="submit"
            className={styles.primaryButton}
            disabled={submitting}
            aria-busy={submitting}
            aria-describedby={formError ? 'login-code-form-error' : undefined}
          >
            {submitting ? (
              <>
                <Spinner />
                Sending code…
              </>
            ) : (
              'Email me a sign-in code'
            )}
          </button>

          <div className={styles.footerRow}>
            <button
              type="button"
              className={styles.textLink}
              onClick={() => switchMethod('password')}
              disabled={submitting}
            >
              Back to password sign in
            </button>
          </div>
        </form>
      )}

      {method === 'code' && codeStage === 'sent' && (
        <form
          className={styles.form}
          onSubmit={handleVerifySubmit}
          noValidate
          aria-labelledby={headingId}
        >
          <h2 className={styles.subtitle} style={{ margin: 0, fontWeight: 650 }}>
            Check your email
          </h2>
          <p className={styles.codeIntro} role="status">
            If an account exists for <strong>{email.trim()}</strong>, a sign-in
            code is on its way. It expires in 10 minutes.
          </p>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="login-code">
              Sign-in code
            </label>
            <input
              ref={codeRef}
              id="login-code"
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={6}
              className={`${styles.input} ${styles.codeInput} ${
                fieldErrors.code ? styles.inputError : ''
              }`}
              value={code}
              onChange={(event) => {
                const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                setCode(digits)
                if (fieldErrors.code) {
                  setFieldErrors((prev) => ({ ...prev, code: undefined }))
                }
              }}
              onKeyDown={handleCodeKeyDown}
              aria-invalid={fieldErrors.code ? 'true' : undefined}
              aria-describedby={
                fieldErrors.code ? 'login-code-error' : 'login-code-hint'
              }
              disabled={submitting}
              placeholder="000000"
              required
            />
            <p id="login-code-hint" className={styles.hint}>
              6 digits, numbers only.
            </p>
            {fieldErrors.code && (
              <p
                id="login-code-error"
                className={styles.fieldError}
                role="alert"
              >
                {fieldErrors.code}
              </p>
            )}
          </div>

          {devCode && (
            <p className={styles.devCode}>
              Development mode: your code is <code>{devCode}</code>
            </p>
          )}

          {statusNotice && (
            <p className={styles.hint} role="status">
              {statusNotice}
            </p>
          )}

          {formError && (
            <p
              id="login-verify-form-error"
              className={styles.formAlert}
              role="alert"
            >
              {formError}
            </p>
          )}

          <button
            type="submit"
            className={styles.primaryButton}
            disabled={submitting}
            aria-busy={submitting}
            aria-describedby={formError ? 'login-verify-form-error' : undefined}
          >
            {submitting ? (
              <>
                <Spinner />
                Verifying…
              </>
            ) : (
              'Verify and sign in'
            )}
          </button>

          <div className={styles.codeActions}>
            {cooldown > 0 ? (
              <span className={styles.countdown} role="status">
                Resend available in {cooldown} s
              </span>
            ) : (
              <button
                type="button"
                className={styles.textLink}
                onClick={() => void requestCode(true)}
                disabled={submitting}
              >
                Resend code
              </button>
            )}
            <button
              type="button"
              className={styles.textLink}
              onClick={() => {
                setCodeStage('request')
                setFieldErrors({})
                setFormError(null)
                setStatusNotice(null)
                setDevCode(null)
                setCode('')
                window.setTimeout(() => emailRef.current?.focus(), 0)
              }}
              disabled={submitting}
            >
              Use a different email
            </button>
          </div>

          <div className={styles.footerRow}>
            <button
              type="button"
              className={styles.textLink}
              onClick={() => switchMethod('password')}
              disabled={submitting}
            >
              Back to password sign in
            </button>
          </div>
        </form>
      )}
    </AuthLayout>
  )
}
