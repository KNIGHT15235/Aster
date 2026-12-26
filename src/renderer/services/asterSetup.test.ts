import { describe, expect, test } from 'vitest';

import { defaultConfig } from '../config';
import { buildAsterModelConfig, normalizeAsterEndpoint } from './asterSetup';

const keys = ['custom_0', 'custom_1'];
const connection = { baseUrl: ' http://127.0.0.1:8888/v1/chat/completions/ ', model: ' aster-test ', apiKey: ' test-only ' };

describe('Aster setup', () => {
  test('adds a Chat Completions provider and sets it as the default', () => {
    const update = buildAsterModelConfig(defaultConfig, connection, keys);
    expect(update?.api).toEqual({ baseUrl: 'http://127.0.0.1:8888/v1', key: 'test-only' });
    expect(update?.providers?.custom_0).toMatchObject({
      apiFormat: 'openai', enabled: true, apiKey: 'test-only',
      models: [{ id: 'aster-test', name: 'aster-test' }],
    });
    expect(update?.model?.defaultModel).toBe('aster-test');
    expect(update?.model?.defaultModelProvider).toBe('custom_0');
    expect(update?.usageAnalyticsEnabled).toBe(false);
  });

  test('never overwrites restored credentials or a configured custom slot', () => {
    const old = buildAsterModelConfig(defaultConfig, connection, keys);
    const existing = { ...defaultConfig, ...old };
    const update = buildAsterModelConfig(existing, { ...connection, apiKey: 'second-test' }, keys);
    expect(update?.providers?.custom_0.apiKey).toBe('test-only');
    expect(update?.providers?.custom_1.apiKey).toBe('second-test');
    expect(buildAsterModelConfig(existing, connection, ['custom_0'])).toBeNull();
  });

  test.each(['http://example.com', 'file:///a', 'https://a:b@example.com', 'https://example.com/?key=value', ''])(
    'rejects invalid or insecure endpoints (%s)', value => expect(normalizeAsterEndpoint(value)).toBeNull(),
  );

  test('allows HTTPS and local development servers', () => {
    expect(normalizeAsterEndpoint('https://api.example.org/v1')?.host).toBe('api.example.org');
    expect(normalizeAsterEndpoint('http://localhost:5432/v1')?.port).toBe('5432');
    expect(normalizeAsterEndpoint('http://[::1]:8080/v1')?.port).toBe('8080');
  });
});
