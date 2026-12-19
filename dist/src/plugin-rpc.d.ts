export declare const HtbConfigRpc: {
    readonly id: "htb-mcp";
    readonly methods: {
        readonly status: {
            readonly input: {
                readonly type: "object";
                readonly properties: {};
                readonly additionalProperties: false;
            };
            readonly output: {
                readonly type: "object";
                readonly properties: {
                    readonly configured: {
                        readonly type: "boolean";
                    };
                    readonly editable: {
                        readonly type: "boolean";
                    };
                    readonly saved: {
                        readonly type: "array";
                        readonly items: {
                            readonly type: "string";
                        };
                    };
                    readonly values: {
                        readonly type: "object";
                        readonly additionalProperties: {
                            readonly type: "string";
                        };
                    };
                    readonly missing: {
                        readonly type: "array";
                        readonly items: {
                            readonly type: "string";
                        };
                    };
                    readonly note: {
                        readonly type: "string";
                    };
                };
                readonly required: readonly ["configured", "editable", "saved", "values", "missing", "note"];
                readonly additionalProperties: false;
            };
            readonly errors: {
                readonly failed: {
                    readonly type: "object";
                    readonly properties: {
                        readonly message: {
                            readonly type: "string";
                        };
                    };
                    readonly required: readonly ["message"];
                    readonly additionalProperties: false;
                };
            };
        };
        readonly configure: {
            readonly input: {
                readonly type: "object";
                readonly properties: {
                    readonly values: {
                        readonly type: "object";
                        readonly additionalProperties: {
                            readonly type: "string";
                        };
                    };
                };
                readonly required: readonly ["values"];
                readonly additionalProperties: false;
            };
            readonly output: {
                readonly type: "object";
                readonly properties: {
                    readonly configured: {
                        readonly type: "boolean";
                    };
                    readonly editable: {
                        readonly type: "boolean";
                    };
                    readonly saved: {
                        readonly type: "array";
                        readonly items: {
                            readonly type: "string";
                        };
                    };
                    readonly values: {
                        readonly type: "object";
                        readonly additionalProperties: {
                            readonly type: "string";
                        };
                    };
                    readonly missing: {
                        readonly type: "array";
                        readonly items: {
                            readonly type: "string";
                        };
                    };
                    readonly note: {
                        readonly type: "string";
                    };
                };
                readonly required: readonly ["configured", "editable", "saved", "values", "missing", "note"];
                readonly additionalProperties: false;
            };
            readonly errors: {
                readonly failed: {
                    readonly type: "object";
                    readonly properties: {
                        readonly message: {
                            readonly type: "string";
                        };
                    };
                    readonly required: readonly ["message"];
                    readonly additionalProperties: false;
                };
            };
        };
        readonly clear: {
            readonly input: {
                readonly type: "object";
                readonly properties: {};
                readonly additionalProperties: false;
            };
            readonly output: {
                readonly type: "object";
                readonly properties: {
                    readonly configured: {
                        readonly type: "boolean";
                    };
                    readonly editable: {
                        readonly type: "boolean";
                    };
                    readonly saved: {
                        readonly type: "array";
                        readonly items: {
                            readonly type: "string";
                        };
                    };
                    readonly values: {
                        readonly type: "object";
                        readonly additionalProperties: {
                            readonly type: "string";
                        };
                    };
                    readonly missing: {
                        readonly type: "array";
                        readonly items: {
                            readonly type: "string";
                        };
                    };
                    readonly note: {
                        readonly type: "string";
                    };
                };
                readonly required: readonly ["configured", "editable", "saved", "values", "missing", "note"];
                readonly additionalProperties: false;
            };
            readonly errors: {
                readonly failed: {
                    readonly type: "object";
                    readonly properties: {
                        readonly message: {
                            readonly type: "string";
                        };
                    };
                    readonly required: readonly ["message"];
                    readonly additionalProperties: false;
                };
            };
        };
    };
    readonly events: {};
};
