import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { readSource, retrieveEvidence, type Source } from './evidence';

describe('authorized evidence', () => {
  let temp: string;
  let root: string;

  beforeEach(() => {
    temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aster-evidence-'));
    root = path.join(temp, 'project');
    fs.mkdirSync(root);
  });
  afterEach(() => fs.rmSync(temp, { recursive: true, force: true }));

  test('uses a normalized relative path, preserves lines and invalidates modified versions', () => {
    fs.mkdirSync(path.join(root, '资料'));
    const file = path.join(root, '资料', '进展.md');
    fs.writeFileSync(file, '\ufeff本周\r\n\r\n搜索\u200b测试通过。\r\n');
    const source = readSource(root, file);
    expect(source.path).toBe('资料/进展.md');
    expect(source.text).toBe('本周\n\n搜索测试通过。\n');
    expect(readSource(root, source.path)).toEqual(source);
    expect(retrieveEvidence([source], '搜索测试', 1)[0]).toMatchObject({
      id: 'E1', start: 3, end: 3, path: source.path, version: source.version,
    });
    fs.writeFileSync(file, '延期');
    expect(readSource(root, file).version).not.toBe(source.version);
  });

  test('rejects traversal, siblings, links, directories and special names', () => {
    const outside = path.join(temp, 'other.txt');
    fs.writeFileSync(outside, 'private');
    fs.mkdirSync(path.join(root, 'fake.md'));
    fs.linkSync(outside, path.join(root, 'linked.txt'));
    fs.symlinkSync(temp, path.join(root, 'redirect'), process.platform === 'win32' ? 'junction' : 'dir');
    for (const item of [outside, '../other.txt', 'fake.md', 'linked.txt', 'redirect/other.txt',
      'file.md:stream.txt', 'NUL.txt', '.env', '.env.md', 'credentials.txt', 'private-key.txt', '.git/notes.md']) {
      expect(() => readSource(root, item)).toThrow();
    }
  });

  test('refuses binary, invalid UTF-8, large files and material containing credential patterns', () => {
    const file = path.join(root, 'notes.txt');
    for (const value of [Buffer.from([1, 0, 3]), Buffer.from([0xff, 0xfe]), Buffer.alloc(512 * 1024 + 1, 65),
      'API_KEY = "example-credential"', 'Authorization: Bearer sample_token_placeholder']) {
      fs.writeFileSync(file, value);
      expect(() => readSource(root, file)).toThrow();
    }
  });
});

describe('project BM25', () => {
  const source: Source = {
    path: 'review.md', version: 'one',
    text: '测试计划\n\n搜索测试通过\n已经合入\n\n尚未发布\n\n项目结论',
  };
  const other: Source = { path: 'app.ts', version: 'two', text: 'function loadReleaseStatus() {}' };

  test('ranks relevant passages, preserves provenance and deduplicates repeated inputs', () => {
    const result = retrieveEvidence([source, other, source], '搜索测试', 2);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      path: 'review.md', id: 'E1', version: 'one', start: 3, end: 4, text: '搜索测试通过\n已经合入',
    });
    expect(result[0].score).toBeGreaterThan(result[1].score);
    expect(result[1].id).toBe('E2');
    expect(retrieveEvidence([source, other], 'release status', 1)[0].path).toBe('app.ts');
    expect(retrieveEvidence([source], '已', 1)).toHaveLength(1);
  });

  test('returns ordered excerpts for browsing and no invented matches for unrelated questions', () => {
    expect(retrieveEvidence([source], '', 1)[0].text).toBe('测试计划');
    expect(retrieveEvidence([source], '无关词', 3)).toEqual([]);
    expect(retrieveEvidence([], '中文', 3)).toEqual([]);
    expect(retrieveEvidence([source], '', 0)).toEqual([]);
    expect(retrieveEvidence([source], '', Number.NaN)).toEqual([]);
  });

  test('keeps long lines bounded and addressable on the original line', () => {
    const long = { ...source, text: 'readme\n' + 'a'.repeat(2400) + ' 命中' };
    const hits = retrieveEvidence([long], '命中', 2);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ start: 2, end: 2 });
    expect(hits[0].text.length).toBeLessThanOrEqual(1100);
  });
});
