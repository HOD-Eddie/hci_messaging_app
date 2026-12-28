import { z } from 'zod';
export declare const ProtocolVersion = 1;
export declare const Limits: {
    readonly maxMessageLength: 4000;
    readonly counterThreshold: 200;
    readonly maxFrameBytes: number;
    readonly syncPageSize: 50;
    readonly initialPageSize: 50;
    readonly ackTimeoutMs: 10000;
    readonly heartbeatIntervalMs: 20000;
    readonly heartbeatTimeoutMs: 45000;
    readonly maxOutboxEntries: 500;
    readonly codeLength: 6;
    readonly codeTtlMs: number;
    readonly codeResendMs: number;
};
export declare const Uuid: z.ZodString;
export declare const Email: z.ZodString;
export declare const MessageText: z.ZodEffects<z.ZodString, string, string>;
export declare const MessagePayloadSchema: z.ZodObject<{
    id: z.ZodString;
    conversationId: z.ZodString;
    senderId: z.ZodString;
    clientMessageId: z.ZodString;
    seq: z.ZodNumber;
    body: z.ZodString;
    createdAt: z.ZodString;
}, "strip", z.ZodTypeAny, {
    id: string;
    conversationId: string;
    senderId: string;
    clientMessageId: string;
    seq: number;
    body: string;
    createdAt: string;
}, {
    id: string;
    conversationId: string;
    senderId: string;
    clientMessageId: string;
    seq: number;
    body: string;
    createdAt: string;
}>;
export type MessagePayload = z.infer<typeof MessagePayloadSchema>;
export declare const ClientToServerSchema: z.ZodDiscriminatedUnion<"type", [z.ZodObject<{
    type: z.ZodLiteral<"message.send">;
    payload: z.ZodObject<{
        conversationId: z.ZodString;
        clientMessageId: z.ZodString;
        text: z.ZodEffects<z.ZodString, string, string>;
    }, "strict", z.ZodTypeAny, {
        conversationId: string;
        clientMessageId: string;
        text: string;
    }, {
        conversationId: string;
        clientMessageId: string;
        text: string;
    }>;
    v: z.ZodLiteral<1>;
    requestId: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    type: "message.send";
    payload: {
        conversationId: string;
        clientMessageId: string;
        text: string;
    };
    v: 1;
    requestId?: string | undefined;
}, {
    type: "message.send";
    payload: {
        conversationId: string;
        clientMessageId: string;
        text: string;
    };
    v: 1;
    requestId?: string | undefined;
}>, z.ZodObject<{
    type: z.ZodLiteral<"sync.request">;
    payload: z.ZodObject<{
        cursors: z.ZodArray<z.ZodObject<{
            conversationId: z.ZodString;
            lastSeq: z.ZodNumber;
            lastReadSeq: z.ZodNumber;
        }, "strict", z.ZodTypeAny, {
            conversationId: string;
            lastSeq: number;
            lastReadSeq: number;
        }, {
            conversationId: string;
            lastSeq: number;
            lastReadSeq: number;
        }>, "many">;
    }, "strict", z.ZodTypeAny, {
        cursors: {
            conversationId: string;
            lastSeq: number;
            lastReadSeq: number;
        }[];
    }, {
        cursors: {
            conversationId: string;
            lastSeq: number;
            lastReadSeq: number;
        }[];
    }>;
    v: z.ZodLiteral<1>;
    requestId: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    type: "sync.request";
    payload: {
        cursors: {
            conversationId: string;
            lastSeq: number;
            lastReadSeq: number;
        }[];
    };
    v: 1;
    requestId?: string | undefined;
}, {
    type: "sync.request";
    payload: {
        cursors: {
            conversationId: string;
            lastSeq: number;
            lastReadSeq: number;
        }[];
    };
    v: 1;
    requestId?: string | undefined;
}>, z.ZodObject<{
    type: z.ZodLiteral<"heartbeat.ack">;
    payload: z.ZodObject<{
        nonce: z.ZodString;
    }, "strict", z.ZodTypeAny, {
        nonce: string;
    }, {
        nonce: string;
    }>;
    v: z.ZodLiteral<1>;
    requestId: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    type: "heartbeat.ack";
    payload: {
        nonce: string;
    };
    v: 1;
    requestId?: string | undefined;
}, {
    type: "heartbeat.ack";
    payload: {
        nonce: string;
    };
    v: 1;
    requestId?: string | undefined;
}>]>;
export type ClientToServer = z.infer<typeof ClientToServerSchema>;
export declare const ServerToClientSchema: z.ZodIntersection<z.ZodObject<{
    type: z.ZodString;
    v: z.ZodLiteral<1>;
    requestId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    type: string;
    v: 1;
    requestId?: string | undefined;
}, {
    type: string;
    v: 1;
    requestId?: string | undefined;
}>, z.ZodDiscriminatedUnion<"type", [z.ZodObject<{
    type: z.ZodLiteral<"ready">;
    payload: z.ZodObject<{
        user: z.ZodObject<{
            id: z.ZodString;
            email: z.ZodString;
            displayName: z.ZodString;
        }, "strip", z.ZodTypeAny, {
            id: string;
            email: string;
            displayName: string;
        }, {
            id: string;
            email: string;
            displayName: string;
        }>;
        serverTime: z.ZodString;
        limits: z.ZodObject<{
            maxFrameBytes: z.ZodNumber;
        }, "strip", z.ZodTypeAny, {
            maxFrameBytes: number;
        }, {
            maxFrameBytes: number;
        }>;
    }, "strip", z.ZodTypeAny, {
        user: {
            id: string;
            email: string;
            displayName: string;
        };
        serverTime: string;
        limits: {
            maxFrameBytes: number;
        };
    }, {
        user: {
            id: string;
            email: string;
            displayName: string;
        };
        serverTime: string;
        limits: {
            maxFrameBytes: number;
        };
    }>;
}, "strip", z.ZodTypeAny, {
    type: "ready";
    payload: {
        user: {
            id: string;
            email: string;
            displayName: string;
        };
        serverTime: string;
        limits: {
            maxFrameBytes: number;
        };
    };
}, {
    type: "ready";
    payload: {
        user: {
            id: string;
            email: string;
            displayName: string;
        };
        serverTime: string;
        limits: {
            maxFrameBytes: number;
        };
    };
}>, z.ZodObject<{
    type: z.ZodLiteral<"message.ack">;
    payload: z.ZodObject<{
        clientMessageId: z.ZodString;
        message: z.ZodObject<{
            id: z.ZodString;
            conversationId: z.ZodString;
            senderId: z.ZodString;
            clientMessageId: z.ZodString;
            seq: z.ZodNumber;
            body: z.ZodString;
            createdAt: z.ZodString;
        }, "strip", z.ZodTypeAny, {
            id: string;
            conversationId: string;
            senderId: string;
            clientMessageId: string;
            seq: number;
            body: string;
            createdAt: string;
        }, {
            id: string;
            conversationId: string;
            senderId: string;
            clientMessageId: string;
            seq: number;
            body: string;
            createdAt: string;
        }>;
    }, "strip", z.ZodTypeAny, {
        message: {
            id: string;
            conversationId: string;
            senderId: string;
            clientMessageId: string;
            seq: number;
            body: string;
            createdAt: string;
        };
        clientMessageId: string;
    }, {
        message: {
            id: string;
            conversationId: string;
            senderId: string;
            clientMessageId: string;
            seq: number;
            body: string;
            createdAt: string;
        };
        clientMessageId: string;
    }>;
}, "strip", z.ZodTypeAny, {
    type: "message.ack";
    payload: {
        message: {
            id: string;
            conversationId: string;
            senderId: string;
            clientMessageId: string;
            seq: number;
            body: string;
            createdAt: string;
        };
        clientMessageId: string;
    };
}, {
    type: "message.ack";
    payload: {
        message: {
            id: string;
            conversationId: string;
            senderId: string;
            clientMessageId: string;
            seq: number;
            body: string;
            createdAt: string;
        };
        clientMessageId: string;
    };
}>, z.ZodObject<{
    type: z.ZodLiteral<"message.new">;
    payload: z.ZodObject<{
        message: z.ZodObject<{
            id: z.ZodString;
            conversationId: z.ZodString;
            senderId: z.ZodString;
            clientMessageId: z.ZodString;
            seq: z.ZodNumber;
            body: z.ZodString;
            createdAt: z.ZodString;
        }, "strip", z.ZodTypeAny, {
            id: string;
            conversationId: string;
            senderId: string;
            clientMessageId: string;
            seq: number;
            body: string;
            createdAt: string;
        }, {
            id: string;
            conversationId: string;
            senderId: string;
            clientMessageId: string;
            seq: number;
            body: string;
            createdAt: string;
        }>;
    }, "strip", z.ZodTypeAny, {
        message: {
            id: string;
            conversationId: string;
            senderId: string;
            clientMessageId: string;
            seq: number;
            body: string;
            createdAt: string;
        };
    }, {
        message: {
            id: string;
            conversationId: string;
            senderId: string;
            clientMessageId: string;
            seq: number;
            body: string;
            createdAt: string;
        };
    }>;
}, "strip", z.ZodTypeAny, {
    type: "message.new";
    payload: {
        message: {
            id: string;
            conversationId: string;
            senderId: string;
            clientMessageId: string;
            seq: number;
            body: string;
            createdAt: string;
        };
    };
}, {
    type: "message.new";
    payload: {
        message: {
            id: string;
            conversationId: string;
            senderId: string;
            clientMessageId: string;
            seq: number;
            body: string;
            createdAt: string;
        };
    };
}>, z.ZodObject<{
    type: z.ZodLiteral<"message.rejected">;
    payload: z.ZodObject<{
        clientMessageId: z.ZodString;
        code: z.ZodString;
        retryable: z.ZodOptional<z.ZodBoolean>;
        message: z.ZodString;
        retryAfterMs: z.ZodOptional<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        code: string;
        message: string;
        clientMessageId: string;
        retryable?: boolean | undefined;
        retryAfterMs?: number | undefined;
    }, {
        code: string;
        message: string;
        clientMessageId: string;
        retryable?: boolean | undefined;
        retryAfterMs?: number | undefined;
    }>;
}, "strip", z.ZodTypeAny, {
    type: "message.rejected";
    payload: {
        code: string;
        message: string;
        clientMessageId: string;
        retryable?: boolean | undefined;
        retryAfterMs?: number | undefined;
    };
}, {
    type: "message.rejected";
    payload: {
        code: string;
        message: string;
        clientMessageId: string;
        retryable?: boolean | undefined;
        retryAfterMs?: number | undefined;
    };
}>, z.ZodObject<{
    type: z.ZodLiteral<"sync.result">;
    payload: z.ZodObject<{
        conversations: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            kind: z.ZodString;
            createdAt: z.ZodString;
        }, "strip", z.ZodTypeAny, {
            id: string;
            createdAt: string;
            kind: string;
        }, {
            id: string;
            createdAt: string;
            kind: string;
        }>, "many">;
        messages: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            conversationId: z.ZodString;
            senderId: z.ZodString;
            clientMessageId: z.ZodString;
            seq: z.ZodNumber;
            body: z.ZodString;
            createdAt: z.ZodString;
        }, "strip", z.ZodTypeAny, {
            id: string;
            conversationId: string;
            senderId: string;
            clientMessageId: string;
            seq: number;
            body: string;
            createdAt: string;
        }, {
            id: string;
            conversationId: string;
            senderId: string;
            clientMessageId: string;
            seq: number;
            body: string;
            createdAt: string;
        }>, "many">;
        receipts: z.ZodArray<z.ZodObject<{
            conversationId: z.ZodString;
            lastDeliveredSeq: z.ZodNumber;
            lastReadSeq: z.ZodNumber;
        }, "strip", z.ZodTypeAny, {
            conversationId: string;
            lastReadSeq: number;
            lastDeliveredSeq: number;
        }, {
            conversationId: string;
            lastReadSeq: number;
            lastDeliveredSeq: number;
        }>, "many">;
        hasMore: z.ZodBoolean;
    }, "strip", z.ZodTypeAny, {
        conversations: {
            id: string;
            createdAt: string;
            kind: string;
        }[];
        messages: {
            id: string;
            conversationId: string;
            senderId: string;
            clientMessageId: string;
            seq: number;
            body: string;
            createdAt: string;
        }[];
        receipts: {
            conversationId: string;
            lastReadSeq: number;
            lastDeliveredSeq: number;
        }[];
        hasMore: boolean;
    }, {
        conversations: {
            id: string;
            createdAt: string;
            kind: string;
        }[];
        messages: {
            id: string;
            conversationId: string;
            senderId: string;
            clientMessageId: string;
            seq: number;
            body: string;
            createdAt: string;
        }[];
        receipts: {
            conversationId: string;
            lastReadSeq: number;
            lastDeliveredSeq: number;
        }[];
        hasMore: boolean;
    }>;
}, "strip", z.ZodTypeAny, {
    type: "sync.result";
    payload: {
        conversations: {
            id: string;
            createdAt: string;
            kind: string;
        }[];
        messages: {
            id: string;
            conversationId: string;
            senderId: string;
            clientMessageId: string;
            seq: number;
            body: string;
            createdAt: string;
        }[];
        receipts: {
            conversationId: string;
            lastReadSeq: number;
            lastDeliveredSeq: number;
        }[];
        hasMore: boolean;
    };
}, {
    type: "sync.result";
    payload: {
        conversations: {
            id: string;
            createdAt: string;
            kind: string;
        }[];
        messages: {
            id: string;
            conversationId: string;
            senderId: string;
            clientMessageId: string;
            seq: number;
            body: string;
            createdAt: string;
        }[];
        receipts: {
            conversationId: string;
            lastReadSeq: number;
            lastDeliveredSeq: number;
        }[];
        hasMore: boolean;
    };
}>, z.ZodObject<{
    type: z.ZodLiteral<"heartbeat">;
    payload: z.ZodObject<{
        nonce: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        nonce: string;
    }, {
        nonce: string;
    }>;
}, "strip", z.ZodTypeAny, {
    type: "heartbeat";
    payload: {
        nonce: string;
    };
}, {
    type: "heartbeat";
    payload: {
        nonce: string;
    };
}>, z.ZodObject<{
    type: z.ZodLiteral<"error">;
    payload: z.ZodObject<{
        code: z.ZodString;
        message: z.ZodString;
        retryable: z.ZodOptional<z.ZodBoolean>;
        retryAfterMs: z.ZodOptional<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        code: string;
        message: string;
        retryable?: boolean | undefined;
        retryAfterMs?: number | undefined;
    }, {
        code: string;
        message: string;
        retryable?: boolean | undefined;
        retryAfterMs?: number | undefined;
    }>;
}, "strip", z.ZodTypeAny, {
    type: "error";
    payload: {
        code: string;
        message: string;
        retryable?: boolean | undefined;
        retryAfterMs?: number | undefined;
    };
}, {
    type: "error";
    payload: {
        code: string;
        message: string;
        retryable?: boolean | undefined;
        retryAfterMs?: number | undefined;
    };
}>]>>;
export type ServerToClient = z.infer<typeof ServerToClientSchema>;
export declare function serverEnvelope(type: ServerToClient['type'], payload: unknown, requestId?: string): string;
export declare function clientEnvelope(type: ClientToServer['type'], payload: unknown, requestId?: string): string;
export declare function isServerToClient(value: unknown): value is ServerToClient;
