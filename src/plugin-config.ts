export const CONFIG_STORAGE_KEY = "config";
export const CONFIG_FIELDS = ["HTB_TOKEN", "HTB_SESSION_COOKIE"] as const;
export type ConfigField = (typeof CONFIG_FIELDS)[number];
export type StoredConfig = Partial<Record<ConfigField, string>>;
export const MAX_CONFIG_VALUE_LENGTH = 16_384;

export interface ConfigStatus {
  configured: boolean;
  editable: boolean;
  saved: string[];
  values: Record<string, string>;
  missing: string[];
  note: string;
}

const ALLOWED_FIELDS = new Set<string>(CONFIG_FIELDS);

function hasControl(value: string): boolean {
  return value.includes("\0") || value.includes("\r") || value.includes("\n");
}

function validValue(value: string): boolean {
  return value.length <= MAX_CONFIG_VALUE_LENGTH && !hasControl(value);
}

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function parseStoredConfig(value: unknown): StoredConfig {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const raw = value as Record<string, unknown>;
  const config: StoredConfig = {};
  for (const field of CONFIG_FIELDS) {
    const entry = raw[field];
    if (typeof entry !== "string" || hasControl(entry)) continue;
    const trimmed = entry.trim();
    if (trimmed === "" || !validValue(trimmed)) continue;
    config[field] = trimmed;
  }
  return config;
}

export function mergeConfigValues(
  current: StoredConfig,
  values: Record<string, string>,
): { ok: true; config: StoredConfig } | { ok: false; message: string } {
  if (!values || typeof values !== "object" || Array.isArray(values)) {
    return { ok: false, message: "Configuration values must be an object." };
  }
  const next: StoredConfig = { ...current };
  for (const key of Object.keys(values)) {
    if (!ALLOWED_FIELDS.has(key)) {
      return { ok: false, message: "Unknown configuration field." };
    }
    const raw = values[key];
    if (typeof raw !== "string") {
      return { ok: false, message: "Configuration values must be strings." };
    }
    if (hasControl(raw)) {
      return { ok: false, message: "Configuration value is invalid." };
    }
    const trimmed = raw.trim();
    if (trimmed === "") {
      delete next[key as ConfigField];
      continue;
    }
    if (!validValue(trimmed)) {
      return { ok: false, message: "Configuration value is invalid." };
    }
    next[key as ConfigField] = trimmed;
  }
  return { ok: true, config: next };
}

export function configEnvironment(config: StoredConfig): Record<string, string> | undefined {
  const environment: Record<string, string> = {};
  for (const field of CONFIG_FIELDS) {
    const value = config[field];
    if (value) environment[field] = value;
  }
  return Object.keys(environment).length > 0 ? environment : undefined;
}

export function statusFor(
  config: StoredConfig,
  external: boolean,
  env: NodeJS.ProcessEnv = process.env,
): ConfigStatus {
  const saved = CONFIG_FIELDS.filter((field) => {
    const value = config[field];
    return typeof value === "string" && value !== "";
  });
  const storedCredential = Boolean(config.HTB_TOKEN || config.HTB_SESSION_COOKIE);
  const envCredential = Boolean(
    nonEmpty(env.HTB_TOKEN) ||
      nonEmpty(env.HTB_APP_TOKEN) ||
      nonEmpty(env.HTB_SESSION_COOKIE),
  );
  const configured = storedCredential || envCredential;
  let note = "";
  if (external) {
    note = "htb is configured in opencode.json; edit it there to change or remove the server.";
  } else if (!storedCredential && envCredential) {
    note = "HTB credentials are provided by OpenCode's environment.";
  }
  return {
    configured,
    editable: !external,
    saved,
    values: {},
    missing: configured ? [] : ["HTB_TOKEN"],
    note,
  };
}
