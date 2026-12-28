interface TokenBucketState {
  tokens: number
  lastRefill: number
}

export class TokenBucket {
  private buckets = new Map<string, TokenBucketState>()

  constructor(
    private burst: number,
    private refillPer10s: number
  ) {}

  check(key: string): { allowed: boolean; retryAfterMs: number } {
    const now = Date.now()
    const state = this.buckets.get(key) ?? {
      tokens: this.burst,
      lastRefill: now,
    }

    const refillMs = (10000 / this.refillPer10s) * (now - state.lastRefill)
    state.tokens = Math.min(this.burst, state.tokens + refillMs)
    state.lastRefill = now

    if (state.tokens >= 1) {
      state.tokens -= 1
      this.buckets.set(key, state)
      return { allowed: true, retryAfterMs: 0 }
    }

    this.buckets.set(key, state)
    return {
      allowed: false,
      retryAfterMs: Math.ceil((1 - state.tokens) * (10000 / this.refillPer10s)),
    }
  }
}
