/**
 * Lightweight CJK-aware token estimation & periodic anti-amnesia reminder helper.
 */

export const COMPACT_PERIODIC_REMINDER =
  '<system>Reminder: continue using ```jsonl function_call_start / parameter / function_call_end blocks for tool calls, then stop and wait for <function_result>. Never fabricate tool outputs.</system>';

/**
 * Estimate token count with separate ratios for CJK ideographs (~1.5 chars/token)
 * and Latin/ASCII text (~4 chars/token).
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  let cjkCount = 0;
  let otherCount = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3400 && code <= 0x4dbf) ||
      (code >= 0x3040 && code <= 0x30ff) ||
      (code >= 0xac00 && code <= 0xd7af)
    ) {
      cjkCount++;
    } else {
      otherCount++;
    }
  }
  return Math.ceil(cjkCount / 1.5 + otherCount / 4);
}

export function formatTokenCount(tokens: number): string {
  if (tokens < 1000) return `${tokens}`;
  return `${(tokens / 1000).toFixed(1)}k`;
}

export function shouldInjectPeriodicReminder(
  autoToolRounds: number,
  interval: number,
): boolean {
  if (!interval || interval <= 0) return false;
  if (autoToolRounds <= 0) return false;
  return autoToolRounds % interval === 0;
}
