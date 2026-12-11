import type React from 'react';
import { useMemo } from 'react';
import { useI18n } from '@extension/shared';
import { useSessionMetricsStore, type AuditStatus } from '@src/stores/sessionMetrics.store';
import { cn } from '@src/lib/utils';

const STATUS_BADGE_STYLES: Record<AuditStatus, string> = {
  running: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  success: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  error: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
  cancelled: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
  blocked: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
};

const AuditLog: React.FC = () => {
  const { t } = useI18n();
  const auditLogs = useSessionMetricsStore(state => state.auditLogs);
  const totalSavedChars = useSessionMetricsStore(state => state.totalSavedChars);
  const clearAuditLogs = useSessionMetricsStore(state => state.clearAuditLogs);

  const stats = useMemo(() => {
    const withDuration = auditLogs.filter(e => typeof e.durationMs === 'number');
    const avgMs =
      withDuration.length > 0
        ? Math.round(withDuration.reduce((sum, e) => sum + (e.durationMs || 0), 0) / withDuration.length)
        : 0;
    return { total: auditLogs.length, avgMs };
  }, [auditLogs]);

  const statusLabel = (status: AuditStatus): string => {
    switch (status) {
      case 'running':
        return t('audit.statusRunning');
      case 'success':
        return t('audit.statusSuccess');
      case 'error':
        return t('audit.statusError');
      case 'cancelled':
        return t('audit.statusCancelled');
      case 'blocked':
        return t('audit.statusBlocked');
    }
  };

  const handleExport = () => {
    if (auditLogs.length === 0) return;
    const blob = new Blob([JSON.stringify(auditLogs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mcp-audit-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="py-2 space-y-2.5" data-testid="audit-log-panel">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-medium text-slate-700 dark:text-slate-200">{t('audit.title')}</div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleExport}
            disabled={auditLogs.length === 0}
            className="h-6 px-2 text-[11px] rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40">
            {t('audit.export')}
          </button>
          <button
            type="button"
            onClick={clearAuditLogs}
            disabled={auditLogs.length === 0}
            className="h-6 px-2 text-[11px] rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40">
            {t('audit.clear')}
          </button>
        </div>
      </div>

      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
        {t('audit.summary', {
          total: stats.total,
          avgMs: stats.avgMs,
          saved: totalSavedChars.toLocaleString(),
        })}
      </div>

      {auditLogs.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">{t('audit.empty')}</div>
      ) : (
        <div className="space-y-1.5">
          {auditLogs.map(entry => (
            <div
              key={entry.id}
              className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-medium text-slate-800 dark:text-slate-100 truncate">
                  {entry.toolName}
                </span>
                <span className={cn('px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0', STATUS_BADGE_STYLES[entry.status])}>
                  {statusLabel(entry.status)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-400 dark:text-slate-500 tabular-nums">
                <span>{new Date(entry.timestamp).toLocaleTimeString()}</span>
                <span>
                  {typeof entry.durationMs === 'number' ? `${entry.durationMs}ms` : ''}
                  {entry.outputChars ? ` · ${entry.outputChars.toLocaleString()} chars` : ''}
                  {entry.savedChars ? ` (-${entry.savedChars.toLocaleString()})` : ''}
                </span>
              </div>
              {entry.argsPreview && entry.argsPreview !== '{}' && (
                <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {entry.argsPreview}
                </div>
              )}
              {entry.error && (
                <div className="text-[11px] text-rose-600 dark:text-rose-400 break-words">{entry.error}</div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default AuditLog;
