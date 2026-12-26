import type { AsterAction, AsterState } from '@shared/aster';

import { i18nService } from '../../services/i18n';

export const tab = { Overview: 'overview', Review: 'review', Memory: 'memory', Plan: 'plan' } as const;
export type Tab = typeof tab[keyof typeof tab];
export const t = (zh: string, en: string) => i18nService.getLanguage() === 'zh' ? zh : en;
export const dateLabel = (value: number) => new Date(value).toLocaleString(t('zh-CN', 'en-GB'), {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
});
export const dayLabels = () => t('周日 周一 周二 周三 周四 周五 周六', 'Sun Mon Tue Wed Thu Fri Sat').split(' ');
export const fileName = (path: string) => path.replace(/\\/g, '/').split('/').pop() || path;
export const request = (action: AsterAction) =>
  (window.electron as typeof window.electron & { aster: (a: AsterAction) => Promise<AsterState> }).aster(action);

export type RunAction = (action: AsterAction, message?: string) => Promise<AsterState | null>;
export const actionError = (err: unknown) => {
  if (!(err instanceof Error)) return t('操作失败，请重试。', 'Please try again.');
  return err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '').slice(0, 320);
};

export function defaultDue(now = new Date()) {
  const next = new Date(now.getTime() + 60 * 60 * 1000);
  return new Date(next.getTime() - next.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
