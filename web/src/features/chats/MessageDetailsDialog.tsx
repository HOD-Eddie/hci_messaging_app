import { Dialog } from '../../components/Dialog'
import { formatFullTimestamp } from '../../lib/format'
import type { Message } from '../../lib/types'
import styles from './Thread.module.css'

interface MessageDetailsDialogProps {
  message: Message | null
  own: boolean
  otherName: string
  sheet?: boolean
  onClose: () => void
}

export function MessageDetailsDialog({
  message,
  own,
  otherName,
  sheet = false,
  onClose,
}: MessageDetailsDialogProps) {
  return (
    <Dialog
      open={message !== null}
      onClose={onClose}
      titleId="message-details-title"
      title="Message details"
      sheet={sheet}
    >
      {message && (
        <>
          <dl className={styles.detailsList}>
            <div className={styles.detailsRow}>
              <dt>From</dt>
              <dd>{own ? 'You' : otherName}</dd>
            </div>
            <div className={styles.detailsRow}>
              <dt>Sent</dt>
              <dd>
                <time dateTime={message.createdAt}>
                  {formatFullTimestamp(message.createdAt)}
                </time>
              </dd>
            </div>
            <div className={styles.detailsRow}>
              <dt>Status</dt>
              <dd>{own ? 'Sent' : 'Received'}</dd>
            </div>
            <div className={styles.detailsRow}>
              <dt>Privacy</dt>
              <dd>Stored on the server; not end-to-end encrypted.</dd>
            </div>
          </dl>
          <p className={styles.detailsBody}>{message.body}</p>
        </>
      )}
    </Dialog>
  )
}
