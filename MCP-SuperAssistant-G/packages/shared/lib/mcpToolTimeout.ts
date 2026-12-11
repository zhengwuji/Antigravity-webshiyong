// Copyright (c) 2026 andrewngcanton-gif
// SPDX-License-Identifier: GPL-3.0-or-later

/**
 * Layered timeout budget for MCP tool calls so inner timeouts settle cleanly
 * before outer transport or UI-queue guards fire:
 *
 *   SDK callTool (120s) + post-error health check (8s) < IPC bridge (133s) < auto-exec queue (138s)
 *
 * An upstream proxy (such as @srbhptl39/mcp-superassistant-proxy) may still
 * enforce a shorter request timeout (e.g. 60s) and return an MCP -32001 error
 * before these ceilings are reached. Keeping the bridge above the SDK timeout
 * ensures real proxy/SDK timeout errors propagate cleanly instead of tripping
 * a premature 30s IPC timer.
 */
export const MCP_TOOL_CALL_TIMEOUT_MS = 120_000;
export const MCP_HEALTH_PING_TIMEOUT_MS = 8_000;
export const MCP_TOOL_CALL_BRIDGE_TIMEOUT_MS = MCP_TOOL_CALL_TIMEOUT_MS + MCP_HEALTH_PING_TIMEOUT_MS + 5_000;
export const MCP_TOOL_CALL_SETTLE_TIMEOUT_MS = MCP_TOOL_CALL_BRIDGE_TIMEOUT_MS + 5_000;

export const TOOL_CALL_CANCELLED_CODE = 'MCP_TOOL_CANCELLED';

export function createToolCancelledError(message = 'Tool execution cancelled'): Error {
  const err = new Error(`[${TOOL_CALL_CANCELLED_CODE}] ${message}`);
  err.name = 'AbortError';
  (err as Error & { code?: string }).code = TOOL_CALL_CANCELLED_CODE;
  return err;
}

/**
 * Strict cancellation classifier: matches explicit AbortError / MCP_TOOL_CANCELLED signals
 * without misclassifying ordinary tool failures such as "git rebase aborted".
 */
export function isToolCancelledError(error: unknown): boolean {
  if (!error) return false;
  if (typeof error === 'object') {
    const candidate = error as { name?: unknown; code?: unknown; message?: unknown };
    if (candidate.name === 'AbortError') return true;
    if (candidate.code === TOOL_CALL_CANCELLED_CODE || candidate.code === 'ABORT_ERR') return true;
    if (typeof candidate.message === 'string') {
      return isCancelledMessageText(candidate.message);
    }
  }
  if (typeof error === 'string') {
    return isCancelledMessageText(error);
  }
  return false;
}

function isCancelledMessageText(msg: string): boolean {
  return (
    msg.includes(`[${TOOL_CALL_CANCELLED_CODE}]`) ||
    /^(?:Error:\s*)?(?:Tool execution cancelled|The operation was aborted|This operation was aborted)\b/i.test(msg.trim())
  );
}
