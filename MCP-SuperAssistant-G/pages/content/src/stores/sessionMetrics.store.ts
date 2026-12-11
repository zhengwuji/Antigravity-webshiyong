import { create } from 'zustand';
import { estimateTokens } from '../utils/contextEstimator';

export type AuditStatus = 'running' | 'success' | 'error' | 'cancelled' | 'blocked';

export interface AuditLogEntry {
  id: string;
  timestamp: number;
  toolName: string;
  argsPreview: string;
  status: AuditStatus;
  durationMs?: number;
  outputChars?: number;
  savedChars?: number;
  error?: string;
}

const MAX_AUDIT_ENTRIES = 100;

export interface SessionMetricsState {
  estimatedTokens: number;
  totalSentChars: number;
  totalOutputChars: number;
  totalSavedChars: number;
  autoToolRounds: number;
  consecutiveAutoSubmits: number;
  autoSubmitPausedReason: string | null;
  auditLogs: AuditLogEntry[];

  recordToolStart: (id: string, toolName: string, argsPreview: string) => void;
  recordToolComplete: (
    id: string,
    update: {
      status: Exclude<AuditStatus, 'running'>;
      durationMs?: number;
      outputChars?: number;
      savedChars?: number;
      error?: string;
    },
  ) => void;
  recordToolBlocked: (toolName: string, argsPreview: string, reason: string) => void;
  recordContextText: (text: string, savedChars?: number) => void;
  bumpAutoToolRound: () => number;
  bumpConsecutiveAutoSubmit: () => number;
  resetConsecutiveAutoSubmit: () => void;
  setAutoSubmitPausedReason: (reason: string | null) => void;
  resetSessionMetrics: () => void;
  clearAuditLogs: () => void;
}

export const useSessionMetricsStore = create<SessionMetricsState>()((set, get) => ({
  estimatedTokens: 0,
  totalSentChars: 0,
  totalOutputChars: 0,
  totalSavedChars: 0,
  autoToolRounds: 0,
  consecutiveAutoSubmits: 0,
  autoSubmitPausedReason: null,
  auditLogs: [],

  recordToolStart: (id, toolName, argsPreview) => {
    const entry: AuditLogEntry = {
      id,
      timestamp: Date.now(),
      toolName,
      argsPreview: argsPreview.slice(0, 140),
      status: 'running',
    };
    set(state => ({
      auditLogs: [entry, ...state.auditLogs.filter(e => e.id !== id)].slice(0, MAX_AUDIT_ENTRIES),
    }));
  },

  recordToolComplete: (id, update) => {
    set(state => {
      const idx = state.auditLogs.findIndex(e => e.id === id);
      const nextLogs = [...state.auditLogs];
      if (idx >= 0) {
        nextLogs[idx] = { ...nextLogs[idx], ...update };
      }
      return {
        auditLogs: nextLogs,
        totalOutputChars: state.totalOutputChars + (update.outputChars || 0),
        totalSavedChars: state.totalSavedChars + (update.savedChars || 0),
      };
    });
  },

  recordToolBlocked: (toolName, argsPreview, reason) => {
    const entry: AuditLogEntry = {
      id: `blocked_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      toolName,
      argsPreview: argsPreview.slice(0, 140),
      status: 'blocked',
      error: reason,
    };
    set(state => ({
      auditLogs: [entry, ...state.auditLogs].slice(0, MAX_AUDIT_ENTRIES),
    }));
  },

  recordContextText: (text, savedChars = 0) => {
    const tokens = estimateTokens(text);
    set(state => ({
      estimatedTokens: state.estimatedTokens + tokens,
      totalSentChars: state.totalSentChars + text.length,
      totalSavedChars: state.totalSavedChars + savedChars,
    }));
  },

  bumpAutoToolRound: () => {
    const next = get().autoToolRounds + 1;
    set({ autoToolRounds: next });
    return next;
  },

  bumpConsecutiveAutoSubmit: () => {
    const next = get().consecutiveAutoSubmits + 1;
    set({ consecutiveAutoSubmits: next });
    return next;
  },

  resetConsecutiveAutoSubmit: () => {
    set({ consecutiveAutoSubmits: 0, autoSubmitPausedReason: null });
  },

  setAutoSubmitPausedReason: (reason) => {
    set({ autoSubmitPausedReason: reason });
  },

  resetSessionMetrics: () => {
    set({
      estimatedTokens: 0,
      totalSentChars: 0,
      totalOutputChars: 0,
      totalSavedChars: 0,
      autoToolRounds: 0,
      consecutiveAutoSubmits: 0,
      autoSubmitPausedReason: null,
    });
  },

  clearAuditLogs: () => {
    set({ auditLogs: [] });
  },
}));
