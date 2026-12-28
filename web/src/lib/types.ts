import type { MessagePayload } from '@hci-messenger/shared'

export interface AuthUser {
  id: string
  email: string
  displayName: string
}

export interface Conversation {
  id: string
  kind: string
  createdAt: string
  lastReadSeq: number
  otherUserId: string | null
  otherUserName: string | null
  lastBody: string | null
  lastAt: string | null
  unread: number
}

export type Message = MessagePayload
