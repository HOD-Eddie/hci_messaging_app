import { useEffect, useState } from 'react'
import { Logo } from '../../components/Logo'
import {
  CheckIcon,
  LockIcon,
  ShieldIcon,
  SyncIcon,
  ZapIcon,
} from '../../components/LandingIcons'
import styles from './LandingPage.module.css'

type SessionState = 'loading' | 'signed-in' | 'signed-out'

function useSignedIn(): boolean {
  const [state, setState] = useState<SessionState>('loading')
  useEffect(() => {
    let cancelled = false
    fetch('/api/auth/session', { credentials: 'same-origin' })
      .then((res) => {
        if (!cancelled) setState(res.ok ? 'signed-in' : 'signed-out')
      })
      .catch(() => {
        if (!cancelled) setState('signed-out')
      })
    return () => {
      cancelled = true
    }
  }, [])
  return state === 'signed-in'
}

export default function LandingPage() {
  const signedIn = useSignedIn()
  const appHref = signedIn ? '/app' : '/signup'

  return (
    <div className={styles.page}>
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <header className={styles.header}>
        <Logo className={styles.logo} />
        <nav className={styles.nav} aria-label="Primary">
          <a className={styles.navLink} href="#product">
            Product
          </a>
          <a className={styles.navLink} href="#safety">
            Safety
          </a>
          <a className={styles.navLink} href="#help">
            Help
          </a>
        </nav>
        <div className={styles.headerActions}>
          {!signedIn && (
            <a className={styles.signInLink} href="/login">
              Sign in
            </a>
          )}
          <a className={styles.primaryButton} href={signedIn ? '/app' : '/signup'}>
            {signedIn ? 'Open app' : 'Open HCI Messenger'}
          </a>
        </div>
      </header>

      <main id="main-content" className={styles.main}>
        <section className={styles.hero} aria-labelledby="hero-title">
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>Text-first messaging</p>
            <h1 id="hero-title" className={styles.heroTitle}>
              Messages that keep up with you.
            </h1>
            <p className={styles.heroLead}>
              Fast one-to-one conversations that send the moment you hit enter.
              Messages wait safely when you go offline and arrive in order when
              you're back.
            </p>
            <div className={styles.heroActions}>
              <a
                className={`${styles.primaryButton} ${styles.heroPrimary}`}
                href={appHref}
              >
                {signedIn ? 'Open HCI Messenger' : 'Create account'}
              </a>
              {!signedIn && (
                <a className={styles.secondaryButton} href="/login">
                  Sign in
                </a>
              )}
            </div>
            <p className={styles.trustLine}>
              <ShieldIcon size={16} />
              Encrypted in transit. No ads, no tracking, no phone number required.
            </p>
          </div>

          <div className={styles.previewWrap}>
            <div
              className={styles.preview}
              role="img"
              aria-label="Preview of the HCI Messenger chat workspace showing a conversation with Alex Rivera, an optimistic sent message, and the message composer."
            >
              <div className={styles.previewChrome} aria-hidden="true">
                <span className={styles.previewDot} />
                <span className={styles.previewDot} />
                <span className={styles.previewDot} />
                <span className={styles.previewTitle}>HCI Messenger</span>
              </div>
              <div className={styles.previewBody} aria-hidden="true">
                <div className={styles.previewRail}>
                  <span className={styles.previewRailMark} />
                  <span
                    className={`${styles.previewRailItem} ${styles.previewRailItemActive}`}
                  />
                  <span className={styles.previewRailItem} />
                  <span className={styles.previewRailItem} />
                </div>
                <div className={styles.previewThread}>
                  <span className={styles.previewDay}>Today</span>
                  <div className={styles.bubbleIn}>
                    Hey! Are we still on for lunch tomorrow?
                    <span className={styles.previewMeta}>14:28</span>
                  </div>
                  <div className={styles.bubbleOut}>
                    Yes — noon at the usual place. I'll send the address.
                    <span className={styles.previewMeta}>14:30 ✓ Sent</span>
                  </div>
                  <div className={styles.previewComposer}>
                    Message Alex
                    <span className={styles.previewSend} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section
          id="product"
          className={styles.section}
          aria-labelledby="pillars-title"
        >
          <div className={styles.sectionHeader}>
            <h2 id="pillars-title" className={styles.sectionTitle}>
              Built around three promises
            </h2>
            <p className={styles.sectionLead}>
              Nothing extra to learn. Every detail is aimed at helping a short
              conversation feel immediate and dependable.
            </p>
          </div>
          <div className={styles.pillars}>
            <article className={styles.pillar}>
              <span className={styles.pillarIcon}>
                <ZapIcon size={22} />
              </span>
              <h3 className={styles.pillarTitle}>Fast</h3>
              <p className={styles.pillarText}>
                Messages appear the instant you send them — no spinner, no wait
                for the network. A lightweight interface keeps every tap
                responsive.
              </p>
            </article>
            <article className={styles.pillar}>
              <span className={styles.pillarIcon}>
                <SyncIcon size={22} />
              </span>
              <h3 className={styles.pillarTitle}>Synced</h3>
              <p className={styles.pillarText}>
                Lost signal mid-sentence? Messages queue on your device and send
                automatically when you reconnect, with duplicates and gaps
                cleaned up for you.
              </p>
            </article>
            <article className={styles.pillar}>
              <span className={styles.pillarIcon}>
                <LockIcon size={22} />
              </span>
              <h3 className={styles.pillarTitle}>Private by design</h3>
              <p className={styles.pillarText}>
                Your conversations stay between you and the person you're
                messaging. No read receipts, no presence tracking, no profile
                discovery.
              </p>
            </article>
          </div>
        </section>

        <section
          id="safety"
          className={styles.section}
          aria-labelledby="trust-title"
        >
          <div className={styles.sectionHeader}>
            <h2 id="trust-title" className={styles.sectionTitle}>
              Honest about what's protected
            </h2>
            <p className={styles.sectionLead}>
              Clear boundaries are part of a trustworthy messenger. Here is
              exactly what we do and don't do with your messages.
            </p>
          </div>
          <div className={styles.trustGrid}>
            <div className={styles.trustItem}>
              <span className={styles.trustCheck}>
                <CheckIcon size={16} />
              </span>
              <div>
                <h3>Encrypted in transit</h3>
                <p>
                  Every request and real-time connection travels over HTTPS and
                  WSS in production.
                </p>
              </div>
            </div>
            <div className={styles.trustItem}>
              <span className={styles.trustCheck}>
                <CheckIcon size={16} />
              </span>
              <div>
                <h3>Stored so you can sync</h3>
                <p>
                  Messages are stored on the server so your conversations can be
                  restored on another device.
                </p>
              </div>
            </div>
            <div className={styles.trustItem}>
              <span className={styles.trustCheck}>
                <CheckIcon size={16} />
              </span>
              <div>
                <h3>Not end-to-end encrypted</h3>
                <p>
                  Messages are not end-to-end encrypted. Don't use HCI Messenger
                  for secrets you wouldn't put in an email.
                </p>
              </div>
            </div>
            <div className={styles.trustItem}>
              <span className={styles.trustCheck}>
                <CheckIcon size={16} />
              </span>
              <div>
                <h3>Your controls</h3>
                <p>
                  Sign out clears messages and queued sends from this device.
                  Learn more in our{' '}
                  <a className={styles.inlineLink} href="#privacy">
                    Privacy summary
                  </a>
                  .
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className={styles.close} aria-labelledby="close-title">
          <div>
            <h2 id="close-title" className={styles.closeTitle}>
              Pick up the conversation.
            </h2>
            <p className={styles.closeText}>
              Create an account in under a minute. All you need is an email
              address.
            </p>
          </div>
          <a
            className={`${styles.primaryButton} ${styles.heroPrimary}`}
            href={appHref}
          >
            {signedIn ? 'Open HCI Messenger' : 'Create account'}
          </a>
        </section>
      </main>

      <footer className={styles.footer} id="help">
        <div className={styles.footerInner}>
          <div className={styles.footerGrid}>
            <div className={styles.footerBrand}>
              <Logo className={styles.logo} />
              <p>
                A calm, fast, text-first web messenger built for clear
                one-to-one conversations.
              </p>
            </div>
            <div className={styles.footerCol}>
              <h2>Product</h2>
              <ul>
                <li>
                  <a href="#product">Overview</a>
                </li>
                <li>
                  <a href="#product">Speed</a>
                </li>
                <li>
                  <a href="#product">Offline sending</a>
                </li>
                <li>
                  <a href="/signup">Create account</a>
                </li>
              </ul>
            </div>
            <div className={styles.footerCol}>
              <h2>Safety</h2>
              <ul>
                <li>
                  <a href="#safety">Encryption in transit</a>
                </li>
                <li>
                  <a href="#safety">Stored messages</a>
                </li>
                <li>
                  <a href="/login">Sign in</a>
                </li>
              </ul>
            </div>
            <div className={styles.footerCol}>
              <h2>Help</h2>
              <ul>
                <li>
                  <a href="/login?method=code">Sign in with a code</a>
                </li>
                <li>
                  <a href="#help">Reconnecting</a>
                </li>
                <li>
                  <a href="#help">Release notes</a>
                </li>
              </ul>
            </div>
            <div className={styles.footerCol} id="privacy">
              <h2>Legal</h2>
              <ul>
                <li>
                  <a href="#privacy">Privacy summary</a>
                </li>
                <li>
                  <a href="#privacy">Terms of use</a>
                </li>
              </ul>
            </div>
          </div>
          <div className={styles.footerBottom}>
            <span>© {new Date().getFullYear()} HCI Messenger</span>
            <span>Phase 1 release · Built for focused conversations</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
