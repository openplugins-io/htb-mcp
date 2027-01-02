import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { HtbApi } from "../src/api.js";
import { HtbClient } from "../src/client.js";
import type { AppConfig } from "../src/config.js";
import { registerTools } from "../src/tools.js";
import { jsonResponse, makeConfig, textResponse } from "./helpers.js";

type JsonObject = Record<string, unknown>;
type FetchHandler = (url: URL, init: RequestInit) => Response | Promise<Response>;
type ToolResult = Awaited<ReturnType<Client["callTool"]>>;

interface RecordedRequest {
  method: string;
  path: string;
  body: unknown;
}

interface ToolTestContext {
  client: Client;
  root: string;
  vpnDir: string;
  downloadDir: string;
  requests: RecordedRequest[];
  call(name: string, args?: Record<string, unknown>): Promise<JsonObject>;
  callError(name: string, args?: Record<string, unknown>): Promise<JsonObject>;
}

const ACTIVE_MACHINE = {
  id: 305,
  name: "Sunday",
  ip: "10.129.1.42",
  isSpawning: false,
  expires_at: "2026-11-25T17:00:00.000000Z",
  type: "machine",
  vpn_server_id: 1,
  vpn_server_type: "Machines VIP+",
};

const MACHINE_PROFILE = {
  info: {
    id: 305,
    name: "Sunday",
    os: "Linux",
    difficultyText: "Easy",
    points: 20,
    state: "active",
    free: true,
    active: true,
    retired: false,
    authUserInUserOwns: true,
    authUserInRootOwns: false,
    todo: false,
    rating: 4.5,
    releaseDate: "2018-08-04T16:00:00.000Z",
    synopsis: "A Sunday stroll.",
    maker: { name: "makemaker" },
    user_owns_count: 1234,
    root_owns_count: 567,
    playInfo: null,
  },
};

const CHALLENGE = {
  challenge: {
    id: 883,
    name: "Flag Command",
    category_name: "Web",
    difficulty: "Easy",
    points: 20,
    state: "active",
    download: true,
    docker: true,
    is_owned: false,
    solves: 100,
    rating: 4.5,
    release_date: "2026-01-01T00:00:00.000000Z",
    description: "Find the hidden command.",
    creator_name: "maker",
    file_name: "challenge.zip",
    file_password: "hackthebox",
    docker_status: "ready",
    docker_ip: "10.10.10.10",
    docker_ports: [31337],
    play_info: {
      status: "ready",
      ip: "10.10.10.10",
      ports: [31337],
      expires_at: "2026-11-25T17:00:00.000000Z",
    },
  },
};

const VPN_CONNECTIONS = {
  data: [
    {
      type: "labs",
      location_type_friendly: "US - VIP+",
      assigned_server: {
        id: 1,
        friendly_name: "US VIP+ 1",
        current_clients: 100,
        location: "US",
        location_type_friendly: "US - VIP+",
      },
      available: true,
    },
  ],
};

const VPN_SERVERS = {
  status: true,
  data: {
    assigned: {
      id: 1,
      friendly_name: "US VIP+ 1",
      current_clients: 100,
      location: "US",
      location_type_friendly: "US - VIP+",
    },
    options: {
      US: {
        "US - VIP+": {
          servers: {
            "1": {
              id: 1,
              friendly_name: "US VIP+ 1",
              current_clients: 100,
              full: false,
              location: "US",
              location_type_friendly: "US - VIP+",
            },
            "2": {
              id: 2,
              friendly_name: "US VIP+ 2",
              current_clients: 4,
              full: false,
              location: "US",
              location_type_friendly: "US - VIP+",
            },
          },
        },
      },
    },
  },
};

const OVPN_PROFILE = [
  "client",
  "dev tun",
  "proto udp",
  "remote vpn.example.test 1337",
  "<ca>",
].join("\n");

async function withTools(
  handler: FetchHandler,
  run: (context: ToolTestContext) => Promise<void>,
  options: { config?: (root: string) => Partial<AppConfig> } = {},
): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "htb-mcp-tools-"));
  const vpnDir = join(root, "vpn");
  const downloadDir = join(root, "downloads");
  const requests: RecordedRequest[] = [];

  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const method = init?.method ?? "GET";
    let body: unknown;
    if (typeof init?.body === "string") {
      body = JSON.parse(init.body);
    }
    requests.push({ method, path: url.pathname, body });
    return handler(url, init ?? {});
  }) as typeof fetch;

  const config = makeConfig({
    vpnDir,
    downloadDir,
    maxRetries: 0,
    ...options.config?.(root),
  });
  const api = new HtbApi(new HtbClient(config, fetchImpl));
  const server = new McpServer({ name: "htb-mcp-test", version: "0.0.0" });
  registerTools(server, { api, config });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "htb-mcp-test-client", version: "0.0.0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  try {
    await run({
      client,
      root,
      vpnDir,
      downloadDir,
      requests,
      call: async (name, args = {}) =>
        parseToolJson(await client.callTool({ name, arguments: args })),
      callError: async (name, args = {}) =>
        parseToolError(await client.callTool({ name, arguments: args })),
    });
  } finally {
    await client.close();
    await server.close();
    await rm(root, { recursive: true, force: true });
  }
}

function parseToolJson(result: ToolResult): JsonObject {
  assert.equal(result.isError, undefined);
  return parseToolText(result);
}

function parseToolError(result: ToolResult): JsonObject {
  assert.equal(result.isError, true);
  return parseToolText(result);
}

function parseToolText(result: ToolResult): JsonObject {
  const content = result.content;
  assert.ok(Array.isArray(content));
  const first = content[0] as { type?: string; text?: string } | undefined;
  assert.ok(first && first.type === "text" && typeof first.text === "string");
  return JSON.parse(first.text) as JsonObject;
}

function asObject(value: unknown): JsonObject {
  assert.ok(value && typeof value === "object" && !Array.isArray(value));
  return value as JsonObject;
}

function asArray(value: unknown): unknown[] {
  assert.ok(Array.isArray(value));
  return value;
}

function unexpectedEndpoint(url: URL, init: RequestInit): never {
  throw new Error(`Unexpected request ${init.method ?? "GET"} ${url.pathname}`);
}

test("declares complete hints and input schemas for every tool", async () => {
  await withTools(
    () => jsonResponse({}),
    async ({ client }) => {
      const { tools } = await client.listTools();
      assert.equal(tools.length, 29);

      const expectedHints: Record<
        string,
        { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean }
      > = {
        htb_status: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
        htb_list_machines: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
        htb_get_machine: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
        htb_launch_machine: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
        htb_stop_machine: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
        htb_reset_machine: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
        htb_extend_machine: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
        htb_vpn_servers: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
        htb_vpn_switch: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
        htb_vpn_resolve: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
        htb_vpn_download: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
        htb_vpn_connect: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
        htb_vpn_disconnect: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
        htb_vpn_status: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
        htb_submit_flag: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
        htb_list_challenges: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
        htb_list_challenge_categories: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
        htb_get_challenge: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
        htb_start_challenge: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
        htb_stop_challenge: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
        htb_challenge_status: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
        htb_download_challenge: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
        htb_list_sherlocks: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
        htb_list_sherlock_categories: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
        htb_get_sherlock: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
        htb_sherlock_tasks: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
        htb_sherlock_progress: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
        htb_download_sherlock: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
        htb_submit_sherlock_answer: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
      };

      assert.deepEqual(
        tools.map((tool) => tool.name).sort(),
        Object.keys(expectedHints).sort(),
      );

      for (const tool of tools) {
        const expected = expectedHints[tool.name];
        assert.ok(expected, `No expected hints for ${tool.name}`);
        const annotations = tool.annotations;
        assert.ok(annotations, `${tool.name} must declare annotations`);
        assert.equal(annotations.readOnlyHint, expected.readOnlyHint, `${tool.name} readOnlyHint`);
        assert.equal(
          annotations.destructiveHint,
          expected.destructiveHint,
          `${tool.name} destructiveHint`,
        );
        assert.equal(
          annotations.idempotentHint,
          expected.idempotentHint,
          `${tool.name} idempotentHint`,
        );
        assert.equal(annotations.openWorldHint, true, `${tool.name} openWorldHint`);
        assert.equal(typeof annotations.readOnlyHint, "boolean");
        assert.equal(typeof annotations.destructiveHint, "boolean");
        assert.equal(typeof annotations.idempotentHint, "boolean");
        assert.equal(typeof annotations.openWorldHint, "boolean");
        assert.equal(tool.inputSchema.type, "object", `${tool.name} inputSchema`);
      }
    },
  );
});

test("htb_get_machine returns machine profile details and raw data", async () => {
  await withTools(
    (url, init) => {
      if (url.pathname === "/api/v4/machine/profile/305") {
        return jsonResponse(MACHINE_PROFILE);
      }
      return unexpectedEndpoint(url, init);
    },
    async ({ call }) => {
      const result = await call("htb_get_machine", { target: 305, include_raw: true });
      assert.equal(result.id, 305);
      assert.equal(result.name, "Sunday");
      assert.equal(result.description, "A Sunday stroll.");
      assert.equal(result.maker, "makemaker");
      assert.equal(result.userOwns, 1234);
      assert.equal(result.rootOwns, 567);
      assert.equal(asObject(result.raw).id, 305);
    },
  );
});

test("htb_stop_machine terminates the active machine", async () => {
  await withTools(
    (url, init) => {
      if (url.pathname === "/api/v5/virtual_machine/active") {
        return jsonResponse({ info: ACTIVE_MACHINE });
      }
      if (url.pathname === "/api/v4/vm/terminate" && init.method === "POST") {
        return jsonResponse({ success: true, message: "Machine terminated." });
      }
      return unexpectedEndpoint(url, init);
    },
    async ({ call, requests }) => {
      const result = await call("htb_stop_machine");
      assert.equal(result.action, "terminated");
      assert.equal(asObject(result.machine).id, 305);
      const terminate = requests.find((request) => request.path === "/api/v4/vm/terminate");
      assert.deepEqual(terminate?.body, { machine_id: 305 });
    },
  );
});

test("htb_reset_machine requests a reset for the active machine", async () => {
  await withTools(
    (url, init) => {
      if (url.pathname === "/api/v5/virtual_machine/active") {
        return jsonResponse({ info: ACTIVE_MACHINE });
      }
      if (url.pathname === "/api/v4/vm/reset" && init.method === "POST") {
        return jsonResponse({ success: true, message: "Machine reset." });
      }
      return unexpectedEndpoint(url, init);
    },
    async ({ call, requests }) => {
      const result = await call("htb_reset_machine");
      assert.equal(result.action, "reset_requested");
      assert.equal(asObject(result.machine).id, 305);
      const reset = requests.find((request) => request.path === "/api/v4/vm/reset");
      assert.deepEqual(reset?.body, { machine_id: 305 });
    },
  );
});

test("htb_extend_machine extends the active machine", async () => {
  await withTools(
    (url, init) => {
      if (url.pathname === "/api/v5/virtual_machine/active") {
        return jsonResponse({ info: ACTIVE_MACHINE });
      }
      if (url.pathname === "/api/v4/vm/extend" && init.method === "POST") {
        return jsonResponse({ success: true, message: "Machine extended." });
      }
      return unexpectedEndpoint(url, init);
    },
    async ({ call, requests }) => {
      const result = await call("htb_extend_machine");
      assert.equal(result.action, "extended");
      assert.equal(asObject(result.machine).id, 305);
      const extend = requests.find((request) => request.path === "/api/v4/vm/extend");
      assert.deepEqual(extend?.body, { machine_id: 305 });
    },
  );
});

test("htb_vpn_servers lists servers sorted by client load and shows assignments", async () => {
  await withTools(
    (url, init) => {
      if (url.pathname === "/api/v5/connections") {
        return jsonResponse(VPN_CONNECTIONS);
      }
      if (url.pathname === "/api/v4/connections/servers") {
        return jsonResponse(VPN_SERVERS);
      }
      return unexpectedEndpoint(url, init);
    },
    async ({ call }) => {
      const result = await call("htb_vpn_servers");
      assert.equal(result.product, "labs");
      const servers = asArray(result.servers).map(asObject);
      assert.deepEqual(
        servers.map((server) => server.id),
        [2, 1],
      );
      assert.equal(asObject(result.assigned).id, 1);
      assert.equal(asArray(result.assignments).length, 1);
      assert.deepEqual(result.warnings, []);
    },
  );
});

test("htb_vpn_resolve downloads the selected profile without connecting", async () => {
  await withTools(
    (url, init) => {
      if (url.pathname === "/api/v5/connections") {
        return jsonResponse(VPN_CONNECTIONS);
      }
      if (url.pathname === "/api/v4/connections/servers") {
        return jsonResponse(VPN_SERVERS);
      }
      if (url.pathname === "/api/v4/access/ovpnfile/1/0") {
        return textResponse(OVPN_PROFILE, 200, "text/plain");
      }
      return unexpectedEndpoint(url, init);
    },
    async ({ call, vpnDir }) => {
      const result = await call("htb_vpn_resolve", { server_id: 1, probe: false });
      assert.equal(result.serverId, 1);
      assert.equal(result.product, "labs");
      assert.equal(result.protocol, "udp");
      assert.equal(result.connected, false);
      assert.equal(result.localProcess, null);
      assert.equal(result.path, join(vpnDir, "htb-labs-1-udp.ovpn"));
      assert.equal(result.endpoint, "/access/ovpnfile/1/0");
      assert.deepEqual(result.remotes, [
        { host: "vpn.example.test", port: 1337, protocol: null },
      ]);
      assert.deepEqual(result.resolved, []);
    },
  );
});

test("htb_vpn_download writes the assigned profile using the requested protocol", async () => {
  await withTools(
    (url, init) => {
      if (url.pathname === "/api/v5/connections") {
        return jsonResponse(VPN_CONNECTIONS);
      }
      if (url.pathname === "/api/v4/connections/servers") {
        return jsonResponse(VPN_SERVERS);
      }
      if (url.pathname === "/api/v4/access/ovpnfile/1/0/1") {
        return textResponse(OVPN_PROFILE, 200, "text/plain");
      }
      return unexpectedEndpoint(url, init);
    },
    async ({ call, vpnDir }) => {
      const result = await call("htb_vpn_download", { protocol: "tcp" });
      const path = join(vpnDir, "htb-labs-1-tcp.ovpn");
      assert.equal(result.serverId, 1);
      assert.equal(result.product, "labs");
      assert.equal(result.protocol, "tcp");
      assert.equal(result.path, path);
      assert.equal(result.endpoint, "/access/ovpnfile/1/0/1");
      assert.equal(await readFile(path, "utf8"), OVPN_PROFILE);
    },
  );
});

test("htb_vpn_connect starts OpenVPN for a managed profile", async () => {
  let childPid: number | undefined;

  try {
    await withTools(
      (url, init) => unexpectedEndpoint(url, init),
      async ({ call, root, vpnDir }) => {
        await mkdir(vpnDir, { recursive: true });
        const profilePath = join(vpnDir, "profile.ovpn");
        await writeFile(profilePath, OVPN_PROFILE, { mode: 0o600 });

        const scriptPath = join(root, "fake-openvpn.sh");
        await writeFile(
          scriptPath,
          [
            "#!/bin/sh",
            'pidfile=""',
            'while [ "$#" -gt 0 ]; do',
            '  case "$1" in',
            '    --writepid) pidfile="$2"; shift 2 ;;',
            '    *) shift ;;',
            "  esac",
            "done",
            "sleep 30 >/dev/null 2>&1 &",
            "child=$!",
            'printf "%s" "$child" > "$pidfile"',
            "exit 0",
          ].join("\n"),
        );
        await chmod(scriptPath, 0o755);

        const result = await call("htb_vpn_connect", { config_path: profilePath });
        const localProcess = asObject(result.localProcess);
        childPid = Number(localProcess.pid);
        assert.equal(result.action, "connected");
        assert.equal(result.configPath, profilePath);
        assert.equal(localProcess.running, true);
        assert.ok(Number.isSafeInteger(childPid) && childPid > 1);
      },
      { config: (root) => ({ openvpnBin: join(root, "fake-openvpn.sh") }) },
    );
  } finally {
    if (childPid !== undefined) {
      try {
        process.kill(childPid, "SIGKILL");
      } catch {
        // The fake OpenVPN process may already have exited.
      }
    }
  }
});

test("htb_vpn_disconnect reports when no managed tunnel is running", async () => {
  await withTools(
    (url, init) => unexpectedEndpoint(url, init),
    async ({ call }) => {
      const result = await call("htb_vpn_disconnect");
      assert.equal(result.action, "not_running");
      assert.deepEqual(result.stopped, []);
    },
  );
});

test("htb_vpn_status combines HTB connection status with local state", async () => {
  await withTools(
    (url, init) => {
      if (url.pathname === "/api/v4/connection/status") {
        return jsonResponse([{ type: "labs", status: "connected" }]);
      }
      return unexpectedEndpoint(url, init);
    },
    async ({ call, vpnDir }) => {
      const result = await call("htb_vpn_status");
      assert.deepEqual(result.htb, [{ type: "labs", status: "connected" }]);
      assert.deepEqual(result.local, []);
      assert.equal(result.vpnDir, vpnDir);
    },
  );
});

test("htb_submit_flag submits a machine flag for the active machine", async () => {
  await withTools(
    (url, init) => {
      if (url.pathname === "/api/v5/virtual_machine/active") {
        return jsonResponse({ info: ACTIVE_MACHINE });
      }
      if (url.pathname === "/api/v5/machine/own" && init.method === "POST") {
        return jsonResponse({ success: true, message: "Flag accepted." });
      }
      return unexpectedEndpoint(url, init);
    },
    async ({ call, requests }) => {
      const result = await call("htb_submit_flag", {
        kind: "machine",
        flag: "HTB{machine}",
      });
      assert.equal(result.kind, "machine");
      assert.deepEqual(result.target, { id: 305, name: "Sunday" });
      assert.equal(asObject(result.result).message, "Flag accepted.");
      const submit = requests.find((request) => request.path === "/api/v5/machine/own");
      assert.deepEqual(submit?.body, { id: 305, flag: "HTB{machine}" });
    },
  );
});

test("htb_submit_flag submits a challenge flag for a resolved challenge", async () => {
  await withTools(
    (url, init) => {
      if (url.pathname === "/api/v4/challenge/info/883") {
        return jsonResponse(CHALLENGE);
      }
      if (url.pathname === "/api/v4/challenge/own" && init.method === "POST") {
        return jsonResponse({ success: true, message: "Challenge owned." });
      }
      return unexpectedEndpoint(url, init);
    },
    async ({ call, requests }) => {
      const result = await call("htb_submit_flag", {
        kind: "challenge",
        target: 883,
        flag: "HTB{challenge}",
      });
      assert.equal(result.kind, "challenge");
      assert.deepEqual(result.target, { id: 883, name: "Flag Command" });
      assert.equal(asObject(result.result).message, "Challenge owned.");
      const submit = requests.find((request) => request.path === "/api/v4/challenge/own");
      assert.deepEqual(submit?.body, {
        challenge_id: 883,
        flag: "HTB{challenge}",
      });
    },
  );
});

test("htb_list_challenge_categories returns category IDs and names", async () => {
  await withTools(
    (url, init) => {
      if (url.pathname === "/api/v4/challenge/categories/list") {
        return jsonResponse({ info: [{ id: 1, name: "Web", icon: "web-icon" }] });
      }
      return unexpectedEndpoint(url, init);
    },
    async ({ call }) => {
      const result = await call("htb_list_challenge_categories");
      assert.deepEqual(result.categories, [{ id: 1, name: "Web", icon: "web-icon" }]);
    },
  );
});

test("htb_get_challenge returns challenge details", async () => {
  await withTools(
    (url, init) => {
      if (url.pathname === "/api/v4/challenge/info/883") {
        return jsonResponse(CHALLENGE);
      }
      return unexpectedEndpoint(url, init);
    },
    async ({ call }) => {
      const result = await call("htb_get_challenge", { target: 883 });
      assert.equal(result.id, 883);
      assert.equal(result.name, "Flag Command");
      assert.equal(result.category, "Web");
      assert.equal(result.description, "Find the hidden command.");
      assert.equal(result.filePassword, "hackthebox");
      assert.equal(result.hasDocker, true);
    },
  );
});

test("htb_list_sherlock_categories returns category IDs and names", async () => {
  await withTools(
    (url, init) => {
      if (url.pathname === "/api/v4/sherlocks/categories/list") {
        return jsonResponse({ info: [{ id: 2, name: "Malware Analysis", icon: "virus" }] });
      }
      return unexpectedEndpoint(url, init);
    },
    async ({ call }) => {
      const result = await call("htb_list_sherlock_categories");
      assert.deepEqual(result.categories, [
        { id: 2, name: "Malware Analysis", icon: "virus" },
      ]);
    },
  );
});

test("htb_sherlock_progress returns progress for a resolved Sherlock", async () => {
  await withTools(
    (url, init) => {
      if (url.pathname === "/api/v4/sherlocks/565") {
        return jsonResponse({ data: { id: 565, name: "Safecracker" } });
      }
      if (url.pathname === "/api/v4/sherlocks/565/progress") {
        return jsonResponse({
          data: {
            is_owned: true,
            own_rank: 12,
            progress: 50,
            tasks_answered: 3,
            total_tasks: 6,
          },
        });
      }
      return unexpectedEndpoint(url, init);
    },
    async ({ call }) => {
      const result = await call("htb_sherlock_progress", { target: 565 });
      assert.deepEqual(result.sherlock, { id: 565, name: "Safecracker" });
      assert.equal(result.isOwned, true);
      assert.equal(result.ownRank, 12);
      assert.equal(result.progress, 50);
      assert.equal(result.tasksAnswered, 3);
      assert.equal(result.totalTasks, 6);
    },
  );
});

test("htb_download_sherlock downloads and hashes the evidence archive", async () => {
  await withTools(
    (url, init) => {
      if (url.pathname === "/api/v4/sherlocks/565") {
        return jsonResponse({ data: { id: 565, name: "Safecracker" } });
      }
      if (url.pathname === "/api/v4/sherlocks/565/play") {
        return jsonResponse({
          data: { file_name: "evidence.zip", file_password: "sherlock-pass" },
        });
      }
      if (url.pathname === "/api/v4/sherlocks/565/download_link") {
        return jsonResponse({
          url: "https://labs.hackthebox.com/files/565.zip",
          expires_in: 300,
        });
      }
      if (url.pathname === "/files/565.zip") {
        return new Response("evidence-bytes", {
          status: 200,
          headers: { "content-type": "application/zip" },
        });
      }
      return unexpectedEndpoint(url, init);
    },
    async ({ call, downloadDir }) => {
      const result = await call("htb_download_sherlock", { target: 565 });
      const path = join(downloadDir, "sherlocks", "565", "evidence.zip");
      assert.deepEqual(result.sherlock, { id: 565, name: "Safecracker" });
      assert.equal(result.path, path);
      assert.equal(result.fileName, "evidence.zip");
      assert.equal(result.bytes, 14);
      assert.equal(result.filePassword, "sherlock-pass");
      assert.equal(await readFile(path, "utf8"), "evidence-bytes");
    },
  );
});
