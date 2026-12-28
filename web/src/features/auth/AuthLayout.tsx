import type { ReactNode } from 'react'
import { Logo } from '../../components/Logo'
import styles from './Auth.module.css'

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.page}>
      <a className="skip-link" href="#auth-main">
        Skip to main content
      </a>
      <header className={styles.header}>
        <Logo className={styles.logo} />
      </header>
      <main id="auth-main" className={styles.main}>
        <div className={styles.card}>{children}</div>
      </main>
    </div>
  )
}
