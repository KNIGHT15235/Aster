import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import type { AsterAction, AsterReport, AsterState } from '../../shared/aster';
import { localReview, type ReviewInput } from './review';
import { createWorkspace, latestWeeklySlot, type WorkspacePorts } from './workspace';

const friday = (day: number, hour: number, minute = 0) => new Date(2026, 0, day, hour, minute).getTime();
const active = (state: AsterState) => state.projects.find(p => p.id === state.activeId)!;
const first = (state: AsterState) => active(state).reports[0];
const schedule = { type: 'schedule', enabled: true, weekday: 5, time: '17:00' } as const;

describe('Aster project review', () => {
  let dataDir: string;
  let db: Database.Database;
  let folder: string;
  let sources: string[];
  let now: number;
  let endpoint: string;
  let model: string;
  let service: ReturnType<typeof createWorkspace>;
  const notify = vi.fn();
  const open = vi.fn(async () => {});
  const generate = vi.fn(async (input: ReviewInput) => localReview(input));

  function restart() {
    if (db?.open) db.close();
    db = new Database(path.join(dataDir, 'aster.sqlite'));
    const ports: WorkspacePorts = {
      directory: async () => folder,
      files: async () => sources,
      now: () => now,
      connection: () => ({ model, endpoint, key: 'fake-only' }),
      notify, open, generate,
    };
    service = createWorkspace(db, dataDir, ports);
  }

  function dispatch(action: AsterAction) {
    return service.dispatch(action);
  }

  async function project(name = 'first', body = '已完成搜索测试') {
    folder = path.join(dataDir, name, 'repo');
    fs.mkdirSync(folder, { recursive: true });
    sources = [path.join(folder, 'notes.md')];
    fs.writeFileSync(sources[0], body);
    await dispatch({ type: 'create' });
    return active(await dispatch({ type: 'attach' }));
  }

  async function draft(local = true) {
    return first(await dispatch({ type: 'generate', local, query: '' }));
  }

  async function confirm(report: AsterReport, openItems: string[] = []) {
    return first(await dispatch({ type: 'confirm', id: report.id, body: report.body, openItems }));
  }

  beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aster-workspace-'));
    now = friday(2, 16, 55);
    model = 'test-model';
    endpoint = 'https://local-test.invalid/v1/chat/completions';
    notify.mockReset();
    open.mockReset();
    generate.mockReset();
    vi.stubGlobal('fetch', vi.fn(() => { throw new Error('No live network allowed'); }));
    restart();
  });

  afterEach(() => {
    if (db?.open) db.close();
    vi.unstubAllGlobals();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  test('two confirmed periods survive a disk reopen and ignore intervening drafts', async () => {
    const p = await project();
    await dispatch({ type: 'note', text: '展开每个缩写', source: '手动设置' });
    const prior = await confirm(await draft(), ['核实上线时间']);
    const bytes = fs.readFileSync(prior.file!);
    expect(prior.file).toBe(path.join(dataDir, 'reviews', p.id, prior.id + '.md'));
    expect(bytes.toString()).toContain('[E1] notes.md');
    restart();
    now = friday(9, 16);
    fs.writeFileSync(sources[0], '已发布正式版本');
    const ignored = await draft();
    const current = await draft(false);
    expect(current.previousId).toBe(prior.id);
    expect(current.previousId).not.toBe(ignored.id);
    expect(current.openItems).toEqual(['核实上线时间']);
    expect(current.body).toContain('展开每个缩写');
    expect(generate.mock.calls[0][0].previous?.id).toBe(prior.id);
    expect(await confirm(current, [])).toMatchObject({ status: 'confirmed', openItems: [] });
    restart();
    const reloaded = active(await dispatch({ type: 'state' }));
    expect(reloaded.id).toBe(p.id);
    expect(reloaded.reports[0].previousId).toBe(prior.id);
    expect(reloaded.reports[2].evidence[0].stale).toBe(true);
    expect((await draft()).openItems).toEqual([]);
    expect(fs.readFileSync(prior.file!)).toEqual(bytes);
    expect(fs.readFileSync(sources[0], 'utf8')).toBe('已发布正式版本');
    expect(fetch).not.toHaveBeenCalled();
  });

  test('rejects stale references, missing files, unknown citations and superseded drafts', async () => {
    await project();
    const old = await draft();
    fs.writeFileSync(sources[0], '发布计划已延期');
    await expect(confirm(old)).rejects.toThrow();
    const refreshed = active(await dispatch({ type: 'refresh' }));
    expect(refreshed.reports[0].evidence[0].stale).toBe(true);
    const updated = await draft();
    await expect(confirm(old)).rejects.toThrow();
    await expect(confirm({ ...updated, body: '上周已发布 [E200]' })).rejects.toThrow();
    fs.unlinkSync(sources[0]);
    expect(active(await dispatch({ type: 'refresh' })).sources[0].missing).toBe(true);
    await expect(confirm(updated)).rejects.toThrow();
    await expect(draft(false)).rejects.toThrow();
    expect(generate).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(dataDir, 'reviews'))).toBe(false);
  });

  test('separate same-named projects keep notes, file identities and report actions apart', async () => {
    const a = await project('one', '项目甲的进展');
    await dispatch({ type: 'note', text: '项目甲的偏好', source: '已确认' });
    const reportA = await confirm(await draft(), ['甲的待办']);
    const otherFile = sources[0];
    const b = await project('two', '项目乙的进展');
    expect(a.name).toBe(b.name);
    expect(a.id).not.toBe(b.id);
    sources = [otherFile];
    await expect(dispatch({ type: 'attach' })).rejects.toThrow();
    await expect(dispatch({ type: 'open', id: reportA.id })).rejects.toThrow();
    const reportB = await draft(false);
    expect(reportB.body).toContain('项目乙');
    expect(reportB.body).not.toContain('项目甲');
    expect(reportB.previousId).toBeUndefined();
    expect(reportB.openItems).toEqual([]);
    expect(generate.mock.calls[0][0].notes).toEqual([]);
    await dispatch({ type: 'select', id: a.id });
    await dispatch({ type: 'open', id: reportA.id });
    expect(open).toHaveBeenCalledExactlyOnceWith(reportA.file);
  });

  test('a pre-existing export is never overwritten, including after an interrupted save', async () => {
    const p = await project();
    const item = await draft();
    const target = path.join(dataDir, 'reviews', p.id, item.id + '.md');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, 'user edit');
    await expect(confirm(item)).rejects.toThrow();
    db.prepare('INSERT INTO aster_exports(id, project, file) VALUES (?, ?, ?)').run(item.id, p.id, target);
    restart();
    const restored = active(await dispatch({ type: 'state' }));
    expect(restored.issue).toBeTruthy();
    expect(restored.reports[0].status).toBe('draft');
    await expect(confirm(item)).rejects.toThrow();
    await service.tick();
    expect(fs.readFileSync(target, 'utf8')).toBe('user edit');
  });

  test('explicit confirmation recovers an interrupted export with no file at the target', async () => {
    const p = await project();
    const item = await draft();
    const target = path.join(dataDir, 'reviews', p.id, item.id + '.md');
    db.prepare('INSERT INTO aster_exports(id, project, file) VALUES (?, ?, ?)').run(item.id, p.id, target);
    restart();
    await service.tick();
    expect(fs.existsSync(target)).toBe(false);
    expect(await confirm(item)).toMatchObject({ id: item.id, status: 'confirmed', file: target });
    expect(fs.readFileSync(target, 'utf8')).toContain(item.body);
    expect(db.prepare('SELECT id FROM aster_exports WHERE id = ?').get(item.id)).toBeUndefined();
    restart();
    expect(first(await dispatch({ type: 'state' })).status).toBe('confirmed');
  });

  test('removing one source pauses the schedule and excludes old context even after renewed consent', async () => {
    await project('one', '已撤销的材料');
    const retained = path.join(folder, 'remaining.md');
    fs.writeFileSync(retained, '仍授权的进展');
    sources = [retained];
    await dispatch({ type: 'attach' });
    const prior = await confirm(await draft(), ['旧资料的待办']);
    expect(prior.body).toContain('已撤销的材料');
    await dispatch(schedule);
    const changed = active(await dispatch({ type: 'detach', id: 'notes.md' }));
    expect(changed.schedule.enabled).toBe(false);
    expect(changed.sources).toHaveLength(1);
    expect((await draft(false)).previousId).toBeUndefined();
    expect(generate.mock.calls[0][0].previous).toBeUndefined();
    await dispatch(schedule);
    restart();
    fs.writeFileSync(retained, '本期新增信息');
    now = friday(2, 17);
    await service.tick();
    expect(generate).toHaveBeenCalledTimes(2);
    const input = generate.mock.calls[1][0];
    expect(input.previous).toBeUndefined();
    expect(input.evidence.map(e => e.text)).toEqual(['本期新增信息']);
  });

  test('switching models at the authorized endpoint still requires new consent', async () => {
    await project();
    await dispatch(schedule);
    model = 'another-test-model';
    restart();
    now = friday(2, 17);
    await service.tick();
    expect(generate).not.toHaveBeenCalled();
    expect(active(await dispatch({ type: 'state' })).issue).toBeTruthy();
  });

  test('a file changed during generation is flagged even before manual refresh', async () => {
    await project();
    generate.mockImplementationOnce(async input => {
      fs.writeFileSync(sources[0], '另一处修改');
      return localReview(input);
    });
    const stale = await draft(false);
    expect(stale.evidence[0].stale).toBe(true);
    await expect(confirm(stale)).rejects.toThrow();
  });

  test('does not replay an old slot on enrollment or duplicate an overdue slot after restart', async () => {
    const p = await project();
    await dispatch(schedule);
    await service.tick();
    expect(generate).not.toHaveBeenCalled();
    now = friday(3, 11);
    restart();
    await Promise.all([service.tick(), service.tick()]);
    restart();
    await service.tick();
    const state = await dispatch({ type: 'state' });
    expect(generate).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(active(state).reports).toHaveLength(1);
    expect(first(state).status).toBe('draft');
    expect(state.reminders).toMatchObject([{ status: 'notified', projectId: p.id }]);
    expect(fs.existsSync(path.join(dataDir, 'reviews'))).toBe(false);
    await confirm(first(state));
    now = friday(9, 17);
    await service.tick();
    expect(generate).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  test('surfaces one failure notice after quiet hours and retries only in the next slot', async () => {
    await project();
    await dispatch(schedule);
    await dispatch({ type: 'quiet', enabled: true, start: '16:00', end: '08:00' });
    generate.mockRejectedValueOnce(new Error('模拟模型不可用'));
    now = friday(2, 17);
    await service.tick();
    restart();
    await service.tick();
    const state = await dispatch({ type: 'state' });
    expect(active(state).issue).toBeTruthy();
    expect(active(state).reports).toEqual([]);
    expect(state.reminders).toMatchObject([{ status: 'pending', title: expect.stringContaining('失败') }]);
    expect(notify).not.toHaveBeenCalled();
    now = friday(3, 8);
    await service.tick();
    await service.tick();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledTimes(1);
    now = friday(9, 17);
    await service.tick();
    expect(generate).toHaveBeenCalledTimes(2);
    expect(first(await dispatch({ type: 'state' })).status).toBe('draft');
  });

  test('background consent cannot silently expand to new files or a new destination', async () => {
    await project();
    await dispatch(schedule);
    const extra = path.join(folder, 'new.md');
    fs.writeFileSync(extra, '新资料');
    sources = [extra];
    const changed = active(await dispatch({ type: 'attach' }));
    expect(changed.schedule.enabled).toBe(false);
    expect(changed.issue).toBeTruthy();
    await dispatch(schedule);
    endpoint = 'https://changed.invalid/v1/chat/completions';
    now = friday(2, 17);
    await service.tick();
    expect(generate).not.toHaveBeenCalled();
    expect(active(await dispatch({ type: 'state' })).issue).toBeTruthy();
  });

  test('rechecks consent if another project was disabled while a model call was in flight', async () => {
    const older = await project('older', '较早配置的项目');
    await dispatch(schedule);
    await project('newer', '较晚配置的项目');
    await dispatch(schedule);
    generate.mockImplementationOnce(async input => {
      await dispatch({ type: 'select', id: older.id });
      await dispatch({ ...schedule, enabled: false });
      return localReview(input);
    });
    now = friday(2, 17);
    await service.tick();
    const state = await dispatch({ type: 'state' });
    expect(generate).toHaveBeenCalledTimes(1);
    expect(active(state)).toMatchObject({ id: older.id, schedule: { enabled: false }, reports: [] });
  });

  test('preserves edits made while a manual draft is being generated', async () => {
    await project();
    generate.mockImplementationOnce(async input => {
      await dispatch({ type: 'note', text: '刚刚确认', source: '手动' });
      return localReview(input);
    });
    await expect(draft(false)).rejects.toThrow();
    const p = active(await dispatch({ type: 'state' }));
    expect(p.notes[0].text).toBe('刚刚确认');
    expect(p.reports).toEqual([]);
    expect((await draft(false)).body).toContain('刚刚确认');
  });
});

describe('weekly schedule in local time', () => {
  test('selects the latest scheduled minute by calendar date across daylight-saving changes', () => {
    // Also run with TZ=America/New_York. A fixed 168-hour subtraction is wrong here.
    const prior = new Date(2026, 2, 6, 17, 30).getTime();
    const due = new Date(2026, 2, 13, 17, 30).getTime();
    expect(latestWeeklySlot(due - 1, 5, '17:30')).toBe(prior);
    expect(latestWeeklySlot(due, 5, '17:30')).toBe(due);
    expect(latestWeeklySlot(due + 1, 5, '17:30')).toBe(due);
    const fall = new Date(2026, 10, 2, 8).getTime();
    expect(latestWeeklySlot(fall, 5, '17:30')).toBe(new Date(2026, 9, 30, 17, 30).getTime());
  });
});
