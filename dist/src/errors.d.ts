export type HtbErrorCode = "AUTH_MISSING" | "AUTH_FAILED" | "API_ERROR" | "NETWORK_ERROR" | "INVALID_RESPONSE" | "RATE_LIMITED" | "NOT_FOUND" | "CONFLICT" | "VPN_ERROR" | "OPENVPN_ERROR";
export interface HtbErrorOptions {
    code: HtbErrorCode;
    message: string;
    status?: number;
    endpoint?: string;
    hint?: string;
    details?: unknown;
}
export declare class HtbError extends Error {
    readonly code: HtbErrorCode;
    readonly status: number | undefined;
    readonly endpoint: string | undefined;
    readonly hint: string | undefined;
    readonly details: unknown;
    constructor(options: HtbErrorOptions);
    toJSON(): Record<string, unknown>;
}
export declare function toHtbError(error: unknown): HtbError;
