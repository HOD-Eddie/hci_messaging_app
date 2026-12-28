import { Dialog } from '../../components/Dialog'
import { SunIcon, UserIcon } from '../../components/Icons'
import type { AuthUser } from '../../lib/types'
import { AppearanceSettings } from './AppearanceSettings'
import { AccountSettings } from './AccountSettings'
import styles from './Settings.module.css'

export type SettingsSection = 'appearance' | 'account'

interface SettingsDialogProps {
  open: boolean
  section: SettingsSection
  compact: boolean
  user: AuthUser
  onClose: () => void
  onSelectSection: (section: SettingsSection) => void
  onRequestSignOut: () => void
}

export function SettingsDialog({
  open,
  section,
  compact,
  user,
  onClose,
  onSelectSection,
  onRequestSignOut,
}: SettingsDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      titleId="settings-title"
      title="Settings"
      sheet={compact}
      fullHeight={compact}
      wide={!compact}
    >
      <div className={styles.layout}>
        <nav className={styles.nav} aria-label="Settings sections">
          <button
            type="button"
            className={`${styles.navButton} ${
              section === 'appearance' ? styles.navButtonActive : ''
            }`}
            onClick={() => onSelectSection('appearance')}
            aria-current={section === 'appearance' ? 'page' : undefined}
          >
            <SunIcon size={18} />
            Appearance
          </button>
          <button
            type="button"
            className={`${styles.navButton} ${
              section === 'account' ? styles.navButtonActive : ''
            }`}
            onClick={() => onSelectSection('account')}
            aria-current={section === 'account' ? 'page' : undefined}
          >
            <UserIcon size={18} />
            Account
          </button>
        </nav>
        <div className={styles.content}>
          {section === 'appearance' ? (
            <AppearanceSettings />
          ) : (
            <AccountSettings user={user} onRequestSignOut={onRequestSignOut} />
          )}
        </div>
      </div>
    </Dialog>
  )
}
