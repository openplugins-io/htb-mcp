import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test, { afterEach, beforeEach } from "node:test";
import plugin from "../src/plugin.js";

type McpConfig = { type: string; command: string[]; environment?: Record<string, string> };

type RpcContext = {
  signal: AbortSignal;
  error: (code: string, message: string, data: { message: string }) => any;
};

const ENV_KEYS = ["HTB_TOKEN", "HTB_APP_TOKEN", "HTB_SESSION_COOKIE"] as const;
let savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  savedEnv = {};
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = savedEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function makeContext(options: { existing?: McpConfig; stored?: unknown } = {}) {
  const base = new Map<string, McpConfig>();
  if (options.existing) base.set("htb", { ...options.existing });
  let servers = new Map<string, McpConfig>();
  for (const [name, config] of base) servers.set(name, { ...config });
  const calls: Array<[string, McpConfig]> = [];
  const transforms: Array<(editor: any) => void> = [];
  const data = new Map<string, unknown>();
  if ("stored" in options) data.set("config", options.stored);
  let registered: { definition: any; handlers: Record<string, any> } | undefined;
  let reloads = 0;

  function editor() {
    return {
      get: (name: string) => servers.get(name),
      set: (name: string, config: McpConfig) => {
        calls.push([name, config]);
        servers.set(name, config);
      },
      list: () => [...servers.entries()],
      update: (name: string, update: (config: McpConfig) => void) => {
        const current = servers.get(name);
        if (!current) return;
        const next = { ...current };
        update(next);
        servers.set(name, next);
      },
      remove: (name: string) => {
        servers.delete(name);
      },
    };
  }

  const ctx = {
    storage: {
      get: async (key: string) => data.get(key),
      set: async (key: string, value: unknown) => {
        data.set(key, value);
      },
      remove: async (key: string) => {
        data.delete(key);
      },
    },
    mcp: {
      transform: async (callback: (ed: any) => void) => {
        transforms.push(callback);
        callback(editor());
        return { dispose: async () => {} };
      },
      reload: async () => {
        reloads += 1;
        servers = new Map();
        for (const [name, config] of base) servers.set(name, { ...config });
        for (const callback of transforms) callback(editor());
      },
    },
    rpc: {
      register: async (definition: any, handlers: Record<string, any>) => {
        registered = { definition, handlers };
        return { events: { emit: async () => {} }, dispose: async () => {} };
      },
    },
  };

  return {
    ctx,
    data,
    calls,
    getServer: () => servers.get("htb"),
    getRegistered: () => registered,
    reloadCount: () => reloads,
    async rpc(method: string, input: unknown) {
      assert.ok(registered, "RPC was not registered");
      let rpcError: any;
      const context: RpcContext = {
        signal: new AbortController().signal,
        error: (code, message, data) => {
          rpcError = { code, message, data };
          return rpcError;
        },
      };
      const result = await registered.handlers[method](input, context);
      return { result, error: rpcError };
    },
  };
}

test("declares the htb-mcp plugin id", () => {
  assert.equal(plugin.id, "htb-mcp");
});

test("registers a local htb MCP server and the configuration RPC without stored config", async () => {
  const env = makeContext();
  await plugin.setup(env.ctx as never);

  assert.equal(env.calls.length, 1);
  const [name, config] = env.calls[0]!;
  assert.equal(name, "htb");
  assert.equal(config.type, "local");
  assert.equal(config.command[0], "node");
  assert.match(config.command[1]!, /dist[\\/]src[\\/]index\.js$/);
  assert.equal(existsSync(config.command[1]!), true);
  assert.equal("environment" in config, false);
  assert.deepEqual(env.getServer(), config);

  const registered = env.getRegistered();
  assert.ok(registered);
  assert.equal(registered.definition.id, "htb-mcp");
  assert.deepEqual(Object.keys(registered.handlers).sort(), ["clear", "configure", "status"]);
  const status = await env.rpc("status", {});
  assert.equal(status.error, undefined);
  assert.deepEqual(status.result, {
    configured: false,
    editable: true,
    saved: [],
    values: {},
    missing: ["HTB_TOKEN"],
    note: "",
  });
});

test("leaves an existing htb MCP server untouched and makes config non-editable", async () => {
  const existing: McpConfig = {
    type: "local",
    command: ["custom-node", "/custom/mcp-entry.js"],
  };
  const env = makeContext({ existing, stored: { HTB_TOKEN: "old-token" } });
  await plugin.setup(env.ctx as never);

  assert.equal(env.calls.length, 0);
  assert.deepEqual(env.getServer(), existing);
  const status = await env.rpc("status", {});
  assert.equal(status.result.configured, true);
  assert.equal(status.result.editable, false);
  assert.match(status.result.note, /opencode\.json/);

  const configure = await env.rpc("configure", { values: { HTB_TOKEN: "new-token" } });
  assert.equal(configure.error?.code, "failed");
  assert.match(configure.error?.message ?? "", /opencode\.json/);
  assert.deepEqual(env.data.get("config"), { HTB_TOKEN: "old-token" });
  assert.equal(env.reloadCount(), 0);

  const clear = await env.rpc("clear", {});
  assert.equal(clear.error, undefined);
  assert.equal(clear.result.editable, false);
  assert.equal(env.data.has("config"), false);
  assert.equal(env.calls.length, 0);
  assert.deepEqual(env.getServer(), existing);
});

test("injects stored credentials into the MCP environment and never returns them", async () => {
  const env = makeContext({
    stored: {
      HTB_TOKEN: " stored-token ",
      HTB_SESSION_COOKIE: "stored-cookie",
      IGNORED: "ignored",
    },
  });
  await plugin.setup(env.ctx as never);

  assert.deepEqual(env.getServer()?.environment, {
    HTB_TOKEN: "stored-token",
    HTB_SESSION_COOKIE: "stored-cookie",
  });
  const status = await env.rpc("status", {});
  assert.deepEqual(status.result, {
    configured: true,
    editable: true,
    saved: ["HTB_TOKEN", "HTB_SESSION_COOKIE"],
    values: {},
    missing: [],
    note: "",
  });
  assert.equal(JSON.stringify(status.result).includes("stored-token"), false);
  assert.equal(JSON.stringify(status.result).includes("stored-cookie"), false);
});

test("treats corrupt stored configuration as empty", async () => {
  for (const stored of ["bad", ["token"], { HTB_TOKEN: 5, HTB_SESSION_COOKIE: "\nbad" }]) {
    const env = makeContext({ stored });
    await plugin.setup(env.ctx as never);
    assert.equal("environment" in (env.getServer() ?? {}), false);
    const status = await env.rpc("status", {});
    assert.equal(status.result.configured, false);
  }
});

test("configure persists a token, reloads MCP, and clears an optional field", async () => {
  const env = makeContext();
  await plugin.setup(env.ctx as never);

  const configured = await env.rpc("configure", {
    values: { HTB_TOKEN: " dummy-token ", HTB_SESSION_COOKIE: " dummy-cookie " },
  });
  assert.equal(configured.error, undefined);
  assert.deepEqual(configured.result, {
    configured: true,
    editable: true,
    saved: ["HTB_TOKEN", "HTB_SESSION_COOKIE"],
    values: {},
    missing: [],
    note: "",
  });
  assert.equal(JSON.stringify(configured.result).includes("dummy-token"), false);
  assert.equal(JSON.stringify(configured.result).includes("dummy-cookie"), false);
  assert.deepEqual(env.data.get("config"), {
    HTB_TOKEN: "dummy-token",
    HTB_SESSION_COOKIE: "dummy-cookie",
  });
  assert.equal(env.reloadCount(), 1);
  assert.deepEqual(env.getServer()?.environment, {
    HTB_TOKEN: "dummy-token",
    HTB_SESSION_COOKIE: "dummy-cookie",
  });

  const cleared = await env.rpc("configure", { values: { HTB_SESSION_COOKIE: "" } });
  assert.equal(cleared.error, undefined);
  assert.equal(cleared.result.configured, true);
  assert.deepEqual(cleared.result.saved, ["HTB_TOKEN"]);
  assert.deepEqual(env.data.get("config"), { HTB_TOKEN: "dummy-token" });
  assert.equal(env.reloadCount(), 2);
  assert.deepEqual(env.getServer()?.environment, { HTB_TOKEN: "dummy-token" });
});

test("configure rejects unknown, non-string, oversized, and control-character values", async () => {
  const cases: Array<Record<string, unknown>> = [
    { OTHER: "x" },
    { HTB_TOKEN: 5 },
    { HTB_TOKEN: "x".repeat(16_385) },
    { HTB_TOKEN: "line\nbreak" },
    { HTB_TOKEN: "nul\0byte" },
  ];
  for (const values of cases) {
    const env = makeContext();
    await plugin.setup(env.ctx as never);
    const response = await env.rpc("configure", { values });
    assert.equal(response.error?.code, "failed");
    assert.equal(typeof response.error?.message, "string");
    assert.equal(env.data.has("config"), false);
    assert.equal(env.reloadCount(), 0);
  }
});

test("configure rejects a final state with missing required credentials without partial save", async () => {
  const env = makeContext({
    stored: { HTB_TOKEN: "kept-token", HTB_SESSION_COOKIE: "kept-cookie" },
  });
  await plugin.setup(env.ctx as never);

  const response = await env.rpc("configure", {
    values: { HTB_TOKEN: "", HTB_SESSION_COOKIE: "" },
  });
  assert.equal(response.error?.code, "failed");
  assert.match(response.error?.message ?? "", /HTB App Token or session cookie/);
  assert.deepEqual(env.data.get("config"), {
    HTB_TOKEN: "kept-token",
    HTB_SESSION_COOKIE: "kept-cookie",
  });
  assert.equal(env.reloadCount(), 0);
  assert.equal(env.getServer()?.environment?.HTB_TOKEN, "kept-token");
});

test("environment credentials satisfy required state and remain after clear", async () => {
  process.env.HTB_TOKEN = "env-token";
  const env = makeContext({ stored: { HTB_TOKEN: "stored-token" } });
  await plugin.setup(env.ctx as never);

  const status = await env.rpc("status", {});
  assert.equal(status.result.configured, true);
  assert.deepEqual(status.result.saved, ["HTB_TOKEN"]);
  assert.equal(status.result.note, "");

  const cleared = await env.rpc("configure", { values: { HTB_TOKEN: "" } });
  assert.equal(cleared.error, undefined);
  assert.equal(cleared.result.configured, true);
  assert.deepEqual(cleared.result.saved, []);
  assert.deepEqual(cleared.result.missing, []);
  assert.match(cleared.result.note, /environment/);
  assert.equal(env.data.has("config"), false);
  assert.equal("environment" in (env.getServer() ?? {}), false);
});

test("clear removes stored configuration, reloads, and is idempotent", async () => {
  const env = makeContext({ stored: { HTB_TOKEN: "stored-token" } });
  await plugin.setup(env.ctx as never);

  const first = await env.rpc("clear", {});
  assert.equal(first.error, undefined);
  assert.equal(first.result.configured, false);
  assert.equal(env.data.has("config"), false);
  assert.equal(env.reloadCount(), 1);
  assert.equal("environment" in (env.getServer() ?? {}), false);

  const second = await env.rpc("clear", {});
  assert.equal(second.error, undefined);
  assert.equal(second.result.configured, false);
  assert.equal(env.reloadCount(), 2);
});
