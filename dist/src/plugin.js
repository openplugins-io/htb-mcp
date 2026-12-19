import { Plugin } from "@opencode/plugin";
import { fileURLToPath } from "node:url";
import { CONFIG_STORAGE_KEY, configEnvironment, mergeConfigValues, parseStoredConfig, statusFor, } from "./plugin-config.js";
import { HtbConfigRpc } from "./plugin-rpc.js";
const MCP_SERVER_NAME = "htb";
const MCP_ENTRY = fileURLToPath(new URL("./index.js", import.meta.url));
const EXTERNAL_MESSAGE = "htb is configured in opencode.json; edit it there instead.";
export default Plugin.define({
    id: "htb-mcp",
    async setup(ctx) {
        let stored = parseStoredConfig(await ctx.storage.get(CONFIG_STORAGE_KEY));
        let external = false;
        await ctx.mcp.transform((editor) => {
            if (editor.get(MCP_SERVER_NAME)) {
                external = true;
                return;
            }
            external = false;
            const environment = configEnvironment(stored);
            editor.set(MCP_SERVER_NAME, {
                type: "local",
                command: ["node", MCP_ENTRY],
                ...(environment ? { environment } : {}),
            });
        });
        await ctx.rpc.register(HtbConfigRpc, {
            status: async () => statusFor(stored, external),
            configure: async (input, context) => {
                if (external) {
                    return context.error("failed", EXTERNAL_MESSAGE, {
                        message: EXTERNAL_MESSAGE,
                    });
                }
                const values = input.values;
                const merged = mergeConfigValues(stored, values);
                if (!merged.ok) {
                    return context.error("failed", merged.message, {
                        message: merged.message,
                    });
                }
                if (statusFor(merged.config, false).missing.length > 0) {
                    const message = "Enter an HTB App Token or session cookie.";
                    return context.error("failed", message, { message });
                }
                stored = merged.config;
                if (Object.keys(stored).length === 0) {
                    await ctx.storage.remove(CONFIG_STORAGE_KEY);
                }
                else {
                    await ctx.storage.set(CONFIG_STORAGE_KEY, { ...stored });
                }
                await ctx.mcp.reload();
                return statusFor(stored, external);
            },
            clear: async () => {
                stored = {};
                await ctx.storage.remove(CONFIG_STORAGE_KEY);
                await ctx.mcp.reload();
                return statusFor(stored, external);
            },
        });
    },
});
//# sourceMappingURL=plugin.js.map