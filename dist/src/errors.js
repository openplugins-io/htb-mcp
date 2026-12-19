export class HtbError extends Error {
    code;
    status;
    endpoint;
    hint;
    details;
    constructor(options) {
        super(options.message);
        this.name = "HtbError";
        this.code = options.code;
        this.status = options.status;
        this.endpoint = options.endpoint;
        this.hint = options.hint;
        this.details = options.details;
    }
    toJSON() {
        return {
            error: this.code,
            message: this.message,
            ...(this.status === undefined ? {} : { status: this.status }),
            ...(this.endpoint === undefined ? {} : { endpoint: this.endpoint }),
            ...(this.hint === undefined ? {} : { hint: this.hint }),
            ...(this.details === undefined ? {} : { details: this.details }),
        };
    }
}
export function toHtbError(error) {
    if (error instanceof HtbError) {
        return error;
    }
    if (error instanceof Error) {
        return new HtbError({
            code: "API_ERROR",
            message: error.message,
        });
    }
    return new HtbError({
        code: "API_ERROR",
        message: String(error),
    });
}
//# sourceMappingURL=errors.js.map