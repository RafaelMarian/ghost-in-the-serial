export { buildPrompt, SYSTEM_PROMPT, MAX_PROMPT_BYTES, MAX_SOURCE_BYTES } from './buildPrompt';
export type { Prompt, GhostExtra, GhostQuestion } from './buildPrompt';
export { offlineExplain } from './offline';
export { askGhost, aiAvailable, resetAiAvailableCache, DEFAULT_ENDPOINT } from './client';
export type { AskParams, AskOptions, GhostAnswer } from './client';
