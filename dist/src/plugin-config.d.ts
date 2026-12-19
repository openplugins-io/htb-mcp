export declare const CONFIG_STORAGE_KEY = "config";
export declare const CONFIG_FIELDS: readonly ["HTB_TOKEN", "HTB_SESSION_COOKIE"];
export type ConfigField = (typeof CONFIG_FIELDS)[number];
export type StoredConfig = Partial<Record<ConfigField, string>>;
export declare const MAX_CONFIG_VALUE_LENGTH = 16384;
export interface ConfigStatus {
    configured: boolean;
    editable: boolean;
    saved: string[];
    values: Record<string, string>;
    missing: string[];
    note: string;
}
export declare function parseStoredConfig(value: unknown): StoredConfig;
export declare function mergeConfigValues(current: StoredConfig, values: Record<string, string>): {
    ok: true;
    config: StoredConfig;
} | {
    ok: false;
    message: string;
};
export declare function configEnvironment(config: StoredConfig): Record<string, string> | undefined;
export declare function statusFor(config: StoredConfig, external: boolean, env?: NodeJS.ProcessEnv): ConfigStatus;
