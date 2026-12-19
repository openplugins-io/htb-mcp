import { Plugin } from "@opencode/plugin";
import { fileURLToPath } from "node:url";
const MCP_SERVER_NAME = "htb";
const MCP_ENTRY = fileURLToPath(new URL("./index.js", import.meta.url));
export default Plugin.define({
    id: "htb-mcp",
    async setup(ctx) {
        await ctx.mcp.transform((editor) => {
            if (editor.get(MCP_SERVER_NAME))
                return;
            editor.set(MCP_SERVER_NAME, {
                type: "local",
                command: ["node", MCP_ENTRY],
            });
        });
    },
});
//# sourceMappingURL=plugin.js.map