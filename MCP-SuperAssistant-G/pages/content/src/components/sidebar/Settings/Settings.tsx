import React from 'react';
import { useI18n, type LanguagePreference } from '@extension/shared';
import { useUserPreferences } from '@src/hooks';
import { ToggleWithoutLabel, Button } from '../ui';
import { AutomationService } from '@src/services/automation.service';
import { cn } from '@src/lib/utils';
import { logMessage } from '@src/utils/helpers';
import { createLogger } from '@extension/shared/lib/logger';
import { RECOMMENDED_IDE_SAFE_PREFERENCES, isRecommendedIdeSafeMode } from '@src/utils/toolSafety';

// Default delay values in seconds

const logger = createLogger('Settings');

const DEFAULT_DELAYS = {
  autoInsertDelay: 2,
  autoSubmitDelay: 2,
  autoExecuteDelay: 2
} as const;

const sectionLabelClass = 'text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500';
const delayInputClass =
  'h-8 w-20 text-sm text-right rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500';

const Settings: React.FC = () => {
  const { preferences, updatePreferences } = useUserPreferences();
  const { t, preference, setLanguage } = useI18n();

  const isPushMode = preferences.isPushMode ?? false;

  const handlePushModeToggle = (checked: boolean) => {
    updatePreferences({ isPushMode: checked });
    logMessage(`[Settings] Push mode ${checked ? 'enabled' : 'disabled'}`);
  };

  // Handle delay input changes
  const handleDelayChange = (type: 'autoInsert' | 'autoSubmit' | 'autoExecute', value: string) => {
    const delay = Math.max(0, parseInt(value) || 0); // Ensure non-negative integer
    logger.debug(`${type} delay changed to: ${delay}`);

    // Update user preferences store with the new delay
    updatePreferences({ [`${type}Delay`]: delay });

    // Store in localStorage
    try {
      const storedDelays = JSON.parse(localStorage.getItem('mcpDelaySettings') || '{}');
      localStorage.setItem('mcpDelaySettings', JSON.stringify({
        ...storedDelays,
        [`${type}Delay`]: delay
      }));
    } catch (error) {
      logger.error('[Settings] Error storing delay settings:', error);
    }

    // Update automation state on window
    AutomationService.getInstance().updateAutomationStateOnWindow().catch(console.error);
  };

  // Load stored delays on component mount, set default to 2 seconds if not set
  React.useEffect(() => {
    try {
      const storedDelays = JSON.parse(localStorage.getItem('mcpDelaySettings') || '{}');
      // If no stored delays, use defaults
      if (Object.keys(storedDelays).length === 0) {
        updatePreferences(DEFAULT_DELAYS);
        localStorage.setItem('mcpDelaySettings', JSON.stringify(DEFAULT_DELAYS));
      } else {
        // Use stored delays
        updatePreferences(storedDelays);
      }
    } catch (error) {
      logger.error('[Settings] Error loading stored delay settings:', error);
      // Set defaults on error
      updatePreferences(DEFAULT_DELAYS);
      localStorage.setItem('mcpDelaySettings', JSON.stringify(DEFAULT_DELAYS));
    }
  }, [updatePreferences]);

  return (
    <div className="py-3 space-y-5">
      {/* Language */}
      <div className="space-y-2">
        <div className={sectionLabelClass}>{t('language.section')}</div>
        <div className="flex items-center justify-between gap-3 py-1">
          <div className="min-w-0">
            <label htmlFor="ui-language" className="block text-sm text-slate-700 dark:text-slate-300">
              {t('language.label')}
            </label>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t('language.hint')}</p>
          </div>
          <select
            id="ui-language"
            value={preference}
            onChange={e => setLanguage(e.target.value as LanguagePreference)}
            className="h-8 shrink-0 text-sm leading-normal rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 pl-2.5 pr-2 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500">
            <option value="auto">{t('language.auto')}</option>
            <option value="zh-CN">{t('language.zhCN')}</option>
            <option value="en">{t('language.en')}</option>
          </select>
        </div>
      </div>

      {/* Layout */}
      <div className="space-y-2">
        <div className={sectionLabelClass}>{t('settings.layoutSection')}</div>
        <div className="flex items-center justify-between py-1">
          <label className="text-sm text-slate-700 dark:text-slate-300">{t('settings.pushContentMode')}</label>
          <ToggleWithoutLabel label={t('settings.pushContentMode')} checked={isPushMode} onChange={handlePushModeToggle} />
        </div>
      </div>

      {/* Automation delays */}
      <div className="space-y-2">
        <div className={sectionLabelClass}>{t('settings.delaysSection')}</div>

        <div className="flex items-center justify-between py-1">
          <div>
            <label htmlFor="auto-insert-delay" className="block text-sm text-slate-700 dark:text-slate-300">
              {t('settings.autoInsertLabel')}
            </label>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t('settings.autoInsertDesc')}</p>
          </div>
          <input
            id="auto-insert-delay"
            type="number"
            min="0"
            value={preferences.autoInsertDelay || 0}
            onChange={e => handleDelayChange('autoInsert', e.target.value)}
            className={delayInputClass}
          />
        </div>

        <div className="flex items-center justify-between py-1">
          <div>
            <label htmlFor="auto-submit-delay" className="block text-sm text-slate-700 dark:text-slate-300">
              {t('settings.autoSubmitLabel')}
            </label>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t('settings.autoSubmitDesc')}</p>
          </div>
          <input
            id="auto-submit-delay"
            type="number"
            min="0"
            value={preferences.autoSubmitDelay || 0}
            onChange={e => handleDelayChange('autoSubmit', e.target.value)}
            className={delayInputClass}
          />
        </div>

        <div className="flex items-center justify-between py-1">
          <div>
            <label htmlFor="auto-execute-delay" className="block text-sm text-slate-700 dark:text-slate-300">
              {t('settings.autoExecuteLabel')}
            </label>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t('settings.autoExecuteDesc')}</p>
          </div>
          <input
            id="auto-execute-delay"
            type="number"
            min="0"
            value={preferences.autoExecuteDelay || 0}
            onChange={e => handleDelayChange('autoExecute', e.target.value)}
            className={delayInputClass}
          />
        </div>
      </div>

      {/* Safety Guard, Smart Output Truncation, Anti-Amnesia Reminder & Shortcuts */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className={sectionLabelClass}>{t('settings.safetySection')}</div>
          {isRecommendedIdeSafeMode(preferences) ? (
            <span
              data-testid="settings-ide-safe-badge"
              className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
              {t('settings.ideSafeActiveBadge')}
            </span>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="settings-apply-ide-safe-btn"
              onClick={() => {
                updatePreferences(RECOMMENDED_IDE_SAFE_PREFERENCES);
                localStorage.setItem(
                  'mcpDelaySettings',
                  JSON.stringify({
                    autoInsertDelay: RECOMMENDED_IDE_SAFE_PREFERENCES.autoInsertDelay,
                    autoSubmitDelay: RECOMMENDED_IDE_SAFE_PREFERENCES.autoSubmitDelay,
                    autoExecuteDelay: RECOMMENDED_IDE_SAFE_PREFERENCES.autoExecuteDelay,
                  }),
                );
                AutomationService.getInstance().updateAutomationStateOnWindow().catch(console.error);
              }}
              className="h-6 px-2 text-[11px] border-indigo-300 text-indigo-700 hover:bg-indigo-50 dark:border-indigo-700 dark:text-indigo-300 dark:hover:bg-indigo-950/50">
              {t('settings.ideSafePresetBtn')}
            </Button>
          )}
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{t('settings.ideSafeHint')}</p>

        <div className="space-y-1">
          <label htmlFor="auto-exec-policy" className="block text-sm text-slate-700 dark:text-slate-300">
            {t('settings.autoExecPolicyLabel')}
          </label>
          <select
            id="auto-exec-policy"
            data-testid="settings-auto-exec-policy"
            value={preferences.autoExecutePolicy ?? 'readonly-only'}
            onChange={e => updatePreferences({ autoExecutePolicy: e.target.value as 'all' | 'readonly-only' })}
            className="w-full h-8 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2 focus:outline-none focus:ring-1 focus:ring-indigo-500">
            <option value="all">{t('settings.autoExecPolicyAll')}</option>
            <option value="readonly-only">{t('settings.autoExecPolicyReadOnly')}</option>
          </select>
        </div>

        <div className="flex items-start justify-between gap-3 py-1">
          <div className="min-w-0">
            <label className="block text-sm text-slate-700 dark:text-slate-300">
              {t('settings.dangerGuardLabel')}
            </label>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t('settings.dangerGuardDesc')}</p>
          </div>
          <ToggleWithoutLabel
            label={t('settings.dangerGuardLabel')}
            checked={preferences.dangerousCommandGuard ?? true}
            onChange={checked => updatePreferences({ dangerousCommandGuard: checked })}
          />
        </div>

        {(preferences.dangerousCommandGuard ?? true) && (
          <div className="space-y-1">
            <label htmlFor="custom-danger-patterns" className="block text-xs text-slate-600 dark:text-slate-400">
              {t('settings.customDangerLabel')}
            </label>
            <textarea
              id="custom-danger-patterns"
              rows={2}
              value={preferences.customDangerousPatterns ?? ''}
              onChange={e => updatePreferences({ customDangerousPatterns: e.target.value })}
              placeholder={t('settings.customDangerPlaceholder')}
              className="w-full p-2 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
        )}

        <div className="flex items-center justify-between gap-2 py-1">
          <div className="min-w-0">
            <label htmlFor="output-max-chars" className="block text-sm text-slate-700 dark:text-slate-300">
              {t('settings.outputMaxCharsLabel')}
            </label>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t('settings.outputMaxCharsDesc')}</p>
          </div>
          <input
            id="output-max-chars"
            data-testid="settings-output-max-chars"
            type="number"
            min="0"
            step="1000"
            value={preferences.toolOutputMaxChars ?? 16000}
            onChange={e => updatePreferences({ toolOutputMaxChars: Math.max(0, parseInt(e.target.value, 10) || 0) })}
            className={delayInputClass}
          />
        </div>

        <div className="flex items-start justify-between gap-3 py-1">
          <div className="min-w-0">
            <label className="block text-sm text-slate-700 dark:text-slate-300">
              {t('settings.humanizeSubmitLabel')}
            </label>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t('settings.humanizeSubmitDesc')}</p>
          </div>
          <ToggleWithoutLabel
            label={t('settings.humanizeSubmitLabel')}
            checked={preferences.humanizeAutoSubmit ?? true}
            onChange={checked => updatePreferences({ humanizeAutoSubmit: checked })}
          />
        </div>

        <div className="space-y-1 py-1">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="max-auto-submit" className="text-sm text-slate-700 dark:text-slate-300">
              {t('settings.maxAutoSubmitLabel')}
            </label>
            <select
              id="max-auto-submit"
              data-testid="settings-max-auto-submit"
              value={preferences.maxAutoSubmitRounds ?? 12}
              onChange={e => updatePreferences({ maxAutoSubmitRounds: Math.max(0, parseInt(e.target.value, 10) || 0) })}
              className="h-8 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2 focus:outline-none focus:ring-1 focus:ring-indigo-500">
              <option value={8}>{t('settings.maxAutoSubmitEvery', { n: 8 })}</option>
              <option value={12}>{t('settings.maxAutoSubmitEvery', { n: 12 })}</option>
              <option value={20}>{t('settings.maxAutoSubmitEvery', { n: 20 })}</option>
              <option value={30}>{t('settings.maxAutoSubmitEvery', { n: 30 })}</option>
              <option value={0}>{t('settings.maxAutoSubmitOff')}</option>
            </select>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('settings.maxAutoSubmitDesc')}</p>
        </div>

        <div className="flex items-center justify-between gap-3 py-1">
          <label htmlFor="periodic-reminder" className="text-sm text-slate-700 dark:text-slate-300">
            {t('settings.periodicReminderLabel')}
          </label>
          <select
            id="periodic-reminder"
            data-testid="settings-periodic-reminder"
            value={preferences.periodicReminderInterval ?? 8}
            onChange={e => updatePreferences({ periodicReminderInterval: Math.max(0, parseInt(e.target.value, 10) || 0) })}
            className="h-8 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2 focus:outline-none focus:ring-1 focus:ring-indigo-500">
            <option value={0}>{t('settings.periodicReminderOff')}</option>
            <option value={5}>{t('settings.periodicReminderEvery', { n: 5 })}</option>
            <option value={8}>{t('settings.periodicReminderEvery', { n: 8 })}</option>
            <option value={12}>{t('settings.periodicReminderEvery', { n: 12 })}</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-3 py-1">
          <label className="text-xs text-slate-700 dark:text-slate-300">{t('settings.shortcutsLabel')}</label>
          <ToggleWithoutLabel
            label={t('settings.shortcutsLabel')}
            checked={preferences.keyboardShortcutsEnabled ?? true}
            onChange={checked => updatePreferences({ keyboardShortcutsEnabled: checked })}
          />
        </div>
      </div>

      {/* Developer (dev builds only) */}
      {process.env.NODE_ENV === 'development' && (
        <div className="space-y-2">
          <div className={sectionLabelClass}>{t('settings.developerSection')}</div>
          <Button
            variant="outline"
            size="sm"
            className={cn(
              'w-full border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800',
            )}
            onClick={() => {
              const shadowHost = (window as any).activeSidebarManager?.getShadowHost();
              if (shadowHost && shadowHost.shadowRoot) {
                logMessage('Shadow DOM debug requested');
                // Debug functionality removed - use browser dev tools instead
              } else {
                logMessage('Cannot debug: Shadow DOM not found');
              }
            }}>
            {t('settings.debugStyles')}
          </Button>
        </div>
      )}
    </div>
  );
};

export default Settings;
