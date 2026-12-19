import { Rpc } from "@opencode/plugin/rpc";
const statusSchema = {
    type: "object",
    properties: {
        configured: { type: "boolean" },
        editable: { type: "boolean" },
        saved: { type: "array", items: { type: "string" } },
        values: { type: "object", additionalProperties: { type: "string" } },
        missing: { type: "array", items: { type: "string" } },
        note: { type: "string" },
    },
    required: ["configured", "editable", "saved", "values", "missing", "note"],
    additionalProperties: false,
};
const failed = {
    type: "object",
    properties: { message: { type: "string" } },
    required: ["message"],
    additionalProperties: false,
};
const emptyInput = {
    type: "object",
    properties: {},
    additionalProperties: false,
};
export const HtbConfigRpc = Rpc.define({
    id: "htb-mcp",
    methods: {
        status: {
            input: emptyInput,
            output: statusSchema,
            errors: { failed },
        },
        configure: {
            input: {
                type: "object",
                properties: {
                    values: {
                        type: "object",
                        additionalProperties: { type: "string" },
                    },
                },
                required: ["values"],
                additionalProperties: false,
            },
            output: statusSchema,
            errors: { failed },
        },
        clear: {
            input: emptyInput,
            output: statusSchema,
            errors: { failed },
        },
    },
    events: {},
});
//# sourceMappingURL=plugin-rpc.js.map