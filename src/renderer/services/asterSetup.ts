import { ApiFormat, OpenAIApiMode } from '@shared/providers';

import type { AppConfig } from '../config';

export const ASTER_SETUP_KEY = 'aster_setup_complete';
export const ASTER_MODEL_SETTINGS_EVENT = 'aster:open-model-settings';

export const openModelSettings = () => {
  window.dispatchEvent(new Event(ASTER_MODEL_SETTINGS_EVENT));
};

export interface ModelConnection {
  apiKey: string;
  baseUrl: string;
  model: string;
}

/** Keep secrets out of URLs and require TLS except for loopback test and local servers. */
export function normalizeAsterEndpoint(raw: string): URL | null {
  try {
    const endpoint = new URL(raw.trim());
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
    if (endpoint.protocol !== 'https:' && !(loopback && endpoint.protocol === 'http:')) return null;
    if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash) return null;
    endpoint.pathname = endpoint.pathname.replace(/\/chat\/completions\/*$/i, '');
    return endpoint;
  } catch {
    return null;
  }
}

/** Only create a new custom slot. Do not replace an existing provider after a restore. */
export function buildAsterModelConfig(
  config: AppConfig,
  connection: ModelConnection,
  customKeys: readonly string[],
): Partial<AppConfig> | null {
  const endpoint = normalizeAsterEndpoint(connection.baseUrl);
  const apiKey = connection.apiKey.trim();
  const id = connection.model.trim();
  const key = customKeys.find(candidate => !config.providers?.[candidate]);
  if (!endpoint || !apiKey || !id || !key) return null;
  const baseUrl = endpoint.href.replace(/\/+$/, '');
  const model = { id, name: id };
  return {
    api: { key: apiKey, baseUrl },
    model: { ...config.model, defaultModel: id, defaultModelProvider: key },
    providers: {
      ...config.providers,
      [key]: {
        enabled: true,
        apiKey,
        baseUrl,
        displayName: endpoint.host,
        apiFormat: ApiFormat.OpenAI,
        openaiApiMode: OpenAIApiMode.ChatCompletions,
        models: [model],
      },
    },
    usageAnalyticsEnabled: false,
  };
}
