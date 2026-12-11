/**
 * Multi-preset storage for Custom Instructions (Issue #9).
 *
 * Persisted in `chrome.storage.local` under its own key so the existing single-record
 * `mcp_custom_instructions` contract remains 100% backward compatible across versions and tabs.
 */
import { createLogger } from '@extension/shared/lib/logger';

const logger = createLogger('customInstructionPresets');

export const CUSTOM_INSTRUCTION_PRESETS_STORAGE_KEY = 'mcp_custom_instruction_presets';
export const CUSTOM_INSTRUCTION_PRESETS_EXPORT_TYPE = 'mcp-superassistant-custom-instruction-presets';

export interface CustomInstructionPreset {
  id: string;
  name: string;
  content: string;
  updatedAt: number;
}

export interface CustomInstructionPresetsState {
  presets: CustomInstructionPreset[];
  activePresetId: string;
}

function generatePresetId(): string {
  return `preset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createDefaultPresetsState(
  initialContent = '',
  defaultName = 'Default',
): CustomInstructionPresetsState {
  const id = 'default';
  return {
    presets: [
      {
        id,
        name: defaultName.trim() || 'Default',
        content: initialContent,
        updatedAt: Date.now(),
      },
    ],
    activePresetId: id,
  };
}

export function sanitizePresetsState(raw: unknown): CustomInstructionPresetsState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const candidate = raw as { presets?: unknown; activePresetId?: unknown };
  if (!Array.isArray(candidate.presets) || candidate.presets.length === 0) {
    return null;
  }
  const seen = new Set<string>();
  const presets: CustomInstructionPreset[] = [];
  for (const item of candidate.presets) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const p = item as Partial<CustomInstructionPreset>;
    if (typeof p.id !== 'string' || !p.id.trim() || seen.has(p.id)) continue;
    if (typeof p.name !== 'string' || !p.name.trim()) continue;
    if (typeof p.content !== 'string') continue;
    seen.add(p.id);
    presets.push({
      id: p.id,
      name: p.name.trim(),
      content: p.content,
      updatedAt: typeof p.updatedAt === 'number' && Number.isFinite(p.updatedAt) ? p.updatedAt : Date.now(),
    });
  }
  if (presets.length === 0) return null;
  const activePresetId =
    typeof candidate.activePresetId === 'string' && seen.has(candidate.activePresetId)
      ? candidate.activePresetId
      : presets[0].id;
  return { presets, activePresetId };
}

export function getActivePreset(state: CustomInstructionPresetsState): CustomInstructionPreset {
  return state.presets.find(p => p.id === state.activePresetId) ?? state.presets[0];
}

export function createPreset(
  state: CustomInstructionPresetsState,
  name: string,
  content = '',
): CustomInstructionPresetsState {
  const trimmed = name.trim() || `Preset ${state.presets.length + 1}`;
  const preset: CustomInstructionPreset = {
    id: generatePresetId(),
    name: trimmed,
    content,
    updatedAt: Date.now(),
  };
  return {
    presets: [...state.presets, preset],
    activePresetId: preset.id,
  };
}

export function selectPreset(
  state: CustomInstructionPresetsState,
  presetId: string,
): CustomInstructionPresetsState {
  if (!state.presets.some(p => p.id === presetId)) {
    return state;
  }
  return {
    ...state,
    activePresetId: presetId,
  };
}

export function renamePreset(
  state: CustomInstructionPresetsState,
  presetId: string,
  newName: string,
): CustomInstructionPresetsState {
  const trimmed = newName.trim();
  if (!trimmed) return state;
  return {
    ...state,
    presets: state.presets.map(p => (p.id === presetId ? { ...p, name: trimmed, updatedAt: Date.now() } : p)),
  };
}

export function updatePresetContent(
  state: CustomInstructionPresetsState,
  presetId: string,
  content: string,
): CustomInstructionPresetsState {
  return {
    ...state,
    presets: state.presets.map(p => (p.id === presetId ? { ...p, content, updatedAt: Date.now() } : p)),
  };
}

export function deletePreset(
  state: CustomInstructionPresetsState,
  presetId: string,
): CustomInstructionPresetsState {
  if (state.presets.length <= 1) {
    return state;
  }
  const remaining = state.presets.filter(p => p.id !== presetId);
  if (remaining.length === state.presets.length) {
    return state;
  }
  const activePresetId =
    state.activePresetId === presetId ? remaining[0].id : state.activePresetId;
  return {
    presets: remaining,
    activePresetId,
  };
}

export async function loadCustomInstructionPresets(
  fallbackContent = '',
  defaultName = 'Default',
): Promise<CustomInstructionPresetsState> {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      const result = await chrome.storage.local.get(CUSTOM_INSTRUCTION_PRESETS_STORAGE_KEY);
      const parsed = sanitizePresetsState(result?.[CUSTOM_INSTRUCTION_PRESETS_STORAGE_KEY]);
      if (parsed) {
        return parsed;
      }
    }
  } catch (error) {
    logger.warn('[customInstructionPresets] Failed to load presets:', error);
  }
  return createDefaultPresetsState(fallbackContent, defaultName);
}

export async function saveCustomInstructionPresets(
  state: CustomInstructionPresetsState,
): Promise<boolean> {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      await chrome.storage.local.set({ [CUSTOM_INSTRUCTION_PRESETS_STORAGE_KEY]: state });
      return true;
    }
    return false;
  } catch (error) {
    logger.warn('[customInstructionPresets] Failed to save presets:', error);
    return false;
  }
}

export function subscribeCustomInstructionPresets(
  listener: (state: CustomInstructionPresetsState) => void,
): () => void {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) {
    return () => {};
  }
  const handler = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => {
    if (areaName !== 'local') return;
    const change = changes[CUSTOM_INSTRUCTION_PRESETS_STORAGE_KEY];
    if (!change) return;
    const parsed = sanitizePresetsState(change.newValue);
    if (parsed) {
      listener(parsed);
    }
  };
  chrome.storage.onChanged.addListener(handler);
  return () => {
    chrome.storage.onChanged.removeListener(handler);
  };
}
