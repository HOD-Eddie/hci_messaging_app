export declare class TokenBucket {
    private burst;
    private refillPer10s;
    private buckets;
    constructor(burst: number, refillPer10s: number);
    check(key: string): {
        allowed: boolean;
        retryAfterMs: number;
    };
}
