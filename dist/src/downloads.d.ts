import type { HtbClient } from "./client.js";
export type DownloadProduct = "challenges" | "sherlocks";
export interface DownloadTarget {
    directory: string;
    path: string;
    fileName: string;
}
export interface DownloadResult {
    path: string;
    fileName: string;
    bytes: number;
    sha256: string;
    contentType: string | null;
}
/**
 * Turn a server-provided name into a single safe path segment. Challenge and
 * Sherlock archives are not trusted, so path separators, traversal segments,
 * and shell-hostile characters are removed before the file is written.
 */
export declare function sanitizeFileName(value: string, fallback: string): string;
export declare function buildDownloadTarget(rootDir: string, product: DownloadProduct, id: number, fileName: string): DownloadTarget;
export declare function downloadToFile(client: HtbClient, url: string, target: DownloadTarget): Promise<DownloadResult>;
