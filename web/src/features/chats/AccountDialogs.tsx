import { Dialog } from '../../components/Dialog'
import { LogOutIcon, SettingsIcon } from '../../components/Icons'
import { Spinner } from '../../components/Spinner'
import { initialsFor } from '../../lib/format'
import { useChatStore } from '../../lib/chatStore'
import type { AuthUser } from '../../lib/types'
import styles from './Dialogs.module.css'

interface AccountMenuDialogProps {
  open: boolean
  user: AuthUser
  sheet?: boolean
  onClose: () => void
  onOpenSettings: () => void
  onRequestSignOut: () => void
}

export function AccountMenuDialog({
  open,
  user,
  sheet = false,
  onClose,
  onOpenSettings,
  onRequestSignOut,
}: AccountMenuDialogProps) {
  const unsentCount = useChatStore((s) => s.outboxOrder.length)

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titleId="account-menu-title"
      title="Account"
      sheet={sheet}
    >
      <div className={styles.identity}>
        <span className={styles.identityAvatar} aria-hidden="true">
          {initialsFor(user.displayName)}
        </span>
        <div className={styles.identityText}>
          <p className={styles.identityName}>{user.displayName}</p>
          <p className={styles.identityEmail}>{user.email}</p>
        </div>
      </div>
      <div className={styles.menuList}>
        <button
          type="button"
          className={styles.fullWidthButton}
          onClick={onOpenSettings}
        >
          <SettingsIcon size={20} className={styles.menuIcon} />
          Settings
        </button>
        <button
          type="button"
          className={`${styles.fullWidthButton} ${styles.dangerText}`}
          onClick={onRequestSignOut}
        >
          <LogOutIcon size={20} className={styles.menuIcon} />
          Sign out
        </button>
        {unsentCount > 0 && (
          <p className={styles.signOutHint}>
            {unsentCount} unsent {unsentCount === 1 ? 'message is' : 'messages are'}{' '}
            waiting on this device.
          </p>
        )}
      </div>
    </Dialog>
  )
}

interface SignOutConfirmDialogProps {
  open: boolean
  sheet?: boolean
  pendingCount: number
  busy: boolean
  error: string | null
  onCancel: () => void
  onConfirm: () => void
}

export function SignOutConfirmDialog({
  open,
  sheet = false,
  pendingCount,
  busy,
  error,
  onCancel,
  onConfirm,
}: SignOutConfirmDialogProps) {
  const plural = pendingCount === 1 ? 'message' : 'messages'
  const pronoun = pendingCount === 1 ? 'it' : 'they'
  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!busy) onCancel()
      }}
      titleId="signout-confirm-title"
      title="Sign out with unsent messages?"
      sheet={sheet}
    >
      <p className={styles.intro}>
        You have {pendingCount} unsent {plural} on this device. If you sign out,{' '}
        {pronoun} will be deleted and won't be sent.
      </p>
      {error && (
        <p
          className={styles.formAlert}
          role="alert"
          style={{ marginTop: 12 }}
        >
          {error}
        </p>
      )}
      <div className={styles.actions} style={{ marginTop: 20 }}>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={onCancel}
          disabled={busy}
        >
          Cancel
        </button>
        <button
          type="button"
          className={styles.dangerButton}
          onClick={onConfirm}
          disabled={busy}
          aria-busy={busy}
        >
          {busy ? (
            <>
              <Spinner />
              Signing out…
            </>
          ) : (
            'Sign out'
          )}
        </button>
      </div>
    </Dialog>
  )
}
