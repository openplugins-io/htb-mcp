import type { HtbClient } from "./client.js";
export interface ActiveMachine {
    id: number;
    name: string;
    ip: string | null;
    isSpawning: boolean;
    expiresAt: string | null;
    type: string | null;
    labServer: string | null;
    vpnServerId: number | null;
    vpnServerType: string | null;
    raw: Record<string, unknown>;
}
export interface MachineSummary {
    id: number;
    name: string;
    os: string | null;
    difficulty: string | null;
    points: number | null;
    state: string | null;
    free: boolean | null;
    active: boolean | null;
    retired: boolean | null;
    ip: string | null;
    userOwned: boolean;
    rootOwned: boolean;
    todo: boolean;
    rating: number | null;
    releaseDate: string | null;
    raw: Record<string, unknown>;
}
export interface MachineDetails extends MachineSummary {
    description: string | null;
    maker: string | null;
    userOwns: number | null;
    rootOwns: number | null;
    playInfo: Record<string, unknown> | null;
}
export interface VpnServer {
    id: number;
    name: string;
    location: string | null;
    tier: string | null;
    currentClients: number | null;
    full: boolean;
    product: string | null;
    assigned: boolean;
    raw: Record<string, unknown>;
}
export interface VpnConnection {
    type: string;
    locationTypeFriendly: string | null;
    assignedServer: VpnServer | null;
    machine: {
        id: number | null;
        name: string | null;
    } | null;
    proLab: {
        id: number | null;
        name: string | null;
    } | null;
    available: boolean | null;
    raw: Record<string, unknown>;
}
export interface UserSummary {
    id: number | null;
    name: string | null;
    email: string | null;
    rankId: number | null;
    isVip: boolean | null;
    team: string | null;
    subscription: string | null;
    raw: Record<string, unknown>;
}
export interface VpnConfigResult {
    serverId: number;
    product: string;
    protocol: "udp" | "tcp";
    endpoint: string;
    content: string;
}
export interface MachineResolution {
    id: number;
    name: string;
    raw?: Record<string, unknown>;
}
export interface PlayInfo {
    status: string | null;
    ip: string | null;
    ports: number[];
    expiresAt: string | null;
    raw: Record<string, unknown>;
}
export interface ChallengeCategory {
    id: number;
    name: string;
    icon: string | null;
    raw: Record<string, unknown>;
}
export interface ChallengeSummary {
    id: number;
    name: string;
    category: string | null;
    categoryId: number | null;
    difficulty: string | null;
    points: number | null;
    state: string | null;
    retired: boolean | null;
    solves: number | null;
    rating: number | null;
    owned: boolean;
    todo: boolean;
    hasDownload: boolean | null;
    hasDocker: boolean | null;
    releaseDate: string | null;
    raw: Record<string, unknown>;
}
export interface ChallengeDetails extends ChallengeSummary {
    description: string | null;
    creator: string | null;
    filePassword: string | null;
    fileName: string | null;
    fileSize: string | null;
    sha256: string | null;
    dockerStatus: string | null;
    dockerIp: string | null;
    dockerPorts: number[];
    playInfo: PlayInfo | null;
}
export interface DownloadLink {
    url: string;
    expiresIn: number | null;
    raw: Record<string, unknown>;
}
export interface SherlockSummary {
    id: number;
    name: string;
    category: string | null;
    categoryId: number | null;
    difficulty: string | null;
    state: string | null;
    solves: number | null;
    rating: number | null;
    owned: boolean;
    progress: number | null;
    releaseDate: string | null;
    raw: Record<string, unknown>;
}
export interface SherlockDetails extends SherlockSummary {
    description: string | null;
    scenario: string | null;
    creators: string[];
    fileName: string | null;
    fileSize: string | null;
    filePassword: string | null;
    academyModules: Record<string, unknown>[];
    playInfo: PlayInfo | null;
    blood: Record<string, unknown> | null;
    userOwnsCount: number | null;
    isOwned: boolean;
    ownRank: number | null;
    tasksAnswered: number | null;
    totalTasks: number | null;
}
export interface SherlockTask {
    id: number;
    title: string | null;
    description: string | null;
    hint: string | null;
    completed: boolean;
    maskedFlag: string | null;
    taskType: string | null;
    taskTypeId: number | null;
    options: unknown[];
    prerequisiteId: number | null;
    raw: Record<string, unknown>;
}
export interface SherlockProgress {
    isOwned: boolean;
    ownRank: number | null;
    progress: number | null;
    tasksAnswered: number | null;
    totalTasks: number | null;
    raw: Record<string, unknown>;
}
export interface ChallengeListResult {
    challenges: ChallengeSummary[];
    meta: Record<string, unknown>;
}
export interface SherlockListResult {
    sherlocks: SherlockSummary[];
    meta: Record<string, unknown>;
}
export declare class HtbApi {
    readonly client: HtbClient;
    constructor(client: HtbClient);
    getUser(): Promise<UserSummary>;
    getActiveMachine(): Promise<ActiveMachine | null>;
    listMachines(input: {
        state: "active" | "retired" | "unreleased" | "all";
        difficulty?: string | undefined;
        os?: string | undefined;
        keyword?: string | undefined;
        page?: number | undefined;
        perPage?: number | undefined;
        free?: boolean | undefined;
        todo?: boolean | undefined;
        completed?: "complete" | "incomplete" | undefined;
        sortBy?: string | undefined;
        sortType?: "asc" | "desc" | undefined;
    }): Promise<{
        machines: MachineSummary[];
        meta: Record<string, unknown>;
    }>;
    searchMachines(keyword: string): Promise<MachineSummary[]>;
    resolveMachine(target: string | number): Promise<MachineResolution>;
    private resolveMachineById;
    getMachineProfile(target: string): Promise<MachineDetails>;
    spawnMachine(machineId: number): Promise<Record<string, unknown>>;
    terminateMachine(machineId?: number): Promise<Record<string, unknown>>;
    resetMachine(machineId: number): Promise<Record<string, unknown>>;
    extendMachine(machineId: number): Promise<Record<string, unknown>>;
    waitForNoActiveMachine(timeoutMs: number, intervalMs?: number): Promise<boolean>;
    waitForActiveMachine(machineId: number, timeoutMs: number, intervalMs?: number): Promise<ActiveMachine | null>;
    getConnections(): Promise<VpnConnection[]>;
    getVpnServers(product: string): Promise<{
        servers: VpnServer[];
        assigned: VpnServer | null;
        connections: VpnConnection[];
        warnings: string[];
    }>;
    switchVpnServer(serverId: number): Promise<Record<string, unknown>>;
    getVpnConfig(serverId: number, product?: string, protocol?: "udp" | "tcp"): Promise<VpnConfigResult>;
    getConnectionStatus(): Promise<Record<string, unknown>[]>;
    submitMachineFlag(machineId: number, flag: string): Promise<Record<string, unknown>>;
    listChallenges(input: {
        state: "active" | "retired" | "unreleased" | "all";
        difficulty?: string | undefined;
        category?: number | undefined;
        keyword?: string | undefined;
        completed?: "complete" | "incompleted" | undefined;
        todo?: boolean | undefined;
        sortBy?: string | undefined;
        sortType?: "asc" | "desc" | undefined;
        page?: number | undefined;
        perPage?: number | undefined;
    }): Promise<ChallengeListResult>;
    listChallengeCategories(): Promise<ChallengeCategory[]>;
    getChallenge(target: string): Promise<ChallengeDetails>;
    resolveChallenge(target: string | number): Promise<{
        id: number;
        name: string;
        raw: Record<string, unknown>;
    }>;
    startChallengeContainer(challengeId: number): Promise<Record<string, unknown>>;
    stopChallengeContainer(challengeId: number): Promise<Record<string, unknown>>;
    waitForChallengeContainer(challengeId: number, timeoutMs: number, intervalMs?: number): Promise<ChallengeDetails>;
    getChallengeDownloadLink(challengeId: number): Promise<DownloadLink>;
    submitChallengeFlag(challengeId: number, flag: string): Promise<Record<string, unknown>>;
    listSherlocks(input: {
        state: "active" | "retired" | "unreleased" | "all";
        difficulty?: string | undefined;
        category?: number | undefined;
        keyword?: string | undefined;
        completed?: "complete" | "incompleted" | undefined;
        sortBy?: string | undefined;
        sortType?: "asc" | "desc" | undefined;
        page?: number | undefined;
        perPage?: number | undefined;
    }): Promise<SherlockListResult>;
    listSherlockCategories(): Promise<ChallengeCategory[]>;
    resolveSherlock(target: string | number): Promise<{
        id: number;
        name: string;
        raw: Record<string, unknown>;
    }>;
    getSherlockNamed(target: string): Promise<Record<string, unknown>>;
    getSherlockInfo(sherlockId: number): Promise<Record<string, unknown>>;
    getSherlockPlay(sherlockId: number): Promise<Record<string, unknown>>;
    getSherlockProgress(sherlockId: number): Promise<SherlockProgress>;
    getSherlockTasks(sherlockId: number): Promise<SherlockTask[]>;
    getSherlock(target: string | number): Promise<SherlockDetails>;
    getSherlockDownloadLink(sherlockId: number): Promise<DownloadLink>;
    submitSherlockTask(sherlockId: number, taskId: number, flag: string): Promise<Record<string, unknown>>;
    getStatus(): Promise<{
        user: UserSummary | null;
        activeMachine: ActiveMachine | null;
        connections: VpnConnection[];
        errors: string[];
    }>;
}
