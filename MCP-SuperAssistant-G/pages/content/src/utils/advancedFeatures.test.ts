import assert from 'node:assert/strict';
import { test } from 'node:test';
import { truncateToolOutput } from './outputTruncation';
import {
  RECOMMENDED_IDE_SAFE_PREFERENCES,
  computeHumanizedSubmitDelayMs,
  detectDangerousToolCall,
  evaluateAutoExecuteSafety,
  isReadOnlyTool,
  isRecommendedIdeSafeMode,
} from './toolSafety';
import {
  COMPACT_PERIODIC_REMINDER,
  estimateTokens,
  formatTokenCount,
  shouldInjectPeriodicReminder,
} from './contextEstimator';
import { isNonChatSidebarRoute } from './nonChatRoute';

test('truncateToolOutput preserves short text, disables on 0, and keeps head+tail cleanly on long text', () => {
  const shortText = 'hello world\nline 2';
  const shortRes = truncateToolOutput(shortText, 2000);
  assert.equal(shortRes.truncated, false);
  assert.equal(shortRes.text, shortText);

  const disabledRes = truncateToolOutput('x'.repeat(25_000), 0);
  assert.equal(disabledRes.truncated, false);
  assert.equal(disabledRes.text.length, 25_000);

  const lines = Array.from({ length: 500 }, (_, i) => `LINE_${String(i + 1).padStart(4, '0')}: payload data abcdefghij`);
  const longText = lines.join('\n');
  const res = truncateToolOutput(longText, 3000);
  assert.equal(res.truncated, true);
  assert.ok(res.text.startsWith('LINE_0001:'));
  assert.ok(res.text.includes('LINE_0500:'));
  assert.ok(res.text.includes('MCP SuperAssistant truncated'));
  assert.ok(res.omittedChars > 0 && res.omittedLines > 0);
  assert.ok(res.outputChars <= 3250, `Expected output near 3000 budget, got ${res.outputChars}`);
});

test('toolSafety classifies read-only vs mutating tools and intercepts dangerous commands', () => {
  assert.equal(isReadOnlyTool('webcodex.read_files'), true);
  assert.equal(isReadOnlyTool('filesystem.search_files'), true);
  assert.equal(isReadOnlyTool('desktop-commander.start_search'), true);
  assert.equal(isReadOnlyTool('desktop-commander.stop_search'), true);
  assert.equal(isReadOnlyTool('desktop-commander.start_process'), false);
  assert.equal(isReadOnlyTool('desktop-commander.edit_block'), false);
  assert.equal(isReadOnlyTool('tool_lookup'), true);
  assert.equal(isReadOnlyTool('webcodex.run_shell'), false);
  assert.equal(isReadOnlyTool('filesystem.write_file'), false);
  assert.equal(isReadOnlyTool('filesystem.edit_file'), false);

  // Dangerous commands caught on shell/script tools
  assert.equal(detectDangerousToolCall('webcodex.run_shell', { command: 'rm -rf /tmp/foo' }), 'rm -rf');
  assert.equal(detectDangerousToolCall('run_shell', { cmd: 'git push --force origin main' }), 'git push --force');
  assert.equal(detectDangerousToolCall('run_shell', { cmd: 'git reset --hard HEAD~1' }), 'git reset --hard');
  assert.equal(
    detectDangerousToolCall('run_shell', { cmd: 'Remove-Item -Path ./build -Recurse -Force' }),
    'Remove-Item -Recurse -Force',
  );
  // Safe commands allowed
  assert.equal(detectDangerousToolCall('webcodex.run_shell', { command: 'git status && pnpm test' }), null);
  // Read-only search mentioning "rm -rf" is NOT blocked
  assert.equal(detectDangerousToolCall('webcodex.search_project_texts', { query: 'rm -rf' }), null);

  // Custom regex pattern works
  assert.equal(
    detectDangerousToolCall('run_shell', { command: 'kubectl delete pod foo' }, 'kubectl\\s+delete'),
    'kubectl\\s+delete',
  );

  // Policy evaluation: readonly-only blocks writes/shell, allows reads
  assert.deepEqual(
    evaluateAutoExecuteSafety('filesystem.read_file', { path: 'a.ts' }, {
      autoExecutePolicy: 'readonly-only',
      dangerousCommandGuard: true,
    }),
    { allowed: true },
  );
  const blockedWrite = evaluateAutoExecuteSafety('filesystem.write_file', { path: 'a.ts' }, {
    autoExecutePolicy: 'readonly-only',
    dangerousCommandGuard: true,
  });
  assert.equal(blockedWrite.allowed, false);
  if (!blockedWrite.allowed) assert.equal(blockedWrite.reason, 'requires_approval');

  const blockedDanger = evaluateAutoExecuteSafety('run_shell', { command: 'rm -rf ./' }, {
    autoExecutePolicy: 'all',
    dangerousCommandGuard: true,
  });
  assert.equal(blockedDanger.allowed, false);
  if (!blockedDanger.allowed) assert.equal(blockedDanger.reason, 'dangerous_command');

  // Humanized submit delay preserves deterministic 1000ms when delay=0 or disabled, adds jitter when delay>0
  assert.equal(computeHumanizedSubmitDelayMs(0, true, () => 0.5), 1000);
  assert.equal(computeHumanizedSubmitDelayMs(2, false, () => 0.5), 3000);
  assert.equal(computeHumanizedSubmitDelayMs(2, true, () => 0), 3400);
  assert.equal(computeHumanizedSubmitDelayMs(2, true, () => 1), 4600);

  // Recommended IDE Safe Mode preset helper
  assert.equal(isRecommendedIdeSafeMode(RECOMMENDED_IDE_SAFE_PREFERENCES), true);
  assert.equal(isRecommendedIdeSafeMode({ ...RECOMMENDED_IDE_SAFE_PREFERENCES, autoExecutePolicy: 'all' }), false);
  assert.equal(isRecommendedIdeSafeMode({ ...RECOMMENDED_IDE_SAFE_PREFERENCES, maxAutoSubmitRounds: 0 }), false);
});

test('contextEstimator computes CJK-aware tokens and periodic reminder schedule', () => {
  assert.equal(estimateTokens(''), 0);
  assert.equal(estimateTokens('abcdefgh'), 2);
  assert.equal(estimateTokens('你好世界测试'), 4);
  assert.equal(formatTokenCount(420), '420');
  assert.equal(formatTokenCount(12500), '12.5k');
  assert.equal(shouldInjectPeriodicReminder(8, 0), false);
  assert.equal(shouldInjectPeriodicReminder(7, 8), false);
  assert.equal(shouldInjectPeriodicReminder(8, 8), true);
  assert.equal(shouldInjectPeriodicReminder(16, 8), true);
  assert.ok(COMPACT_PERIODIC_REMINDER.includes('```jsonl'));
});

test('isNonChatSidebarRoute hides sidebar on non-chat X, GitHub, and Gemini Usage routes while preserving AI chat routes', () => {
  // X / Twitter non-Grok vs Grok
  assert.equal(isNonChatSidebarRoute('x.com', '/BanXian'), true);
  assert.equal(isNonChatSidebarRoute('x.com', '/home'), true);
  assert.equal(isNonChatSidebarRoute('twitter.com', '/explore'), true);
  assert.equal(isNonChatSidebarRoute('x.com', '/i/grok'), false);
  assert.equal(isNonChatSidebarRoute('x.com', '/i/grok/conversation-123'), false);
  assert.equal(isNonChatSidebarRoute('twitter.com', '/i/grok'), false);
  assert.equal(isNonChatSidebarRoute('grok.com', '/'), false);

  // GitHub non-Copilot vs Copilot
  assert.equal(isNonChatSidebarRoute('github.com', '/zhengwuji/Antigravity-webshiyong'), true);
  assert.equal(isNonChatSidebarRoute('github.com', '/copilot'), false);
  assert.equal(isNonChatSidebarRoute('github.com', '/features/copilot'), false);
  assert.equal(isNonChatSidebarRoute('copilot.github.com', '/'), false);

  // Gemini Usage vs Gemini Chat
  assert.equal(isNonChatSidebarRoute('gemini.google.com', '/usage'), true);
  assert.equal(isNonChatSidebarRoute('gemini.google.com', '/u/0/usage'), true);
  assert.equal(isNonChatSidebarRoute('gemini.google.com', '/app'), false);

  // Other AI hosts remain enabled
  assert.equal(isNonChatSidebarRoute('chatgpt.com', '/'), false);
  assert.equal(isNonChatSidebarRoute('aistudio.google.com', '/prompts/new_chat'), false);
});
