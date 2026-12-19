import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import plugin from "../src/plugin.js";

type McpConfig = { type: string; command: string[] };

function makeContext(existing?: McpConfig) {
  const servers = new Map<string, McpConfig>();
  if (existing) servers.set("htb", existing);
  const calls: Array<[string, McpConfig]> = [];
  const ctx = {
    mcp: {
      transform: async (
        callback: (editor: {
          get(name: string): McpConfig | undefined;
          set(name: string, config: McpConfig): void;
        }) => void,
      ) => {
        callback({
          get: (name) => servers.get(name),
          set: (name, config) => {
            calls.push([name, config]);
            servers.set(name, config);
          },
        });
        return { dispose: async () => {} };
      },
    },
  };
  return { ctx, calls, servers };
}

test("declares the htb-mcp plugin id", () => {
  assert.equal(plugin.id, "htb-mcp");
});

test("registers a local htb MCP server pointing at the compiled entry", async () => {
  const { ctx, calls, servers } = makeContext();
  await plugin.setup(ctx as never);

  assert.equal(calls.length, 1);
  const [name, config] = calls[0]!;
  assert.equal(name, "htb");
  assert.equal(config.type, "local");
  assert.equal(config.command[0], "node");
  assert.match(config.command[1]!, /dist[\\/]src[\\/]index\.js$/);
  assert.equal(existsSync(config.command[1]!), true);
  assert.equal("environment" in config, false);
  assert.deepEqual(servers.get("htb"), config);
});

test("leaves an existing htb MCP server untouched", async () => {
  const existing: McpConfig = {
    type: "local",
    command: ["custom-node", "/custom/mcp-entry.js"],
  };
  const { ctx, calls, servers } = makeContext(existing);
  await plugin.setup(ctx as never);

  assert.equal(calls.length, 0);
  assert.deepEqual(servers.get("htb"), existing);
});
