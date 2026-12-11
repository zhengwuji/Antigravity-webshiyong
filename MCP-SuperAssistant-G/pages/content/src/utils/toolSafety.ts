/**
 * Tiered auto-execution safety policy & dangerous command interceptor.
 *
 * Allows users to keep full-auto convenience for safe read-only tools while
 * requiring explicit manual click approval for mutating/shell tools or
 * high-risk destructive commands.
 */

export type AutoExecutePolicy = 'all' | 'readonly-only';

export interface ToolSafetyConfig {
  autoExecutePolicy: AutoExecutePolicy;
  dangerousCommandGuard: boolean;
  customDangerousPatterns?: string;
  confirmTools?: ReadonlySet<string>;
}

export type ToolSafetyDecision =
  | { allowed: true }
  | { allowed: false; reason: 'dangerous_command' | 'requires_approval'; matchedRule?: string };

const READ_ONLY_BASE_NAMES = new Set([
  'tool_lookup',
  'get_tool_schema',
  'list_projects',
  'work_on_project',
  'read_files',
  'read_file',
  'read_text_file',
  'read_media_file',
  'read_multiple_files',
  'search_project_texts',
  'search_files',
  'list_directory',
  'list_directory_with_sizes',
  'directory_tree',
  'get_file_info',
  'list_allowed_directories',
  'start_search',
  'stop_search',
  'observe_jobs',
  'read_tool_manifest',
  'browser_list_tabs',
  'browser_read_tab',
  'browser_get_page_content',
]);

const READ_ONLY_PREFIX_RE = /^(?:read|get|list|search|find|inspect|observe|check|describe|show|query|fetch|view|stat|status|diff|log)_/i;

const MUTATING_HINT_RE = /(?:^|_)(?:write|edit|delete|remove|rm|create|mkdir|move|mv|copy|cp|append|patch|update|set|put|post|run|exec|execute|shell|process|script|spawn|kill|stop|drop|truncate|install|uninstall|click|type|fill|submit|navigate|close)(?:$|_)/i;

interface BuiltinDangerRule {
  label: string;
  regex: RegExp;
}

const BUILTIN_DANGEROUS_RULES: BuiltinDangerRule[] = [
  { label: 'rm -rf', regex: /\brm\s+(?:-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r|--recursive\s+--force|--force\s+--recursive)\b/i },
  { label: 'Remove-Item -Recurse -Force', regex: /\bRemove-Item\b(?=.*(?:-Recurse|-r\b))(?=.*(?:-Force|-f\b))/i },
  { label: 'del /f /s', regex: /\b(?:del|erase|rmdir|rd)\s+(?:\/[a-z]\s+)*\/[sqf]/i },
  { label: 'git push --force', regex: /\bgit\s+push\b[^\n]*(?:--force(?:-with-lease)?|\s-f(?:\s|$))/i },
  { label: 'git reset --hard', regex: /\bgit\s+reset\s+--hard\b/i },
  { label: 'git clean -f', regex: /\bgit\s+clean\b[^\n]*-[a-z]*f/i },
  { label: 'disk format / mkfs / dd', regex: /\b(?:mkfs(?:\.[a-z0-9]+)?|format\s+[a-z]:|dd\s+if=)/i },
  { label: 'SQL DROP / TRUNCATE', regex: /\b(?:DROP\s+(?:TABLE|DATABASE|SCHEMA)|TRUNCATE\s+TABLE)\b/i },
  { label: 'shutdown / reboot', regex: /\b(?:shutdown\s+[-/]|reboot\b|Stop-Computer\b|Restart-Computer\b)/i },
];

export function stripToolNamespace(toolName: string): string {
  const dot = toolName.lastIndexOf('.');
  if (dot >= 0 && dot < toolName.length - 1) {
    return toolName.slice(dot + 1);
  }
  const dunder = toolName.lastIndexOf('__');
  if (dunder >= 0 && dunder < toolName.length - 2) {
    return toolName.slice(dunder + 2);
  }
  return toolName;
}

export function isReadOnlyTool(toolName: string): boolean {
  const base = stripToolNamespace(toolName.trim());
  if (READ_ONLY_BASE_NAMES.has(base) || READ_ONLY_BASE_NAMES.has(toolName.trim())) {
    return true;
  }
  if (MUTATING_HINT_RE.test(base)) {
    return false;
  }
  return READ_ONLY_PREFIX_RE.test(base);
}

function collectCommandStrings(value: unknown, out: string[], depth = 0): void {
  if (depth > 4 || value == null) return;
  if (typeof value === 'string') {
    if (value.trim()) out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    const joined = value.filter(v => typeof v === 'string').join(' ');
    if (joined.trim()) out.push(joined);
    for (const item of value) {
      collectCommandStrings(item, out, depth + 1);
    }
    return;
  }
  if (typeof value === 'object') {
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (/(?:cmd|command|script|code|args|arg|sql|query|exec|shell|input|path)/i.test(key)) {
        collectCommandStrings(val, out, depth + 1);
      }
    }
  }
}

export function parseCustomDangerRegexes(raw?: string): BuiltinDangerRule[] {
  if (!raw || !raw.trim()) return [];
  const rules: BuiltinDangerRule[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    try {
      rules.push({ label: trimmed, regex: new RegExp(trimmed, 'i') });
    } catch {
      // Ignore invalid user regex lines safely
    }
  }
  return rules;
}

export function detectDangerousToolCall(
  toolName: string,
  parameters: Record<string, unknown>,
  customDangerousPatterns?: string,
): string | null {
  // Never block pure read-only metadata/discovery calls on text search patterns
  if (isReadOnlyTool(toolName)) {
    return null;
  }

  const texts: string[] = [];
  collectCommandStrings(parameters, texts);
  if (texts.length === 0) return null;

  const allRules = [...BUILTIN_DANGEROUS_RULES, ...parseCustomDangerRegexes(customDangerousPatterns)];
  for (const text of texts) {
    for (const rule of allRules) {
      if (rule.regex.test(text)) {
        return rule.label;
      }
    }
  }
  return null;
}

export function evaluateAutoExecuteSafety(
  toolName: string,
  parameters: Record<string, unknown>,
  config: ToolSafetyConfig,
): ToolSafetyDecision {
  if (config.dangerousCommandGuard) {
    const matched = detectDangerousToolCall(toolName, parameters, config.customDangerousPatterns);
    if (matched) {
      return { allowed: false, reason: 'dangerous_command', matchedRule: matched };
    }
  }

  if (config.confirmTools && config.confirmTools.has(toolName)) {
    return { allowed: false, reason: 'requires_approval', matchedRule: toolName };
  }

  if (config.autoExecutePolicy === 'readonly-only' && !isReadOnlyTool(toolName)) {
    return { allowed: false, reason: 'requires_approval', matchedRule: 'readonly-only' };
  }

  return { allowed: true };
}

export const RECOMMENDED_IDE_SAFE_PREFERENCES = {
  autoExecutePolicy: 'readonly-only' as const,
  dangerousCommandGuard: true,
  humanizeAutoSubmit: true,
  maxAutoSubmitRounds: 12,
  periodicReminderInterval: 8,
  toolOutputMaxChars: 16_000,
  autoInsertDelay: 2,
  autoSubmitDelay: 2,
  autoExecuteDelay: 2,
};

export function isRecommendedIdeSafeMode(prefs: {
  autoExecutePolicy?: AutoExecutePolicy;
  dangerousCommandGuard?: boolean;
  humanizeAutoSubmit?: boolean;
  maxAutoSubmitRounds?: number;
}): boolean {
  return (
    prefs.autoExecutePolicy === 'readonly-only' &&
    prefs.dangerousCommandGuard !== false &&
    prefs.humanizeAutoSubmit !== false &&
    (prefs.maxAutoSubmitRounds ?? 12) > 0
  );
}

/**
 * Compute coalesced auto-submit delay in ms, adding gentle human-like jitter when
 * baseDelaySec > 0 so unattended turns do not fire on an exact robotic clock.
 */
export function computeHumanizedSubmitDelayMs(
  baseDelaySec: number,
  humanizeEnabled: boolean,
  randomFn: () => number = Math.random,
): number {
  const safeDelaySec = Number.isFinite(baseDelaySec) ? Math.max(0, baseDelaySec) : 0;
  const baseMs = 1000 + safeDelaySec * 1000;
  if (!humanizeEnabled || safeDelaySec <= 0) {
    return baseMs;
  }
  const jitterMs = Math.round(400 + Math.min(1, Math.max(0, randomFn())) * 1200);
  return baseMs + jitterMs;
}
