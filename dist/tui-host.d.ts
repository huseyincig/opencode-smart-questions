import type { Plugin as OpenCodeV2Tui } from '@opencode/plugin/tui';
import { type EngineRecordView, type SmartQuestionsEngine } from './engine.js';
import type { SmartQuestionConfig } from './types.js';
import type { OverlayState } from './ui.js';
export declare function toLegacyOverlay(record: EngineRecordView | null): OverlayState | undefined;
export declare function createTuiEngine(context: OpenCodeV2Tui.Context, options: {
    resolveConfig(directory?: string): SmartQuestionConfig | null;
    onOverlay(sessionID: string, state: OverlayState | undefined): void;
}): {
    engine: SmartQuestionsEngine;
    dispose(): void;
};
