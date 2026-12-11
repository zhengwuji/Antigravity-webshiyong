/**
 * Universal head+tail smart output truncation to protect web AI context windows
 * across all MCP servers (not limited to WebCodex/RTK).
 */

export const DEFAULT_TOOL_OUTPUT_MAX_CHARS = 16_000;
export const MIN_TOOL_OUTPUT_MAX_CHARS = 1_000;

export interface TruncationResult {
  text: string;
  truncated: boolean;
  originalChars: number;
  outputChars: number;
  omittedChars: number;
  originalLines: number;
  omittedLines: number;
}

function countLines(text: string): number {
  if (!text) return 0;
  let count = 1;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) count++;
  }
  return count;
}

/**
 * Truncate overly long tool output while keeping ~65% head and ~25% tail on
 * clean line boundaries so both initial structure and final errors/summaries survive.
 * Passing `maxChars <= 0` disables truncation.
 */
export function truncateToolOutput(rawText: string, maxChars: number): TruncationResult {
  const originalChars = rawText.length;
  const originalLines = countLines(rawText);

  if (!maxChars || maxChars <= 0 || originalChars <= maxChars) {
    return {
      text: rawText,
      truncated: false,
      originalChars,
      outputChars: originalChars,
      omittedChars: 0,
      originalLines,
      omittedLines: 0,
    };
  }

  const budget = Math.max(MIN_TOOL_OUTPUT_MAX_CHARS, Math.floor(maxChars));
  if (originalChars <= budget) {
    return {
      text: rawText,
      truncated: false,
      originalChars,
      outputChars: originalChars,
      omittedChars: 0,
      originalLines,
      omittedLines: 0,
    };
  }

  const noticeReserve = 220;
  const contentBudget = Math.max(400, budget - noticeReserve);
  const headBudget = Math.floor(contentBudget * 0.68);
  const tailBudget = Math.max(120, contentBudget - headBudget);

  // Snap head end to nearest newline within the last 15% of headBudget when available
  let headEnd = headBudget;
  const headSearchStart = Math.floor(headBudget * 0.85);
  const headNewline = rawText.lastIndexOf('\n', headBudget);
  if (headNewline >= headSearchStart) {
    headEnd = headNewline;
  }

  // Snap tail start to nearest newline within the first 15% of tail window when available
  const rawTailStart = Math.max(headEnd + 1, originalChars - tailBudget);
  let tailStart = rawTailStart;
  const tailSearchEnd = Math.min(originalChars, rawTailStart + Math.floor(tailBudget * 0.15));
  const tailNewline = rawText.indexOf('\n', rawTailStart);
  if (tailNewline !== -1 && tailNewline <= tailSearchEnd && tailNewline + 1 < originalChars) {
    tailStart = tailNewline + 1;
  }

  const head = rawText.slice(0, headEnd).replace(/\n+$/, '');
  const tail = rawText.slice(tailStart).replace(/^\n+/, '');
  const omittedSlice = rawText.slice(headEnd, tailStart);
  const omittedChars = omittedSlice.length;
  const omittedLines = Math.max(0, countLines(omittedSlice) - 1);

  const notice =
    `\n\n... [MCP SuperAssistant truncated ${omittedChars.toLocaleString()} chars` +
    (omittedLines > 0 ? ` / ~${omittedLines.toLocaleString()} lines` : '') +
    ` of ${originalChars.toLocaleString()} total chars (${originalLines.toLocaleString()} lines) to protect context window; narrow query or inspect specific line ranges] ...\n\n`;

  const text = `${head}${notice}${tail}`;
  return {
    text,
    truncated: true,
    originalChars,
    outputChars: text.length,
    omittedChars,
    originalLines,
    omittedLines,
  };
}
