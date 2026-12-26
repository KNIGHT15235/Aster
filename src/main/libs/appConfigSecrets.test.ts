import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { SqliteStore } from '../sqliteStore';
import { APP_CONFIG_KEY } from './browserDisplayModeMigration';

const keyring = vi.hoisted(() => {
  const secrets = new Map<string, string>();
  return {
    secrets,
    available: true,
    failEncryption: false,
    isEncryptionAvailable: (): boolean => keyring.available,
    getSelectedStorageBackend: () => 'test',
    encryptString(secret: string): Buffer {
      if (keyring.failEncryption) throw new Error('Native failure: ' + secret);
      const id = String(secrets.size + 1);
      secrets.set(id, secret);
      return Buffer.from(id);
    },
    decryptString(bytes: Buffer): string {
      const secret = secrets.get(bytes.toString());
      if (!secret) throw new Error('Unrecognized ciphertext');
      return secret;
    },
  };
});

vi.mock('electron', () => ({ app: { getAppPath: () => process.cwd() }, safeStorage: keyring }));

function config() {
  return {
    language: 'zh',
    api: { key: 'primary-test-key', baseUrl: 'https://example.test' },
    providers: {
      selected: { apiKey: 'primary-test-key', enabled: true },
      custom: { apiKey: 'custom-test-key', enabled: false },
      oauth: { apiKey: '', oauthAccessToken: 'test-access', oauthRefreshToken: 'test-refresh' },
    },
  };
}

describe('Aster app_config credentials', () => {
  let directory: string;
  let store: SqliteStore;
  const readRaw = () => (store.getDatabase().prepare('SELECT value FROM kv WHERE key = ?')
    .get(APP_CONFIG_KEY) as { value: string } | undefined)?.value;

  beforeEach(async () => {
    keyring.available = true;
    keyring.failEncryption = false;
    keyring.secrets.clear();
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'aster-secrets-'));
    store = await SqliteStore.create(directory);
  });

  afterEach(() => {
    store.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  test('protects both key copies, disabled providers and OAuth tokens, preserving logical values', async () => {
    const changed = vi.fn();
    store.onDidChange(APP_CONFIG_KEY, changed);
    const initial = config();
    store.set(APP_CONFIG_KEY, initial);
    const raw = readRaw()!;
    for (const secret of ['primary-test-key', 'custom-test-key', 'test-access', 'test-refresh']) {
      expect(raw).not.toContain(secret);
    }
    expect(JSON.parse(raw).language).toBe('zh');
    expect(initial).toEqual(config());
    expect(changed).toHaveBeenCalledWith(config(), undefined);
    store.close();
    store = await SqliteStore.create(directory);
    expect(store.get(APP_CONFIG_KEY)).toEqual(config());
    const cleared = config();
    cleared.providers.custom.apiKey = '';
    store.set(APP_CONFIG_KEY, cleared);
    expect(store.get(APP_CONFIG_KEY)).toEqual(cleared);
  });

  test('keeps preferences readable and rejects writes when the original credentials are locked', () => {
    store.set(APP_CONFIG_KEY, config());
    const before = readRaw();
    keyring.available = false;
    const view = store.get<ReturnType<typeof config>>(APP_CONFIG_KEY)!;
    expect(view.language).toBe('zh');
    expect(view.api.key).toBe('');
    expect(view.providers.custom.apiKey).toBe('');
    expect(() => store.set(APP_CONFIG_KEY, { ...view, language: 'en' })).toThrow(/locked/);
    expect(readRaw()).toBe(before);
    store.set('test_other_setting', true);
    expect(store.get('test_other_setting')).toBe(true);
    keyring.available = true;
    expect(store.get(APP_CONFIG_KEY)).toEqual(config());
  });

  test('never falls back to plaintext and never propagates a native error containing the key', () => {
    keyring.available = false;
    store.set(APP_CONFIG_KEY, { language: 'en', api: { key: '' } });
    const before = readRaw();
    expect(() => store.set(APP_CONFIG_KEY, config())).toThrow(/protect model credentials/);
    keyring.available = true;
    keyring.failEncryption = true;
    expect(() => store.set(APP_CONFIG_KEY, config())).toThrow(/^Could not protect model credentials\. Check system credential storage and retry\.$/);
    expect(readRaw()).toBe(before);
  });

  test('migrates a legacy plaintext row at startup without exposing ciphertext to callers', async () => {
    store.getDatabase().prepare('INSERT OR REPLACE INTO kv(key, value, updated_at) VALUES (?, ?, ?)')
      .run(APP_CONFIG_KEY, JSON.stringify(config()), Date.now());
    store.close();
    store = await SqliteStore.create(directory);
    expect(readRaw()).not.toContain('primary-test-key');
    expect(store.get(APP_CONFIG_KEY)).toEqual(config());
    keyring.secrets.clear();
    expect(() => store.set(APP_CONFIG_KEY, { language: 'en' })).toThrow(/locked/);
  });
});
