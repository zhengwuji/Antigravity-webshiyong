// Copyright (c) 2026 andrewngcanton-gif
// SPDX-License-Identifier: GPL-3.0-or-later

import { renderFunctionCall, performanceCleanup } from '@src/render_prescript/src/renderer/functionBlock';
import { displayResult } from '@src/render_prescript/src/renderer/components';
import { inputChips } from '@src/services/input-chips';
import { createToolCancelledError } from '@extension/shared';
import { partitionToolsForCompactIndex } from '@src/components/sidebar/Instructions/instructionGeneratorCompact';
import { useUIStore, initialUserPreferences } from '@src/stores/ui.store';
import { useSessionMetricsStore } from '@src/stores/sessionMetrics.store';
import { automationService } from '@src/services/automation.service';
import { isRecommendedIdeSafeMode } from '@src/utils/toolSafety';
import { SidebarPlugin } from '@src/plugins/sidebar.plugin';
import { isNonChatSidebarLocation } from '@src/utils/nonChatRoute';
import { COMPACT_PERIODIC_REMINDER } from '@src/utils/contextEstimator';
import {
  createDefaultPresetsState,
  createPreset,
  deletePreset,
  getActivePreset,
  renamePreset,
  selectPreset,
  updatePresetContent,
} from '@src/stores/customInstructionPresets';

declare global {
  interface Window {
    __setMockHost: (h: string) => void;
    __setMockPath: (p: string) => void;
    __testResults?: Array<{ name: string; pass: boolean; error?: string }>;
    __testsDone?: boolean;
  }
}

const results: Array<{ name: string; pass: boolean; error?: string }> = [];
const assert = (cond: unknown, msg: string): void => {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
};
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function runTest(name: string, fn: () => Promise<void>) {
  try {
    document.body.innerHTML = '';
    performanceCleanup.clearAllCaches();
    inputChips.teardown();
    await fn();
    results.push({ name, pass: true });
  } catch (err: any) {
    results.push({ name, pass: false, error: err?.stack || String(err) });
  } finally {
    delete (window as any).mcpClient;
    performanceCleanup.clearAllCaches();
    inputChips.teardown();
  }
}

async function main() {
  window.__setMockHost('gemini.google.com');
  window.__setMockPath('/app/test-cancel');

  // 1. PR #3: Cancel button appears on running tool card, cancels execution cleanly, and blocks auto-delivery
  await runTest('Tool card Cancel button aborts slow execution, restores Run button, and skips auto-delivery', async () => {
    const pre = document.createElement('pre');
    pre.setAttribute('data-block-id', 'block-cancel-1');
    pre.textContent = [
      JSON.stringify({ type: 'function_call_start', name: 'slow_shell', call_id: 1 }),
      JSON.stringify({ type: 'parameter', key: 'cmd', value: 'sleep 30' }),
      JSON.stringify({ type: 'function_call_end', call_id: 1 }),
    ].join('\n');
    document.body.appendChild(pre);

    const cancelledIds: string[] = [];
    let rejectCall!: (err: Error) => void;
    let passedExecutionId: string | undefined;
    let dispatchedAutoResult = 0;

    const onAutoResult = () => {
      dispatchedAutoResult++;
    };
    document.addEventListener('mcp:function-result-ready', onAutoResult);

    (window as any).mcpClient = {
      isReady: () => true,
      callTool: (_name: string, _args: Record<string, unknown>, opts?: { executionId?: string }) => {
        passedExecutionId = opts?.executionId;
        return new Promise((_resolve, reject) => {
          rejectCall = reject;
        });
      },
      cancelToolExecution: async (execId: string) => {
        cancelledIds.push(execId);
        rejectCall(createToolCancelledError('Tool execution cancelled by user'));
        return true;
      },
    };

    try {
      const rendered = renderFunctionCall(pre, new WeakMap());
      assert(rendered === true, 'Function block should render');
      await sleep(50);

      const executeBtn = document.querySelector<HTMLButtonElement>('.execute-button');
      assert(executeBtn, 'Execute button must exist');

      // Start execution (manual trusted click simulation)
      executeBtn!.click();
      await sleep(40);

      assert(executeBtn!.disabled === true, 'Execute button must be disabled while running');
      const cancelBtn = document.querySelector<HTMLButtonElement>('.cancel-execute-button');
      assert(cancelBtn, 'Cancel button must appear next to running execute button');
      assert(passedExecutionId && passedExecutionId.length > 0, 'executionId must be forwarded to callTool');

      // Click Cancel
      cancelBtn!.click();
      await sleep(60);

      assert(cancelledIds.length === 1 && cancelledIds[0] === passedExecutionId, `Expected cancelToolExecution(${passedExecutionId}), got ${JSON.stringify(cancelledIds)}`);
      assert(executeBtn!.disabled === false, 'Execute button must re-enable after cancellation');
      assert(document.querySelector('.cancel-execute-button') === null, 'Cancel button must be removed after cancellation');
      assert(document.querySelector('.execute-spinner') === null, 'Spinner must stop after cancellation');
      const resultPanel = document.querySelector('.function-results-panel[data-call-id="1"]');
      const resultText = resultPanel?.textContent || '';
      assert(/cancel|取消/i.test(resultText), `Result panel must indicate cancellation, got: ${resultText}`);
      assert(dispatchedAutoResult === 0, `Cancelled execution must NOT auto-deliver result, got ${dispatchedAutoResult}`);
    } finally {
      document.removeEventListener('mcp:function-result-ready', onAutoResult);
    }
  });

  // 2. Issue #13: Compact partition + pinning inside real browser runtime
  await runTest('Compact partition defers >10 generic tools and respects pinnedCoreTools in browser runtime', async () => {
    const tools = Array.from({ length: 14 }, (_, idx) => ({
      name: `filesystem.tool_${idx}`,
      schema: '{"type":"object","properties":{"path":{"type":"string"}},"required":["path"]}',
      description: `Tool ${idx}`,
    }));
    const unpinned = partitionToolsForCompactIndex(tools);
    assert(unpinned.core.length < tools.length, 'Expected deferred tools when >10');
    const targetDeferred = tools[10].name;
    assert(!unpinned.core.some(t => t.name === targetDeferred), 'tool_10 should be deferred initially');

    const pinned = partitionToolsForCompactIndex(tools, new Set([targetDeferred]));
    assert(pinned.core.some(t => t.name === targetDeferred), 'Pinned tool_10 must appear in core');
    assert(!pinned.deferredGroups.some(g => g.names.includes('tool_10')), 'Pinned tool_10 must not be in deferredGroups');
  });

  // 3. Issue #9: Multi-preset custom instructions state transitions in browser runtime
  await runTest('Multi-preset custom instructions create/switch/rename/delete cleanly in browser runtime', async () => {
    let s = createDefaultPresetsState('base', 'Default');
    s = createPreset(s, 'Coding', 'Always write tests');
    assert(s.presets.length === 2 && getActivePreset(s).name === 'Coding', 'New preset must be active');
    const codingId = s.activePresetId;
    s = updatePresetContent(s, codingId, 'Always write strict tests');
    s = renamePreset(s, codingId, 'Strict Coding');
    assert(getActivePreset(s).name === 'Strict Coding' && getActivePreset(s).content === 'Always write strict tests', 'Rename/update failed');
    s = selectPreset(s, 'default');
    assert(getActivePreset(s).content === 'base', 'Switch back to default failed');
    s = deletePreset(s, codingId);
    assert(s.presets.length === 1 && getActivePreset(s).id === 'default', 'Delete preset failed');
  });

  // 4. Feature 1: Universal Smart Output Truncation trims huge chat result while keeping badge + savedChars
  await runTest('Smart Output Truncation trims huge tool output for chat delivery and records saved chars', async () => {
    useSessionMetricsStore.getState().resetSessionMetrics();
    useSessionMetricsStore.getState().clearAuditLogs();
    useUIStore.setState(s => ({
      ...s,
      preferences: { ...s.preferences, toolOutputMaxChars: 2000, periodicReminderInterval: 0 },
    }));

    const panel = document.createElement('div');
    panel.className = 'function-results-panel';
    panel.setAttribute('data-call-id', '77');
    panel.setAttribute('data-function-name', 'filesystem.read_file');
    const loader = document.createElement('div');
    document.body.appendChild(panel);

    const delivered: string[] = [];
    const onComplete = (e: Event) => delivered.push((e as CustomEvent).detail?.result || '');
    document.addEventListener('mcp:tool-execution-complete', onComplete);

    try {
      const hugeText = Array.from({ length: 400 }, (_, i) => `ROW_${i + 1}: 0123456789abcdef0123456789abcdef`).join('\n');
      const meta = displayResult(panel, loader, true, { content: [{ type: 'text', text: hugeText }] }, 42);
      await sleep(50);

      assert(meta && meta.omittedChars > 10000, `Expected omittedChars > 10000, got ${JSON.stringify(meta)}`);
      assert(panel.querySelector('.result-truncated-badge') !== null, 'Truncated badge must render in result header');
      assert(delivered.length === 1, `Expected 1 delivered result, got ${delivered.length}`);
      assert(delivered[0].includes('ROW_1:') && delivered[0].includes('ROW_400:'), 'Head and tail must survive truncation');
      assert(delivered[0].includes('MCP SuperAssistant truncated'), 'Truncation notice must be included');
      assert(delivered[0].length < 2600, `Chat result must stay compact, got ${delivered[0].length}`);
      assert(useSessionMetricsStore.getState().estimatedTokens > 0, 'Session context estimator must increment');
    } finally {
      document.removeEventListener('mcp:tool-execution-complete', onComplete);
    }
  });

  // 5. Feature 2: Dangerous command guard blocks automatic execution and shows banner, while manual click runs
  await runTest('Dangerous command guard pauses automatic execution of rm -rf and allows explicit manual approval', async () => {
    window.__setMockHost('chatgpt.com');
    window.__setMockPath('/c/test-safety');
    useSessionMetricsStore.getState().clearAuditLogs();
    useUIStore.setState(s => ({
      ...s,
      preferences: { ...s.preferences, autoExecutePolicy: 'all', dangerousCommandGuard: true },
    }));

    const pre = document.createElement('pre');
    pre.setAttribute('data-block-id', 'block-danger-1');
    pre.textContent = [
      JSON.stringify({ type: 'function_call_start', name: 'webcodex.run_shell', call_id: 9 }),
      JSON.stringify({ type: 'parameter', key: 'command', value: 'rm -rf ./important-dir' }),
      JSON.stringify({ type: 'function_call_end', call_id: 9 }),
    ].join('\n');
    document.body.appendChild(pre);

    let callCount = 0;
    (window as any).mcpClient = {
      isReady: () => true,
      callTool: async () => {
        callCount++;
        return { content: [{ type: 'text', text: 'manual-approved-ok' }] };
      },
    };

    renderFunctionCall(pre, new WeakMap());
    await sleep(40);
    const executeBtn = document.querySelector<HTMLButtonElement>('.execute-button');
    assert(executeBtn, 'Execute button must exist');

    // Programmatic click (isTrusted === false -> automatic path on chatgpt.com)
    executeBtn!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await sleep(50);

    assert(callCount === 0, `Dangerous command must NOT auto-execute, got callCount=${callCount}`);
    const banner = document.querySelector('.mcp-safety-guard-banner');
    assert(banner && banner.textContent?.includes('rm -rf'), `Safety guard banner must cite rm -rf, got ${banner?.textContent}`);
    assert(
      useSessionMetricsStore.getState().auditLogs.some(e => e.status === 'blocked' && e.toolName === 'webcodex.run_shell'),
      'Audit log must record blocked execution',
    );

    // Explicit manual approval (invoke handler with no untrusted event, mimicking trusted user click)
    await (executeBtn as any).onclick?.(undefined);
    await sleep(50);

    assert(callCount === 1, `Manual Run approval must execute once, got ${callCount}`);
    assert(document.querySelector('.mcp-safety-guard-banner') === null, 'Safety banner must clear after manual approval');
    assert(
      useSessionMetricsStore.getState().auditLogs.some(e => e.status === 'success' && e.toolName === 'webcodex.run_shell'),
      'Audit log must record subsequent manual success',
    );
  });

  // 6. Feature 3: Periodic anti-amnesia reminder injects on round N (and not before)
  await runTest('Periodic anti-amnesia reminder injects on configured auto-tool round interval', async () => {
    useSessionMetricsStore.getState().resetSessionMetrics();
    useUIStore.setState(s => ({
      ...s,
      preferences: { ...s.preferences, toolOutputMaxChars: 16000, periodicReminderInterval: 2 },
    }));

    const panel = document.createElement('div');
    panel.className = 'function-results-panel';
    panel.setAttribute('data-call-id', '88');
    panel.setAttribute('data-function-name', 'read_file');
    const loader = document.createElement('div');
    document.body.appendChild(panel);

    const delivered: string[] = [];
    const onComplete = (e: Event) => delivered.push((e as CustomEvent).detail?.result || '');
    document.addEventListener('mcp:tool-execution-complete', onComplete);

    try {
      displayResult(panel, loader, true, { content: [{ type: 'text', text: 'round 1' }] }, 10);
      await sleep(40);
      displayResult(panel, loader, true, { content: [{ type: 'text', text: 'round 2' }] }, 10);
      await sleep(40);

      assert(delivered.length === 2, `Expected 2 results, got ${delivered.length}`);
      assert(!delivered[0].includes(COMPACT_PERIODIC_REMINDER), 'Round 1 must NOT inject periodic reminder');
      assert(delivered[1].includes(COMPACT_PERIODIC_REMINDER), 'Round 2 MUST inject periodic reminder');
    } finally {
      document.removeEventListener('mcp:tool-execution-complete', onComplete);
      useUIStore.setState(s => ({
        ...s,
        preferences: { ...s.preferences, periodicReminderInterval: 0 },
      }));
    }
  });

  // 7. IDE Safe Mode default + consecutive auto-submit circuit breaker pauses cleanly
  await runTest('IDE Safe Mode defaults active and auto-submit circuit breaker pauses at maxAutoSubmitRounds', async () => {
    assert(isRecommendedIdeSafeMode(initialUserPreferences), 'Default preferences must enable IDE Safe Mode');
    useSessionMetricsStore.getState().resetSessionMetrics();
    useSessionMetricsStore.setState({ consecutiveAutoSubmits: 2, autoSubmitPausedReason: null });
    useUIStore.setState(s => ({
      ...s,
      preferences: {
        ...s.preferences,
        autoInsert: true,
        autoSubmit: true,
        autoInsertDelay: 0,
        autoSubmitDelay: 0,
        maxAutoSubmitRounds: 2,
      },
    }));

    const isOpen = (automationService as any).isAutoSubmitCircuitOpen(2);
    assert(isOpen === true, 'Circuit breaker must open when consecutiveAutoSubmits reaches maxAutoSubmitRounds');
    const pausedReason = useSessionMetricsStore.getState().autoSubmitPausedReason;
    assert(pausedReason && pausedReason.includes('2'), `Expected pause reason mentioning limit 2, got: ${pausedReason}`);

    useSessionMetricsStore.getState().resetConsecutiveAutoSubmit();
    assert(useSessionMetricsStore.getState().autoSubmitPausedReason === null, 'Reset must clear pause reason');
    assert((automationService as any).isAutoSubmitCircuitOpen(2) === false, 'Circuit breaker must close after reset');
  });

  // 8. Non-chat routes (X feed outside /i/grok, GitHub outside /copilot) stay suspended and clean
  await runTest('SidebarPlugin suspends on X feed and GitHub repo routes and resumes on /i/grok', async () => {
    const events: Array<{ event: string; data: any }> = [];
    const handlers = new Map<string, Array<(d: any) => void>>();
    const mockContext: any = {
      logger: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
      eventBus: {
        emit: (event: string, data: any) => {
          events.push({ event, data });
          (handlers.get(event) || []).forEach(fn => fn(data));
        },
        on: (event: string, fn: (d: any) => void) => {
          const list = handlers.get(event) || [];
          list.push(fn);
          handlers.set(event, list);
          return () => {
            handlers.set(event, (handlers.get(event) || []).filter(f => f !== fn));
          };
        },
      },
      stores: {},
      utils: {},
      chrome: {},
    };

    // 8a. X normal feed must stay suspended without creating any visible sidebar
    window.__setMockHost('x.com');
    window.__setMockPath('/BanXian');
    assert(isNonChatSidebarLocation() === true, 'x.com/BanXian must be flagged as non-chat');

    const plugin = new SidebarPlugin();
    await plugin.initialize(mockContext);
    await plugin.activate();
    assert((plugin as any).isSuspendedForUsage === true, 'SidebarPlugin must suspend on x.com/BanXian');
    assert(plugin.getSidebarManager() === null, 'SidebarManager must not mount on non-chat x.com feed');

    // 8b. GitHub repo route must also stay suspended
    window.__setMockHost('github.com');
    window.__setMockPath('/zhengwuji/Antigravity-webshiyong');
    assert(isNonChatSidebarLocation() === true, 'github.com repo must be flagged as non-chat');
    await plugin.showSidebar();
    assert((plugin as any).isSuspendedForUsage === true, 'showSidebar must stay suspended on github.com repo');
    assert(plugin.getSidebarManager() === null, 'SidebarManager must stay unmounted on github.com repo');

    // 8c. Navigating to x.com/i/grok must lift suspension cleanly
    window.__setMockHost('x.com');
    window.__setMockPath('/i/grok');
    assert(isNonChatSidebarLocation() === false, 'x.com/i/grok must allow sidebar');
    await sleep(900);
    assert((plugin as any).isSuspendedForUsage === false, 'SPA navigation to /i/grok must lift suspension');

    // 8d. Navigating back to x.com/home must re-suspend immediately without deleting user preference
    window.__setMockPath('/home');
    await sleep(900);
    assert((plugin as any).isSuspendedForUsage === true, 'SPA navigation back to x.com/home must re-suspend sidebar');

    await plugin.cleanup();
  });

  window.__testResults = results;
  window.__testsDone = true;
}

void main();
