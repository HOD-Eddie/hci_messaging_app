import { Component, type ReactNode } from 'react'
import styles from './ui.module.css'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  correlationId: string
  copied: boolean
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, correlationId: '', copied: false }

  static getDerivedStateFromError(): Partial<State> {
    const correlationId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `err-${Date.now()}`
    return { hasError: true, correlationId }
  }

  render() {
    if (!this.state.hasError) return this.props.children
    const { correlationId, copied } = this.state
    return (
      <main className={styles.errorPage}>
        <h1>Something went wrong</h1>
        <p>
          Reload the page to try again. If the problem continues, share the
          correlation ID below.
        </p>
        <p>
          Correlation ID: <code className={styles.code}>{correlationId}</code>
        </p>
        <div className={styles.errorActions}>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => window.location.reload()}
          >
            Reload
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => {
              void navigator.clipboard?.writeText(correlationId).then(() => {
                this.setState({ copied: true })
              })
            }}
          >
            Copy correlation ID
          </button>
        </div>
        <p className={styles.statusNote} role="status">
          {copied ? 'Copied.' : ''}
        </p>
      </main>
    )
  }
}
