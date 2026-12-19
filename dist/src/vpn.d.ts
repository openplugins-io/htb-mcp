import type { AppConfig } from "./config.js";
import type { HtbApi, VpnConfigResult, VpnServer } from "./api.js";
export interface VpnRemote {
    host: string;
    port: number;
    protocol: "udp" | "tcp" | null;
}
export interface VpnProfile {
    remotes: VpnRemote[];
    device: string | null;
    proto: "udp" | "tcp" | null;
}
export interface ResolvedVpnEndpoint {
    host: string;
    port: number;
    protocol: "udp" | "tcp" | null;
    addresses: string[];
    dnsMs: number;
    icmpMs: number | null;
}
export interface SavedVpnConfig extends VpnConfigResult {
    path: string;
    profile: VpnProfile;
    resolved: ResolvedVpnEndpoint[];
}
export interface ResolveVpnOptions {
    serverId: number | undefined;
    product: string;
    protocol: "udp" | "tcp";
    force: boolean;
    probe: boolean;
    selectBest: boolean;
}
export interface LocalVpnProcess {
    pid: number;
    configPath: string;
    pidFile: string;
    running: boolean;
}
export declare function resolveAndSaveVpnConfig(api: HtbApi, config: AppConfig, options: ResolveVpnOptions): Promise<SavedVpnConfig>;
export declare function chooseBestVpnServer(servers: VpnServer[], assigned: VpnServer | null): VpnServer | null;
export declare function parseVpnProfile(content: string): VpnProfile;
export declare function resolveVpnRemote(remote: VpnRemote): Promise<ResolvedVpnEndpoint>;
export declare function connectOpenVpn(config: AppConfig, configPath: string): Promise<LocalVpnProcess>;
export declare function disconnectOpenVpn(config: AppConfig, pidFile?: string): Promise<LocalVpnProcess[]>;
export declare function getLocalVpnProcesses(config: AppConfig): Promise<LocalVpnProcess[]>;
export declare function ensureInsideVpnDir(config: AppConfig, candidate: string): string;
