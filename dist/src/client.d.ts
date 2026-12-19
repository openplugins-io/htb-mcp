import type { AppConfig } from "./config.js";
export type ApiVersion = "v4" | "v5";
export type HttpMethod = "GET" | "POST";
export type QueryValue = string | number | boolean | readonly (string | number)[] | undefined;
export interface HtbRequestOptions {
    version?: ApiVersion;
    method?: HttpMethod;
    query?: Record<string, QueryValue>;
    body?: unknown;
    responseType?: "json" | "text";
    retry?: boolean;
}
type FetchLike = typeof fetch;
export declare class HtbClient {
    readonly config: AppConfig;
    private readonly fetchImpl;
    constructor(config: AppConfig, fetchImpl?: FetchLike);
    get<T>(path: string, options?: Omit<HtbRequestOptions, "method">): Promise<T>;
    post<T>(path: string, options?: Omit<HtbRequestOptions, "method">): Promise<T>;
    /**
     * Fetch a signed download URL without any HTB credentials. Storage backends
     * such as S3 reject requests that carry both a presigned signature and a
     * bearer token.
     */
    fetchExternal(rawUrl: string): Promise<Response>;
    private validateDownloadUrl;
    request<T>(path: string, options?: HtbRequestOptions): Promise<T>;
    private shouldRetry;
    private buildUrl;
    private headers;
    private parseSuccess;
    private errorFromResponse;
}
export {};
