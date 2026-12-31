import type { Plugin as OpenCodeV2 } from '@opencode/plugin';
import { type SmartQuestionsEngine } from './engine.js';
type ServerContext = Parameters<OpenCodeV2.Plugin['setup']>[0];
export interface ServerHost {
    /** Present only when this server owns the countdown. */
    engine: SmartQuestionsEngine | null;
    dispose(): Promise<void>;
}
export declare function startServerHost(context: ServerContext, pluginOptions: Record<string, unknown> | undefined): Promise<ServerHost>;
export {};
