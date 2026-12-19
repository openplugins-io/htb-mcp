import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { HtbApi } from "./api.js";
import type { AppConfig } from "./config.js";
interface ToolContext {
    api: HtbApi;
    config: AppConfig;
}
export declare function registerTools(server: McpServer, context: ToolContext): void;
export {};
