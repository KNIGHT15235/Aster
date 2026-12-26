import { safeStorage } from 'electron';

const CREDENTIAL_PREFIX = 'aster:safe:';
const CREDENTIAL_V1 = CREDENTIAL_PREFIX + 'v1:';
const PROVIDER_SECRETS = ['apiKey', 'oauthAccessToken', 'oauthRefreshToken'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Config has two copies of the selected API key. Only transform the documented
// credential fields so raw SQLite readers can still inspect language and model IDs.
function mapCredentials(value: unknown, transform: (credential: string) => string): void {
  if (!isRecord(value)) return;
  const visit = (record: unknown, key: string) => {
    if (!isRecord(record)) return;
    const secret = record[key];
    if (secret == null || secret === '') return;
    if (typeof secret !== 'string') throw new Error('Invalid model credential.');
    record[key] = transform(secret);
  };
  visit(value.api, 'key');
  if (isRecord(value.providers)) {
    for (const provider of Object.values(value.providers)) {
      for (const key of PROVIDER_SECRETS) visit(provider, key);
    }
  }
}

function secureStorageAvailable(): boolean {
  return safeStorage.isEncryptionAvailable()
    && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text');
}

/** Only accepts logical config from the application, never pre-encrypted renderer input. */
export function serializeAppConfig(value: unknown): string {
  try {
    const stored = structuredClone(value);
    mapCredentials(stored, secret => {
      if (!secureStorageAvailable()) throw new Error();
      return CREDENTIAL_V1 + safeStorage.encryptString(secret).toString('base64');
    });
    return JSON.stringify(stored);
  } catch {
    // Native errors may contain credential material. Never log them or fall back to plaintext.
    throw new Error('Could not protect model credentials. Check system credential storage and retry.');
  }
}

/** A locked keyring must not hide unrelated preferences or turn ciphertext into a model key. */
export function readAppConfig(raw: string): { value: unknown; locked: boolean; hasPlaintext: boolean } {
  let locked = false;
  let hasPlaintext = false;
  try {
    const value: unknown = JSON.parse(raw);
    mapCredentials(value, secret => {
      if (!secret.startsWith(CREDENTIAL_PREFIX)) {
        hasPlaintext = true;
        return secret;
      }
      try {
        if (!secret.startsWith(CREDENTIAL_V1) || !secureStorageAvailable()) throw new Error();
        return safeStorage.decryptString(Buffer.from(secret.slice(CREDENTIAL_V1.length), 'base64'));
      } catch {
        locked = true;
        return '';
      }
    });
    return { value, locked, hasPlaintext };
  } catch {
    throw new Error('Could not read stored app configuration.');
  }
}
