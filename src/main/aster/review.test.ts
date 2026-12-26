import { afterEach, describe, expect, test, vi } from 'vitest';

import type { AsterReport } from '../../shared/aster';
import type { Evidence } from './evidence';
import { localReview, modelReview, reviewConnection, reviewContext, type ReviewInput, validateReview } from './review';

const evidence: Evidence[] = [{
  id: 'E1', text: '搜索测试通过', path: 'private/notes.md', version: 'snapshot-v1', start: 2, end: 2, score: 1,
}];
const previous: AsterReport = {
  id: 'prior', createdAt: 0, body: '设计已完成 [E7]', openItems: ['核实上线时间'],
  status: 'confirmed', engine: 'fixture', file: 'private/export.md', evidence: [],
};
const input: ReviewInput = {
  evidence, notes: [{ id: 'n1', text: '保留未确认事项', source: 'private/prefs.md' }], query: '有什么变化？', previous,
};
const connection = { model: 'fixture', endpoint: 'https://offline.invalid/v1/chat/completions', key: 'fake-test-value' };
const completion = {
  claims: [{ text: '搜索测试通过', refs: ['E1'] }], uncertain: ['是否已上线？'], openItems: ['查验发布记录'],
};

function settings(baseUrl: string) {
  return {
    model: { defaultModelProvider: 'mock', defaultModel: ' fixture ' },
    providers: { mock: { enabled: true, baseUrl, apiKey: connection.key, apiFormat: 'openai-compatible' } },
  };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('review provider selection', () => {
  test('normalizes compatible base URLs and permits plain HTTP only on loopback', () => {
    expect(reviewConnection(settings('https://offline.invalid/v1/'))).toEqual(connection);
    expect(reviewConnection(settings(connection.endpoint + '/'))).toEqual(connection);
    expect(reviewConnection(settings('http://127.0.0.1:7070/v1'))?.endpoint)
      .toBe('http://127.0.0.1:7070/v1/chat/completions');
    for (const address of ['http://offline.invalid', 'https://offline.invalid/?p=v',
      'https://name:pw@offline.invalid', 'https://offline.invalid/#fragment', 'file:///tmp/settings']) {
      expect(reviewConnection(settings(address))).toBeUndefined();
    }
  });

  test('incomplete or malformed settings leave local review available', () => {
    expect(reviewConnection()).toBeUndefined();
    const disabled = settings(connection.endpoint);
    disabled.providers.mock.enabled = false;
    expect(reviewConnection(disabled)).toBeUndefined();
    expect(reviewConnection(settings('not a URL'))).toBeUndefined();
  });
});

describe('project review context', () => {
  test('only inherits confirmed work and uses a new set of citation IDs each period', () => {
    const context = reviewContext(input);
    expect(context.previous?.pending).toEqual(previous.openItems);
    expect(context.previous?.summary).toContain('设计已完成');
    expect(context.previous?.summary).not.toContain('[E7]');
    expect(context.preferences).toEqual(['保留未确认事项']);
    expect(context.sources).toEqual([{ id: 'E1', text: '搜索测试通过' }]);
    expect(JSON.stringify(context)).not.toContain('private/');
    const draft: ReviewInput = { ...input, previous: { ...previous, status: 'draft' } };
    expect(reviewContext(draft).previous).toBeUndefined();
    expect(localReview(draft).openItems).toEqual([]);
    const excerpt = localReview(input);
    expect(excerpt.body).toContain('搜索测试通过 [E1]');
    expect(excerpt.body).toContain('核实上线时间');
    expect(excerpt.openItems).toEqual(previous.openItems);
  });

  test('rejects uncited claims and foreign IDs even when another claim is valid', () => {
    for (const refs of [undefined, [], ['E7'], ['E1', 'E7'], [1]]) {
      const claims = [...completion.claims, { text: '已上线', refs }];
      expect(() => validateReview(JSON.stringify({ claims }), evidence)).toThrow();
    }
    expect(() => validateReview('{"claims":[]}', evidence)).toThrow();
    const validated = validateReview('```json\n' + JSON.stringify(completion) + '\n```', evidence);
    expect(validated.body).toContain('搜索测试通过 [E1]');
    expect(validated.body).toContain('是否已上线？');
    expect(validated.openItems).toEqual(['查验发布记录']);
  });

  test('the transport receives only selected evidence and no local paths or keys in the prompt', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(completion) } }] }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const result = await modelReview(input, connection);
    expect(result.openItems).toEqual(completion.openItems);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(connection.endpoint);
    expect(options.redirect).toBe('error');
    expect(options.headers.authorization).toBe('Bearer ' + connection.key);
    expect(options.body).not.toContain(connection.key);
    expect(options.body).not.toContain('private/');
    const payload = JSON.parse(options.body);
    expect(JSON.parse(payload.messages[1].content)).toEqual(reviewContext(input));
  });

  test('HTTP failure, connection errors and malformed output fail without echoing provider secrets', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 401 })
      .mockRejectedValueOnce(new Error(connection.key))
      .mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { content: 'invalid' } }] }) }));
    await expect(modelReview(input, connection)).rejects.toThrow('401');
    await expect(modelReview(input, connection)).rejects.not.toThrow(connection.key);
    await expect(modelReview(input, connection)).rejects.toThrow(/JSON/);
  });
});
