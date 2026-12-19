import { HtbError } from "./errors.js";
export class HtbApi {
    client;
    constructor(client) {
        this.client = client;
    }
    async getUser() {
        const response = await this.client.get("/user/info");
        const info = response.info ?? {};
        const team = info.team && typeof info.team === "object"
            ? info.team.name
            : undefined;
        return {
            id: numberOrNull(info.id),
            name: stringOrNull(info.name),
            email: stringOrNull(info.email),
            rankId: numberOrNull(info.rank_id),
            isVip: booleanOrNull(info.isVip),
            team: team ?? null,
            subscription: stringOrNull(info.subscriptionType ?? info.subscription_plan),
            raw: info,
        };
    }
    async getActiveMachine() {
        try {
            const response = await this.client.get("/virtual_machine/active", { version: "v5" });
            const info = response.info;
            return info ? normalizeActiveMachine(info) : null;
        }
        catch (error) {
            if (error instanceof HtbError && error.code === "NOT_FOUND") {
                const response = await this.client.get("/machine/active");
                return response.info ? normalizeActiveMachine(response.info) : null;
            }
            throw error;
        }
    }
    async listMachines(input) {
        const query = {
            page: input.page ?? 1,
            per_page: input.perPage ?? 25,
            "difficulty[]": input.difficulty,
            "os[]": input.os,
            keyword: input.keyword,
            free: input.free === undefined ? undefined : input.free ? 1 : 0,
            todo: input.todo ? 1 : undefined,
            show_completed: input.completed,
            sort_by: input.sortBy,
            sort_type: input.sortType,
        };
        const states = input.state === "all"
            ? ["active", "retired"]
            : input.state === "active"
                ? ["active"]
                : [input.state];
        query.state = states;
        const response = await this.client.get("/machines", {
            version: "v5",
            query,
        });
        const data = Array.isArray(response.data) ? response.data : [];
        return {
            machines: data
                .filter(isRecord)
                .map(normalizeMachineSummary),
            meta: response.meta ?? {},
        };
    }
    async searchMachines(keyword) {
        const { machines } = await this.listMachines({
            state: "all",
            keyword,
            perPage: 100,
        });
        return machines;
    }
    async resolveMachine(target) {
        if (typeof target === "number" || /^\d+$/.test(target)) {
            return this.resolveMachineById(Number(target));
        }
        const matches = await this.searchMachines(target);
        const exact = matches.find((machine) => machine.name.toLowerCase() === target.trim().toLowerCase());
        if (exact) {
            return { id: exact.id, name: exact.name, raw: exact.raw };
        }
        const partial = matches.filter((machine) => machine.name.toLowerCase().includes(target.trim().toLowerCase()));
        if (partial.length === 1 && partial[0]) {
            return { id: partial[0].id, name: partial[0].name, raw: partial[0].raw };
        }
        try {
            const profile = await this.getMachineProfile(target);
            return { id: profile.id, name: profile.name, raw: profile.raw };
        }
        catch {
            // Fall through to the helpful error below.
        }
        throw new HtbError({
            code: "NOT_FOUND",
            message: `No machine named "${target}" was found.`,
            hint: partial.length > 1
                ? `Did you mean: ${partial
                    .slice(0, 5)
                    .map((machine) => machine.name)
                    .join(", ")}?`
                : "Use htb_list_machines to search the catalogue.",
        });
    }
    async resolveMachineById(id) {
        try {
            const profile = await this.getMachineProfile(String(id));
            return { id: profile.id, name: profile.name, raw: profile.raw };
        }
        catch (error) {
            if (!(error instanceof HtbError) || error.code !== "NOT_FOUND") {
                throw error;
            }
            return { id, name: `machine-${id}` };
        }
    }
    async getMachineProfile(target) {
        const response = await this.client.get(`/machine/profile/${encodeURIComponent(target)}`);
        const info = response.info;
        if (!info) {
            throw new HtbError({
                code: "NOT_FOUND",
                message: `Machine "${target}" was not found.`,
            });
        }
        const playInfo = isRecord(info.playInfo) ? info.playInfo : null;
        const maker = isRecord(info.maker) ? stringOrNull(info.maker.name) : null;
        return {
            ...normalizeMachineSummary(info),
            description: stringOrNull(info.synopsis),
            maker,
            userOwns: numberOrNull(info.user_owns_count),
            rootOwns: numberOrNull(info.root_owns_count),
            playInfo,
        };
    }
    async spawnMachine(machineId) {
        return this.client.post("/vm/spawn", {
            body: { machine_id: machineId },
        });
    }
    async terminateMachine(machineId) {
        return this.client.post("/vm/terminate", {
            body: { machine_id: machineId ?? null },
        });
    }
    async resetMachine(machineId) {
        return this.client.post("/vm/reset", {
            body: { machine_id: machineId },
        });
    }
    async extendMachine(machineId) {
        return this.client.post("/vm/extend", {
            body: { machine_id: machineId },
        });
    }
    async waitForNoActiveMachine(timeoutMs, intervalMs = 2_000) {
        const deadline = Date.now() + timeoutMs;
        do {
            const active = await this.getActiveMachine();
            if (!active) {
                return true;
            }
            if (Date.now() >= deadline) {
                return false;
            }
            await sleep(intervalMs);
        } while (Date.now() < deadline);
        return false;
    }
    async waitForActiveMachine(machineId, timeoutMs, intervalMs = 3_000) {
        const deadline = Date.now() + timeoutMs;
        let latest = null;
        do {
            latest = await this.getActiveMachine();
            if (latest &&
                latest.id === machineId &&
                latest.ip &&
                !latest.isSpawning) {
                return latest;
            }
            if (Date.now() >= deadline) {
                break;
            }
            await sleep(intervalMs);
        } while (Date.now() < deadline);
        return latest?.id === machineId ? latest : null;
    }
    async getConnections() {
        const response = await this.client.get("/connections", {
            version: "v5",
        });
        return Array.isArray(response.data)
            ? response.data.filter(isRecord).map(normalizeVpnConnection)
            : [];
    }
    async getVpnServers(product) {
        const warnings = [];
        const [connectionsResult, serversResult] = await Promise.allSettled([
            this.getConnections(),
            this.client.get("/connections/servers", {
                query: { product },
            }),
        ]);
        const connections = connectionsResult.status === "fulfilled" ? connectionsResult.value : [];
        if (connectionsResult.status === "rejected") {
            warnings.push(`Could not load current assignments: ${errorText(connectionsResult.reason)}`);
        }
        const assignedConnection = connections.find((connection) => connection.type === product && connection.assignedServer);
        let assigned = assignedConnection?.assignedServer ?? null;
        let servers = [];
        if (serversResult.status === "fulfilled") {
            const data = serversResult.value.data ?? {};
            const flattened = [];
            flattenServers(data, flattened);
            const seen = new Set();
            servers = flattened
                .map(normalizeVpnServer)
                .filter((server) => {
                if (seen.has(server.id)) {
                    return false;
                }
                seen.add(server.id);
                return true;
            });
            if (!assigned) {
                const rawAssigned = isRecord(data.assigned) ? data.assigned : null;
                if (rawAssigned) {
                    assigned = normalizeVpnServer(rawAssigned);
                }
            }
        }
        else {
            warnings.push(`Could not load VPN server options: ${errorText(serversResult.reason)}`);
            if (connections.length > 0) {
                servers = connections
                    .map((connection) => connection.assignedServer)
                    .filter((server) => server !== null);
            }
        }
        const assignedId = assigned?.id;
        for (const server of servers) {
            server.assigned = server.id === assignedId;
        }
        if (assigned && !servers.some((server) => server.id === assigned.id)) {
            assigned.assigned = true;
            servers.unshift(assigned);
        }
        return { servers, assigned, connections, warnings };
    }
    async switchVpnServer(serverId) {
        return this.client.post(`/connections/servers/switch/${serverId}`);
    }
    async getVpnConfig(serverId, product = "labs", protocol = "udp") {
        const endpoint = protocol === "udp"
            ? `/access/ovpnfile/${serverId}/0`
            : `/access/ovpnfile/${serverId}/0/1`;
        const content = await this.client.get(endpoint, {
            responseType: "text",
        });
        if (!isOpenVpnProfile(content)) {
            throw new HtbError({
                code: "INVALID_RESPONSE",
                message: "HTB returned a response that does not look like an OpenVPN profile.",
                endpoint,
                hint: "Call htb_vpn_servers to verify the assigned server, then retry.",
            });
        }
        return { serverId, product, protocol, endpoint, content };
    }
    async getConnectionStatus() {
        const response = await this.client.get("/connection/status");
        return Array.isArray(response) ? response.filter(isRecord) : [];
    }
    async submitMachineFlag(machineId, flag) {
        try {
            return await this.client.post("/machine/own", {
                version: "v5",
                body: { id: machineId, flag },
            });
        }
        catch (error) {
            if (!(error instanceof HtbError) || error.code !== "NOT_FOUND") {
                throw error;
            }
            return this.client.post("/machine/own", {
                body: { id: machineId, flag },
            });
        }
    }
    async listChallenges(input) {
        const states = input.state === "all"
            ? ["active", "retired"]
            : [input.state];
        const response = await this.client.get("/challenges", {
            query: {
                page: input.page ?? 1,
                per_page: input.perPage ?? 25,
                status: input.completed,
                state: states,
                "difficulty[]": input.difficulty,
                "category[]": input.category,
                keyword: input.keyword,
                todo: input.todo ? 1 : undefined,
                sort_by: input.sortBy,
                sort_type: input.sortType,
            },
        });
        const data = Array.isArray(response.data) ? response.data : [];
        return {
            challenges: data
                .filter(isRecord)
                .map(normalizeChallengeSummary),
            meta: response.meta ?? {},
        };
    }
    async listChallengeCategories() {
        const response = await this.client.get("/challenge/categories/list");
        return normalizeCategories(response);
    }
    async getChallenge(target) {
        const response = await this.client.get(`/challenge/info/${encodeURIComponent(target)}`);
        if (!response.challenge) {
            throw new HtbError({
                code: "NOT_FOUND",
                message: `Challenge "${target}" was not found.`,
            });
        }
        return normalizeChallengeDetails(response.challenge);
    }
    async resolveChallenge(target) {
        const text = String(target).trim();
        if (/^\d+$/.test(text)) {
            const challenge = await this.getChallenge(text);
            return { id: challenge.id, name: challenge.name, raw: challenge.raw };
        }
        const variants = uniqueStrings([text, slugify(text)]);
        for (const variant of variants) {
            try {
                const challenge = await this.getChallenge(variant);
                return { id: challenge.id, name: challenge.name, raw: challenge.raw };
            }
            catch (error) {
                if (!(error instanceof HtbError) || error.code !== "NOT_FOUND") {
                    throw error;
                }
            }
        }
        const matches = await this.listChallenges({
            state: "all",
            keyword: text,
            perPage: 100,
        });
        const exact = matches.challenges.find((challenge) => challenge.name.toLowerCase() === text.toLowerCase());
        if (exact) {
            return { id: exact.id, name: exact.name, raw: exact.raw };
        }
        const partial = matches.challenges.filter((challenge) => challenge.name.toLowerCase().includes(text.toLowerCase()));
        if (partial.length === 1 && partial[0]) {
            return { id: partial[0].id, name: partial[0].name, raw: partial[0].raw };
        }
        throw new HtbError({
            code: "NOT_FOUND",
            message: `No challenge named "${text}" was found.`,
            hint: partial.length > 1
                ? `Did you mean: ${partial
                    .slice(0, 5)
                    .map((challenge) => challenge.name)
                    .join(", ")}?`
                : "Use htb_list_challenges to search the catalogue.",
        });
    }
    async startChallengeContainer(challengeId) {
        return this.client.post("/container/start", {
            body: { containerable_id: challengeId },
        });
    }
    async stopChallengeContainer(challengeId) {
        return this.client.post("/container/stop", {
            body: { containerable_id: challengeId },
        });
    }
    async waitForChallengeContainer(challengeId, timeoutMs, intervalMs = 3_000) {
        const deadline = Date.now() + timeoutMs;
        let latest = await this.getChallenge(String(challengeId));
        do {
            if (challengeContainerReady(latest)) {
                return latest;
            }
            if (Date.now() >= deadline) {
                break;
            }
            await sleep(intervalMs);
            latest = await this.getChallenge(String(challengeId));
        } while (Date.now() < deadline);
        return latest;
    }
    async getChallengeDownloadLink(challengeId) {
        const endpoint = `/challenges/${challengeId}/download_link`;
        const response = await this.client.get(endpoint);
        return normalizeDownloadLink(response, endpoint);
    }
    async submitChallengeFlag(challengeId, flag) {
        return this.client.post("/challenge/own", {
            body: { challenge_id: challengeId, flag },
        });
    }
    async listSherlocks(input) {
        const states = input.state === "all"
            ? ["active", "retired"]
            : [input.state];
        const response = await this.client.get("/sherlocks", {
            query: {
                page: input.page ?? 1,
                per_page: input.perPage ?? 25,
                status: input.completed,
                state: states,
                "difficulty[]": input.difficulty,
                "category[]": input.category,
                keyword: input.keyword,
                sort_by: input.sortBy,
                sort_type: input.sortType,
            },
        });
        const data = Array.isArray(response.data) ? response.data : [];
        return {
            sherlocks: data.filter(isRecord).map(normalizeSherlockSummary),
            meta: response.meta ?? {},
        };
    }
    async listSherlockCategories() {
        const response = await this.client.get("/sherlocks/categories/list");
        return normalizeCategories(response);
    }
    async resolveSherlock(target) {
        const text = String(target).trim();
        if (/^\d+$/.test(text)) {
            const named = await this.getSherlockNamed(text);
            return {
                id: numberOrNull(named.id) ?? Number(text),
                name: stringOrNull(named.name) ?? `sherlock-${text}`,
                raw: named,
            };
        }
        const variants = uniqueStrings([text, slugify(text)]);
        for (const variant of variants) {
            try {
                const named = await this.getSherlockNamed(variant);
                const id = numberOrNull(named.id);
                if (id === null) {
                    continue;
                }
                return {
                    id,
                    name: stringOrNull(named.name) ?? variant,
                    raw: named,
                };
            }
            catch (error) {
                if (!(error instanceof HtbError) || error.code !== "NOT_FOUND") {
                    throw error;
                }
            }
        }
        const matches = await this.listSherlocks({
            state: "all",
            keyword: text,
            perPage: 100,
        });
        const exact = matches.sherlocks.find((sherlock) => sherlock.name.toLowerCase() === text.toLowerCase());
        if (exact) {
            return { id: exact.id, name: exact.name, raw: exact.raw };
        }
        const partial = matches.sherlocks.filter((sherlock) => sherlock.name.toLowerCase().includes(text.toLowerCase()));
        if (partial.length === 1 && partial[0]) {
            return { id: partial[0].id, name: partial[0].name, raw: partial[0].raw };
        }
        throw new HtbError({
            code: "NOT_FOUND",
            message: `No Sherlock named "${text}" was found.`,
            hint: partial.length > 1
                ? `Did you mean: ${partial
                    .slice(0, 5)
                    .map((sherlock) => sherlock.name)
                    .join(", ")}?`
                : "Use htb_list_sherlocks to search the catalogue.",
        });
    }
    async getSherlockNamed(target) {
        const response = await this.client.get(`/sherlocks/${encodeURIComponent(target)}`);
        if (!response.data) {
            throw new HtbError({
                code: "NOT_FOUND",
                message: `Sherlock "${target}" was not found.`,
            });
        }
        return response.data;
    }
    async getSherlockInfo(sherlockId) {
        const response = await this.client.get(`/sherlocks/${sherlockId}/info`);
        return response.data ?? {};
    }
    async getSherlockPlay(sherlockId) {
        const response = await this.client.get(`/sherlocks/${sherlockId}/play`);
        return response.data ?? {};
    }
    async getSherlockProgress(sherlockId) {
        const response = await this.client.get(`/sherlocks/${sherlockId}/progress`);
        return normalizeSherlockProgress(response.data ?? {});
    }
    async getSherlockTasks(sherlockId) {
        const response = await this.client.get(`/sherlocks/${sherlockId}/tasks`);
        return Array.isArray(response.data)
            ? response.data.filter(isRecord).map(normalizeSherlockTask)
            : [];
    }
    async getSherlock(target) {
        const resolved = await this.resolveSherlock(target);
        const [info, play, progress] = await Promise.allSettled([
            this.getSherlockInfo(resolved.id),
            this.getSherlockPlay(resolved.id),
            this.getSherlockProgress(resolved.id),
        ]);
        const results = [info, play, progress];
        if (results.every((result) => result.status === "rejected")) {
            throw results[0]?.status === "rejected"
                ? results[0].reason
                : new HtbError({
                    code: "API_ERROR",
                    message: `Could not load Sherlock "${resolved.name}".`,
                });
        }
        const summary = normalizeSherlockSummary(resolved.raw);
        const infoData = info.status === "fulfilled" ? info.value : {};
        const playData = play.status === "fulfilled" ? play.value : {};
        const progressData = progress.status === "fulfilled" ? progress.value : null;
        return {
            ...summary,
            description: stringOrNull(infoData.description),
            scenario: stringOrNull(playData.scenario),
            creators: normalizeCreators(playData.creators),
            fileName: stringOrNull(playData.file_name),
            fileSize: stringOrNull(playData.file_size),
            filePassword: stringOrNull(resolved.raw.file_password ?? playData.file_password),
            academyModules: Array.isArray(infoData.academyModules)
                ? infoData.academyModules.filter(isRecord)
                : [],
            playInfo: normalizePlayInfo(playData.play_info),
            blood: isRecord(playData.blood) ? playData.blood : null,
            userOwnsCount: numberOrNull(infoData.user_owns_count),
            isOwned: progressData?.isOwned ?? summary.owned,
            ownRank: progressData?.ownRank ?? null,
            tasksAnswered: progressData?.tasksAnswered ?? null,
            totalTasks: progressData?.totalTasks ?? null,
        };
    }
    async getSherlockDownloadLink(sherlockId) {
        const endpoint = `/sherlocks/${sherlockId}/download_link`;
        const response = await this.client.get(endpoint);
        return normalizeDownloadLink(response, endpoint);
    }
    async submitSherlockTask(sherlockId, taskId, flag) {
        return this.client.post(`/sherlocks/${sherlockId}/tasks/${taskId}/flag`, { body: { flag } });
    }
    async getStatus() {
        const [user, activeMachine, connections] = await Promise.allSettled([
            this.getUser(),
            this.getActiveMachine(),
            this.getConnections(),
        ]);
        const errors = [];
        if (user.status === "rejected") {
            errors.push(`user: ${errorText(user.reason)}`);
        }
        if (activeMachine.status === "rejected") {
            errors.push(`active machine: ${errorText(activeMachine.reason)}`);
        }
        if (connections.status === "rejected") {
            errors.push(`VPN connections: ${errorText(connections.reason)}`);
        }
        return {
            user: user.status === "fulfilled" ? user.value : null,
            activeMachine: activeMachine.status === "fulfilled" ? activeMachine.value : null,
            connections: connections.status === "fulfilled" ? connections.value : [],
            errors,
        };
    }
}
function normalizeActiveMachine(info) {
    return {
        id: numberOrNull(info.id) ?? 0,
        name: stringOrNull(info.name) ?? "unknown",
        ip: stringOrNull(info.ip),
        isSpawning: Boolean(info.isSpawning),
        expiresAt: stringOrNull(info.expires_at),
        type: stringOrNull(info.type),
        labServer: stringOrNull(info.lab_server),
        vpnServerId: numberOrNull(info.vpn_server_id),
        vpnServerType: stringOrNull(info.vpn_server_type),
        raw: info,
    };
}
function normalizeMachineSummary(raw) {
    const playInfo = isRecord(raw.playInfo) ? raw.playInfo : {};
    return {
        id: numberOrNull(raw.id) ?? 0,
        name: stringOrNull(raw.name) ?? "unknown",
        os: stringOrNull(raw.os),
        difficulty: stringOrNull(raw.difficultyText ?? raw.difficulty),
        points: numberOrNull(raw.points ?? raw.static_points),
        state: stringOrNull(raw.state) ??
            (raw.retired === true ? "retired" : raw.active === true ? "active" : null),
        free: booleanOrNull(raw.free),
        active: booleanOrNull(raw.active ?? playInfo.isActive),
        retired: booleanOrNull(raw.retired),
        ip: stringOrNull(raw.ip),
        userOwned: Boolean(raw.authUserInUserOwns),
        rootOwned: Boolean(raw.authUserInRootOwns),
        todo: Boolean(raw.todo ?? raw.isTodo),
        rating: numberOrNull(raw.rating ?? raw.stars),
        releaseDate: stringOrNull(raw.releaseDate ?? raw.release),
        raw,
    };
}
function normalizeVpnConnection(raw) {
    const assigned = isRecord(raw.assigned_server)
        ? normalizeVpnServer(raw.assigned_server)
        : null;
    if (assigned) {
        assigned.assigned = true;
    }
    return {
        type: stringOrNull(raw.type) ?? "unknown",
        locationTypeFriendly: stringOrNull(raw.location_type_friendly),
        assignedServer: assigned,
        machine: isRecord(raw.machine)
            ? {
                id: numberOrNull(raw.machine.id),
                name: stringOrNull(raw.machine.name),
            }
            : null,
        proLab: isRecord(raw.pro_lab)
            ? {
                id: numberOrNull(raw.pro_lab.id),
                name: stringOrNull(raw.pro_lab.name),
            }
            : null,
        available: booleanOrNull(raw.available),
        raw,
    };
}
function normalizeVpnServer(raw) {
    return {
        id: numberOrNull(raw.id) ?? 0,
        name: stringOrNull(raw.friendly_name ?? raw.name) ??
            `server-${numberOrNull(raw.id) ?? "unknown"}`,
        location: stringOrNull(raw.location),
        tier: stringOrNull(raw.location_type_friendly ?? raw.tier),
        currentClients: numberOrNull(raw.current_clients),
        full: Boolean(raw.full),
        product: stringOrNull(raw.product),
        assigned: Boolean(raw.is_assigned),
        raw,
    };
}
function normalizeChallengeSummary(raw) {
    return {
        id: numberOrNull(raw.id) ?? 0,
        name: stringOrNull(raw.name) ?? "unknown",
        category: stringOrNull(raw.category_name),
        categoryId: numberOrNull(raw.category_id),
        difficulty: stringOrNull(raw.difficulty),
        points: numberOrNull(raw.points),
        state: stringOrNull(raw.state),
        retired: booleanOrNull(raw.retired),
        solves: numberOrNull(raw.solves),
        rating: numberOrNull(raw.rating ?? raw.stars),
        owned: Boolean(raw.is_owned || raw.authUserSolve),
        todo: Boolean(raw.isTodo ?? raw.todo),
        hasDownload: booleanOrNull(raw.download),
        hasDocker: booleanOrNull(raw.docker),
        releaseDate: stringOrNull(raw.release_date ?? raw.release_at),
        raw,
    };
}
function normalizeChallengeDetails(raw) {
    return {
        ...normalizeChallengeSummary(raw),
        description: stringOrNull(raw.description),
        creator: stringOrNull(raw.creator_name),
        filePassword: stringOrNull(raw.file_password),
        fileName: stringOrNull(raw.file_name),
        fileSize: stringOrNull(raw.file_size),
        sha256: stringOrNull(raw.sha256),
        dockerStatus: stringOrNull(raw.docker_status),
        dockerIp: stringOrNull(raw.docker_ip),
        dockerPorts: numberArray(raw.docker_ports),
        playInfo: normalizePlayInfo(raw.play_info),
    };
}
function normalizeSherlockSummary(raw) {
    return {
        id: numberOrNull(raw.id) ?? 0,
        name: stringOrNull(raw.name) ?? "unknown",
        category: stringOrNull(raw.category_name),
        categoryId: numberOrNull(raw.category_id),
        difficulty: stringOrNull(raw.difficulty),
        state: stringOrNull(raw.state),
        solves: numberOrNull(raw.solves),
        rating: numberOrNull(raw.rating),
        owned: Boolean(raw.is_owned),
        progress: numberOrNull(raw.progress),
        releaseDate: stringOrNull(raw.release_date ?? raw.release_at),
        raw,
    };
}
function normalizeSherlockTask(raw) {
    const taskType = isRecord(raw.task_type ?? raw.type)
        ? (raw.task_type ?? raw.type)
        : null;
    return {
        id: numberOrNull(raw.id) ?? 0,
        title: stringOrNull(raw.title),
        description: stringOrNull(raw.description),
        hint: stringOrNull(raw.hint),
        completed: Boolean(raw.completed),
        maskedFlag: stringOrNull(raw.masked_flag),
        taskType: stringOrNull(taskType?.text),
        taskTypeId: numberOrNull(taskType?.id),
        options: Array.isArray(raw.options) ? raw.options : [],
        prerequisiteId: numberOrNull(raw.prerequisite_id),
        raw,
    };
}
function normalizeSherlockProgress(raw) {
    return {
        isOwned: Boolean(raw.is_owned),
        ownRank: numberOrNull(raw.own_rank),
        progress: numberOrNull(raw.progress),
        tasksAnswered: numberOrNull(raw.tasks_answered),
        totalTasks: numberOrNull(raw.total_tasks),
        raw,
    };
}
function normalizeCategories(value) {
    const info = isRecord(value) && Array.isArray(value.info)
        ? value.info
        : Array.isArray(value)
            ? value
            : [];
    return info
        .filter(isRecord)
        .map((raw) => ({
        id: numberOrNull(raw.id) ?? 0,
        name: stringOrNull(raw.name) ?? "unknown",
        icon: stringOrNull(raw.icon),
        raw,
    }))
        .filter((category) => category.id > 0);
}
function normalizeDownloadLink(value, endpoint) {
    const record = isRecord(value) ? value : {};
    const data = isRecord(record.data) ? record.data : record;
    const url = stringOrNull(data.url ?? data.download_url);
    if (!url) {
        throw new HtbError({
            code: "INVALID_RESPONSE",
            message: "HTB did not return a download URL.",
            endpoint,
            hint: "The resource may have no downloadable files, or the link endpoint changed.",
        });
    }
    return {
        url,
        expiresIn: numberOrNull(data.expires_in ?? data.expiresIn),
        raw: record,
    };
}
function normalizePlayInfo(value) {
    if (!isRecord(value)) {
        return null;
    }
    return {
        status: stringOrNull(value.status),
        ip: stringOrNull(value.ip),
        ports: numberArray(value.ports),
        expiresAt: stringOrNull(value.expires_at),
        raw: value,
    };
}
function normalizeCreators(value) {
    if (!Array.isArray(value)) {
        return [];
    }
    return value
        .map((creator) => isRecord(creator)
        ? stringOrNull(creator.name ?? creator.username)
        : stringOrNull(creator))
        .filter((creator) => creator !== null);
}
function numberArray(value) {
    if (!Array.isArray(value)) {
        return [];
    }
    return value
        .map((item) => numberOrNull(item))
        .filter((item) => item !== null);
}
function challengeContainerReady(challenge) {
    const ip = challenge.playInfo?.ip ?? challenge.dockerIp;
    const ports = challenge.playInfo?.ports.length
        ? challenge.playInfo.ports
        : challenge.dockerPorts;
    const status = (challenge.playInfo?.status ??
        challenge.dockerStatus ??
        "").toLowerCase();
    const inactive = /expired|stopped|terminated|failed|error/.test(status);
    return Boolean(ip) && ports.length > 0 && !inactive;
}
function slugify(value) {
    return value
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}
function uniqueStrings(values) {
    return [...new Set(values.filter((value) => value !== ""))];
}
function flattenServers(value, output) {
    if (Array.isArray(value)) {
        for (const item of value) {
            flattenServers(item, output);
        }
        return;
    }
    if (!isRecord(value)) {
        return;
    }
    if (numberOrNull(value.id) !== null && stringOrNull(value.friendly_name ?? value.name)) {
        output.push(value);
    }
    for (const child of Object.values(value)) {
        if (child !== value) {
            flattenServers(child, output);
        }
    }
}
function isOpenVpnProfile(content) {
    return (/^\s*client\b/m.test(content) &&
        /^\s*remote\s+\S+/m.test(content) &&
        !/^\s*\{/.test(content));
}
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function stringOrNull(value) {
    return typeof value === "string" ? value : null;
}
function numberOrNull(value) {
    if (typeof value === "number" && Number.isFinite(value)) {
        return value;
    }
    if (typeof value === "string" && value.trim() !== "") {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
}
function booleanOrNull(value) {
    return typeof value === "boolean" ? value : null;
}
function errorText(error) {
    return error instanceof Error ? error.message : String(error);
}
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
//# sourceMappingURL=api.js.map