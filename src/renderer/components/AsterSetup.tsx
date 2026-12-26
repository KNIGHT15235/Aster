import { useEffect, useRef, useState } from 'react';

import { applyAppConfigToStore } from '../services/appConfigModels';
import { buildAsterModelConfig, normalizeAsterEndpoint } from '../services/asterSetup';
import { configService } from '../services/config';
import { i18nService } from '../services/i18n';
import { CUSTOM_PROVIDER_KEYS } from './settings/modelProviderUtils';

const presets = [
  { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-flash' },
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4.1-mini' },
];

const t = (key: string) => i18nService.t(key);
const inputClass = 'mt-1.5 block w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15';

export default function AsterSetup({ onComplete }: { onComplete: () => Promise<void> }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [baseUrl, setBaseUrl] = useState(presets[0].baseUrl);
  const [model, setModel] = useState(presets[0].model);
  const [apiKey, setApiKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [configured, setConfigured] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const complete = async (skip: boolean) => {
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      if (!skip && !configured) {
        if (!normalizeAsterEndpoint(baseUrl)) {
          setError(t('asterEndpointError'));
          return;
        }
        const config = buildAsterModelConfig(configService.getConfig(), { baseUrl, model, apiKey }, CUSTOM_PROVIDER_KEYS);
        if (!config) {
          setError(t('asterSetupInvalid'));
          return;
        }
        await configService.updateConfig(config);
        applyAppConfigToStore();
        setConfigured(true);
        setApiKey('');
      }
      await onComplete();
    } catch {
      // Do not log an IPC exception or echo its message. It could include request credentials.
      setError(t('failedToSaveSettings'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby="aster-setup-title"
      onCancel={event => { event.preventDefault(); void complete(true); }}
      className="m-auto max-h-[90vh] w-[460px] max-w-[92vw] overflow-y-auto rounded-3xl border border-border bg-surface p-0 text-foreground shadow-2xl backdrop:bg-black/30 backdrop:backdrop-blur-sm"
    >
      <form className="p-7" autoComplete="off" onSubmit={event => { event.preventDefault(); void complete(false); }}>
        <div className="mb-4 flex items-center gap-2.5 text-lg font-semibold">
          <img src="logo.png" alt="" className="h-8 w-8" />Aster
        </div>
        <h1 id="aster-setup-title" className="text-[23px] font-semibold tracking-tight">{t('asterSetupTitle')}</h1>
        <p className="mt-1 text-sm leading-6 text-secondary">{t('asterSetupIntro')}</p>
        <fieldset className="mt-5 space-y-3.5" disabled={saving || configured}>
          <div className="flex items-center gap-2">
            {presets.map(preset => (
              <button
                key={preset.name}
                type="button"
                aria-pressed={baseUrl === preset.baseUrl}
                onClick={() => {
                  if (baseUrl !== preset.baseUrl) setApiKey('');
                  setBaseUrl(preset.baseUrl);
                  setModel(preset.model);
                  setError('');
                }}
                className="rounded-full border border-border px-3 py-1 text-xs font-medium text-secondary hover:text-foreground aria-pressed:border-primary aria-pressed:text-primary"
              >
                {preset.name}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={!presets.some(preset => baseUrl === preset.baseUrl)}
              className="rounded-full border border-border px-3 py-1 text-xs font-medium text-secondary hover:text-foreground aria-pressed:border-primary aria-pressed:text-primary"
              onClick={() => {
                setBaseUrl('');
                setModel('');
                setApiKey('');
                setError('');
                ref.current?.querySelector<HTMLInputElement>('#aster-base-url')?.focus();
              }}
            >
              {t('asterCustom')}
            </button>
          </div>
          <label htmlFor="aster-base-url" className="block text-sm font-medium">
            {t('asterEndpoint')}
            <input
              required id="aster-base-url" type="url" value={baseUrl} placeholder="https://example.com/v1"
              spellCheck={false} autoComplete="off" className={inputClass}
              onChange={event => {
                setApiKey('');
                setBaseUrl(event.target.value);
              }}
            />
          </label>
          <label htmlFor="aster-model" className="block text-sm font-medium">
            {t('asterModelId')}
            <input
              required id="aster-model" type="text" value={model} spellCheck={false} className={inputClass}
              onChange={event => setModel(event.target.value)}
            />
          </label>
          <label htmlFor="aster-api-key" className="block text-sm font-medium">
            API Key
            <input
              required id="aster-api-key" type="password" value={apiKey} autoComplete="new-password"
              className={inputClass} placeholder={t('asterKeyHint')} spellCheck={false}
              onChange={event => setApiKey(event.target.value)}
            />
          </label>
        </fieldset>
        <p className="mt-3 text-xs leading-5 text-secondary">{t('asterSetupPrivacy')}</p>
        {error && <p role="alert" className="mt-2 text-sm text-red-500">{error}</p>}
        <div className="mt-5 flex items-center justify-between">
          <button id="aster-skip" type="button" disabled={saving} onClick={() => void complete(true)} className="text-sm text-secondary hover:text-foreground">
            {t('asterSetupLater')}
          </button>
          <button id="aster-save" type="submit" disabled={saving} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {t(saving ? 'loading' : 'asterSetupSave')}
          </button>
        </div>
      </form>
    </dialog>
  );
}
