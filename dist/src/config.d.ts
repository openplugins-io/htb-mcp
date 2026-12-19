export interface AppConfig {
    token: string | undefined;
    sessionCookie: string | undefined;
    labsUrl: string;
    timeoutMs: number;
    maxRetries: number;
    vpnDir: string;
    downloadDir: string;
    downloadTimeoutMs: number;
    openvpnBin: string;
    openvpnUseSudo: boolean;
}
export declare function loadConfig(env?: NodeJS.ProcessEnv): AppConfig;
/** Load `.env` if present without making it a hard dependency. */
export declare function loadDotEnv(path?: string): void;
