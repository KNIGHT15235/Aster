import type { AsterAction, AsterState } from '@shared/aster';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';

import { Memory, Planner } from './Planner';
import { Review } from './Review';
import { actionError, defaultDue, fileName } from './workspace';

vi.mock('../../services/i18n', () => ({ i18nService: { getLanguage: () => 'zh' } }));

const state: AsterState = {
  activeId: 'local-1',
  model: 'test-provider',
  quiet: { enabled: false, start: '23:00', end: '08:00' },
  reminders: [
    { id: 'a', title: 'Follow up', dueAt: 100, status: 'pending', repeat: 'once', projectId: 'local-1' },
    { id: 'b', title: 'Private other project task', dueAt: 100, status: 'pending', repeat: 'weekly', projectId: 'local-2' },
  ],
  projects: [{
    id: 'local-1', name: 'Test', root: 'C:/test',
    sources: [{ path: 'note.md', version: 'abc', changed: true, missing: false }],
    reports: [{
      id: 'draft1', createdAt: 100, engine: 'local', status: 'draft',
      body: 'Tested [E1] <script>window.bad()</script>', openItems: ['Check release'],
      evidence: [{ id: 'E1', text: 'Tests passed.', start: 2, end: 4, stale: true, version: 'abc', path: 'note.md' }],
    }],
    notes: [{ id: 'fact', source: 'team notes', text: 'Release gate' }],
    schedule: { enabled: false, weekday: 5, time: '15:00' },
  }],
};
const props = { project: state.projects[0], run: async (_action: AsterAction) => state };

describe('Aster workspace', () => {
  test('offers an editable draft, escapes supplied markup and flags stale original evidence', () => {
    const html = renderToStaticMarkup(createElement(Review, { ...props, model: state.model, attach: () => {} }));
    expect(html).toContain('aster-edit');
    expect(html).toContain('aster-confirm');
    expect(html).toContain('aster-evidence');
    expect(html).toContain('Tests passed.');
    expect(html).toContain('L2–4');
    expect(html).toContain('来源发生变化');
    expect(html).toContain('Check release');
    expect(html).not.toContain('<script>');
  });

  test('renders only authorized project reminders and confirmed notes', () => {
    const html = renderToStaticMarkup(createElement(Planner, { ...props, state }));
    expect(html).toContain('Follow up');
    expect(html).not.toContain('Private other');
    expect(html).toContain('aster-schedule');
    expect(html).toContain('aster-quiet');
    const notes = renderToStaticMarkup(createElement(Memory, props));
    expect(notes).toContain('Release gate');
    expect(notes).toContain('team notes');
  });

  test('honors local clock input, platform path separators and a concise error message', () => {
    expect(defaultDue(new Date(2026, 0, 1, 23, 12))).toBe('2026-01-02T00:12');
    expect(fileName('C:\\notes\\test.md')).toBe('test.md');
    expect(fileName('a/foo.ts')).toBe('foo.ts');
    expect(actionError(new Error("Error invoking remote method 'aster:workspace': Error: no source"))).toBe('no source');
  });
});
