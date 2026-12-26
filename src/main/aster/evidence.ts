import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { TextDecoder } from 'node:util';

export interface Source {
  path: string;
  version: string;
  text: string;
}

export interface Evidence extends Source {
  id: string;
  start: number;
  end: number;
  score: number;
}

const MAX_BYTES = 512 * 1024;
const MAX_CHUNK = 1100;
const MAX_LINES = 28;
const MAX_RESULTS = 40;
const ALLOWED_EXTENSIONS = new Set([
  '.md', '.mdx', '.markdown', '.txt', '.csv', '.rst',
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.go', '.java',
  '.rs', '.vue', '.css', '.sql', '.c', '.cpp', '.h', '.hpp',
]);
const SENSITIVE_NAME = /(?:^|[._ -])(?:\.?env|credentials?|secrets?|passwd|passwords?|tokens?|private[-_ ]?keys?|api[-_ ]?keys?|id_rsa|id_ed25519|keys?|keychain|cookies?|auth|oauth)(?:[._ -]|$)|密码|密钥|令牌|凭据/i;
const SECRET = /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-[a-z0-9_-]{12,}|gh[pousr]_[a-z0-9]{20,}|github_pat_[a-z0-9_]{20,}|AKIA[A-Z0-9]{16})|\b(?:bearer|basic)\s+[a-z0-9._+\/=-]{12,}|(?:api[-_ ]?key|access[-_ ]?token|refresh[-_ ]?token|password|passwd|client[-_ ]?secret|private[-_ ]?key|secret|密码|密钥|令牌)\s*["']?\s*[:=]\s*["']?[^"'\s,;}{]{3,}/i;
const UNSAFE_COMPONENT = /[<>:"|?*]|\p{Cc}|[. ]$|^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/uim;

function assertRelativeFile(relative: string): void {
  if (!relative || path.isAbsolute(relative)
      || relative.split(/[\\/]/).some(part => !part || part.startsWith('.') || UNSAFE_COMPONENT.test(part)
        || SENSITIVE_NAME.test(part.normalize('NFKC')))
      || !ALLOWED_EXTENSIONS.has(path.extname(relative).toLowerCase())) {
    throw new Error('Select a supported, non-sensitive text file inside this project.');
  }
}

function cleanText(text: string): string {
  if (/\p{Cc}/u.test(text.replace(/[\t\r\n]/g, ''))) throw new Error('Binary files are not supported.');
  // Keep line numbers stable. Strip only formatting controls that can disguise links or keywords.
  const clean = text.replace(/\r\n?/g, '\n').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '');
  if (SECRET.test(clean.normalize('NFKC'))) throw new Error('Possible credentials detected. Remove them before importing.');
  return clean;
}

function sameFile(a: fs.Stats, b: fs.Stats): boolean {
  return a.dev === b.dev && a.ino === b.ino && b.nlink === 1 && b.isFile()
    && a.size === b.size && a.mtimeMs === b.mtimeMs && a.ctimeMs === b.ctimeMs;
}

/** Read exactly one authorized local file. Never enumerate directories or invoke a process. */
export function readSource(root: string, file: string): Source {
  if (!path.isAbsolute(root) || !file || /^[\\/]{2}/.test(root) || /^[\\/]{2}/.test(file)
    || file.split(/[\\/]/).includes('..')) {
    throw new Error('Invalid project or source path.');
  }
  const base = path.resolve(root);
  const requested = path.resolve(base, file);
  const relative = path.relative(base, requested);
  assertRelativeFile(relative);

  const rootStat = fs.lstatSync(base);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error('Choose a local project directory.');
  const realRoot = fs.realpathSync.native(base);
  let current = realRoot;
  for (const component of relative.split(path.sep)) {
    current = path.join(current, component);
    if (fs.lstatSync(current).isSymbolicLink()) throw new Error('Source links are not allowed.');
  }
  const target = fs.realpathSync.native(current);
  const canonical = path.relative(realRoot, target);
  assertRelativeFile(canonical);
  const before = fs.lstatSync(target);
  if (!before.isFile() || before.nlink !== 1 || before.size > MAX_BYTES) {
    throw new Error('Select one regular text file of at most 512 KiB.');
  }

  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0);
  const fd = fs.openSync(target, flags);
  try {
    if (!sameFile(before, fs.fstatSync(fd))) throw new Error('The source changed. Select it again.');
    const bytes = Buffer.alloc(before.size);
    let offset = 0;
    while (offset < bytes.length) {
      const count = fs.readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (!count) break;
      offset += count;
    }
    if (offset !== bytes.length || !sameFile(before, fs.fstatSync(fd))
      || fs.realpathSync.native(current) !== target || !sameFile(before, fs.lstatSync(target))) {
      throw new Error('The source changed during import. Retry.');
    }
    const text = cleanText(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    return {
      path: canonical.split(path.sep).join('/'),
      version: createHash('sha256').update(bytes).digest('hex'),
      text,
    };
  } finally {
    fs.closeSync(fd);
  }
}

type Passage = Omit<Evidence, 'id' | 'score'>;

function* passages(source: Source): Generator<Passage> {
  const lines = source.text.split('\n');
  let start = 1;
  let buffer = '';
  const excerpt = (end: number, text: string): Passage => ({
    path: source.path, version: source.version, start, end, text,
  });

  for (const [index, line] of lines.entries()) {
    const number = index + 1;
    if (buffer && (line.trim() === '' || /^#{1,6}\s/.test(line)
      || number - start >= MAX_LINES || buffer.length + line.length + 1 > MAX_CHUNK)) {
      yield excerpt(number - 1, buffer);
      buffer = '';
    }
    if (!line.trim()) continue;
    if (!buffer) start = number;
    if (line.length > MAX_CHUNK) {
      // Do not split UTF-16 surrogate pairs in minified text or long CSV rows.
      for (let offset = 0; offset < line.length;) {
        let next = offset + MAX_CHUNK;
        const last = line.charCodeAt(next - 1);
        if (last >= 0xd800 && last <= 0xdbff) next--;
        yield excerpt(number, line.slice(offset, next));
        offset = next;
      }
      continue;
    }
    buffer = buffer ? buffer + '\n' + line : line;
  }
  if (buffer) yield excerpt(lines.length, buffer);
}

// Han uni/bigrams work with unsegmented Chinese. English identifiers split at
// punctuation and camel-case boundaries, with the same processing for a query.
function* terms(text: string): Generator<string> {
  const normalized = text.normalize('NFKC').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  for (const match of normalized.matchAll(/\p{Script=Han}+|[\p{Script=Latin}\p{N}]+/gu)) {
    const word = match[0];
    if (!/^\p{Script=Han}/u.test(word)) {
      yield word;
      continue;
    }
    let prior = '';
    for (const char of word) {
      if (prior) yield prior + char;
      if (!'的了是和与及在对把将我请帮这那有'.includes(char)) yield char;
      prior = char;
    }
  }
}

/** Corpus-local BM25. No corpus, files, or embeddings survive the request. */
export function retrieveEvidence(sources: Source[], query: string, limit: number): Evidence[] {
  if (!Number.isFinite(limit) || limit < 1) return [];
  const count = Math.min(MAX_RESULTS, Math.floor(limit));
  const wanted = new Set(terms(query.slice(0, 2048)));
  const browse = !query.trim();
  if (!browse && !wanted.size) return [];
  const initial: Evidence[] = [];
  const seen = new Set<string>();
  const frequency = new Map<string, number>();
  const candidates: Array<{ passage: Passage; hits: Map<string, number>; length: number }> = [];
  let totalTerms = 0;
  let documents = 0;

  for (const source of sources) {
    const key = JSON.stringify([source.path, source.version]);
    if (seen.has(key)) continue;
    seen.add(key);
    for (const passage of passages(source)) {
      if (browse) {
        initial.push({ id: 'E' + (initial.length + 1), ...passage, score: 0 });
        if (initial.length === count) return initial;
        continue;
      }
      const hits = new Map<string, number>();
      let length = 0;
      for (const term of terms(passage.text)) {
        length++;
        if (wanted.has(term)) hits.set(term, (hits.get(term) ?? 0) + 1);
      }
      documents++;
      totalTerms += length;
      if (!hits.size) continue;
      for (const term of hits.keys()) frequency.set(term, (frequency.get(term) ?? 0) + 1);
      candidates.push({ passage, hits, length });
    }
  }

  if (browse || !candidates.length) return initial;
  const meanLength = totalTerms / documents;
  const k1 = 1.2;
  const b = 0.75;
  return candidates.map(({ passage, hits, length }) => {
    let score = 0;
    const normalization = k1 * (1 - b + b * length / meanLength);
    for (const [term, tf] of hits) {
      const df = frequency.get(term) ?? 0;
      const idf = Math.log1p((documents - df + 0.5) / (df + 0.5));
      score += idf * (tf * (k1 + 1)) / (tf + normalization);
    }
    return { ...passage, score };
  }).sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map((item, index) => ({ id: 'E' + (index + 1), ...item }));
}
