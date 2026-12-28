import { Link } from 'react-router-dom'
import { Logo } from './Logo'
import styles from './ui.module.css'
import navStyles from '../features/landing/LandingPage.module.css'

export default function NotFoundPage() {
  return (
    <>
      <header className={navStyles.header}>
        <Logo className={navStyles.logo} />
      </header>
      <main className={styles.errorPage} id="main-content">
        <h1>Page not found</h1>
        <p>The page you were looking for doesn't exist or has moved.</p>
        <div className={styles.errorActions}>
          <Link to="/" className={styles.primaryButton} style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>
            Go home
          </Link>
        </div>
      </main>
    </>
  )
}
