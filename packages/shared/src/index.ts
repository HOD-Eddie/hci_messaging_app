import { z } from 'zod'

export const ProtocolVersion = 1

export const Limits = {
  maxMessageLength: 4000,
  counterThreshold: 200,
  maxFrameBytes: 32 * 1024,
  syncPageSize: 50,
  initialPageSize: 50,
  ackTimeoutMs: 10000,
  heartbeatIntervalMs: 20000,
  heartbeatTimeoutMs: 45000,
  maxOutboxEntries: 500,
  codeLength: 6,
  codeTtlMs: 10 * 60 * 1000,
  codeResendMs: 30 * 1000,
} as const

export const Uuid = z.string().uuid()

export const Email = z.string().trim().toLowerCase().email().max(254)

export const MessageText = z
  .string()
  .min(1)
  .max(Limits.maxMessageLength)
  .refine((s) => s.trim().length > 0, {
    message: 'text must not be empty or whitespace only',
  })

export const MessagePayloadSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  senderId: z.string(),
  clientMessageId: z.string(),
  seq: z.number().int().positive(),
  body: z.string(),
  createdAt: z.string().datetime(),
})

export type MessagePayload = z.infer<typeof MessagePayloadSchema>

const envelopeFields = {
  v: z.literal(ProtocolVersion),
  requestId: z.string().min(1).optional(),
}

export const ClientToServerSchema = z.discriminatedUnion('type', [
  z
    .object({
      ...envelopeFields,
      type: z.literal('message.send'),
      payload: z
        .object({
          conversationId: Uuid,
          clientMessageId: Uuid,
          text: MessageText,
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...envelopeFields,
      type: z.literal('sync.request'),
      payload: z
        .object({
          cursors: z.array(
            z
              .object({
                conversationId: Uuid,
                lastSeq: z.number().int().nonnegative(),
                lastReadSeq: z.number().int().nonnegative(),
              })
              .strict()
          ),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...envelopeFields,
      type: z.literal('heartbeat.ack'),
      payload: z
        .object({
          nonce: z.string().min(1),
        })
        .strict(),
    })
    .strict(),
])

export type ClientToServer = z.infer<typeof ClientToServerSchema>

const serverEnvelopeBase = z.object({
  ...envelopeFields,
  type: z.string(),
})

export const ServerToClientSchema = serverEnvelopeBase.and(
  z.discriminatedUnion('type', [
    z.object({
      type: z.literal('ready'),
      payload: z.object({
        user: z.object({
          id: Uuid,
          email: z.string().email(),
          displayName: z.string(),
        }),
        serverTime: z.string().datetime(),
        limits: z.object({
          maxFrameBytes: z.number().int().positive(),
        }),
      }),
    }),
    z.object({
      type: z.literal('message.ack'),
      payload: z.object({
        clientMessageId: Uuid,
        message: MessagePayloadSchema,
      }),
    }),
    z.object({
      type: z.literal('message.new'),
      payload: z.object({
        message: MessagePayloadSchema,
      }),
    }),
    z.object({
      type: z.literal('message.rejected'),
      payload: z.object({
        clientMessageId: Uuid,
        code: z.string(),
        retryable: z.boolean().optional(),
        message: z.string(),
        retryAfterMs: z.number().int().nonnegative().optional(),
      }),
    }),
    z.object({
      type: z.literal('sync.result'),
      payload: z.object({
        conversations: z.array(
          z.object({
            id: Uuid,
            kind: z.string(),
            createdAt: z.string().datetime(),
          })
        ),
        messages: z.array(MessagePayloadSchema),
        receipts: z.array(
          z.object({
            conversationId: Uuid,
            lastDeliveredSeq: z.number().int().nonnegative(),
            lastReadSeq: z.number().int().nonnegative(),
          })
        ),
        hasMore: z.boolean(),
      }),
    }),
    z.object({
      type: z.literal('heartbeat'),
      payload: z.object({
        nonce: z.string().min(1),
      }),
    }),
    z.object({
      type: z.literal('error'),
      payload: z.object({
        code: z.string(),
        message: z.string(),
        retryable: z.boolean().optional(),
        retryAfterMs: z.number().int().nonnegative().optional(),
      }),
    }),
  ])
)

export type ServerToClient = z.infer<typeof ServerToClientSchema>

export function serverEnvelope(
  type: ServerToClient['type'],
  payload: unknown,
  requestId?: string
): string {
  return JSON.stringify({ v: ProtocolVersion, type, requestId, payload })
}

export function clientEnvelope(
  type: ClientToServer['type'],
  payload: unknown,
  requestId?: string
): string {
  return JSON.stringify({ v: ProtocolVersion, type, requestId, payload })
}

export function isServerToClient(value: unknown): value is ServerToClient {
  return ServerToClientSchema.safeParse(value).success
}
