import { useDelayedFlag } from '../lib/hooks'
import styles from './ui.module.css'

export function Spinner({ className }: { className?: string }) {
  return <span className={`${styles.spinner} ${className ?? ''}`} aria-hidden="true" />
}

interface DelayedLoaderProps {
  active?: boolean
  label: string
  delayMs?: number
}

export function DelayedLoader({ active = true, label, delayMs = 300 }: DelayedLoaderProps) {
  const visible = useDelayedFlag(active, delayMs)
  if (!visible) return <div className={styles.loaderSlot} aria-hidden="true" />
  return (
    <div className={styles.loader} role="status" aria-live="polite">
      <Spinner />
      <span>{label}</span>
    </div>
  )
}
