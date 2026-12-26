import type Database from 'better-sqlite3';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';

import type { AsterAction, AsterProject, AsterReport, AsterState } from '../../shared/aster';

import { readSource, retrieveEvidence, type Source } from './evidence';
import { createReminders } from './reminders';
import { localReview, modelReview, reviewConnection, type ReviewInput } from './review';

type Project = AsterProject & { lastSlot?: string; endpoint?: string; approvedModel?: string; armedAt?: number };
type Connector = ReturnType<typeof reviewConnection>;
export interface WorkspacePorts {
  directory(): Promise<string | undefined>;
  files(root: string): Promise<string[]>;
  open(file: string): Promise<void>;
  connection(): Connector;
  notify(id: string, text: string): void;
  now?(): number;
  generate?: typeof modelReview;
}

export function latestWeeklySlot(now: number, day: number, time: string) {
  const date = new Date(now);
  const [h, m] = time.split(':').map(Number);
  date.setDate(date.getDate() - ((date.getDay() + 7 - day) % 7));
  date.setHours(h, m, 0, 0);
  if (date.getTime() > now) date.setDate(date.getDate() - 7);
  return date.getTime();
}

function text(value: unknown, max: number, required = false) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    throw new Error('请输入有效内容，最多 ' + max + ' 个字符。');
  }
  return value.trim();
}

export function createWorkspace(db: Database.Database, dataDir: string, ports: WorkspacePorts) {
  const now = ports.now || Date.now;
  const reminders = createReminders(db, ports.notify, now);
  const pending = new Set<string>();
  const output = path.join(dataDir, 'reviews');
  db.exec(`
    CREATE TABLE IF NOT EXISTS aster_projects (id TEXT PRIMARY KEY, content TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS aster_exports (id TEXT PRIMARY KEY, project TEXT NOT NULL, file TEXT NOT NULL);
  `);
  const save = (p: Project) => db.prepare('INSERT INTO aster_projects(id,content) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET content=excluded.content')
    .run(p.id, JSON.stringify(p));
  const row = (id?: string) => {
    const result = db.prepare(id ? 'SELECT content FROM aster_projects WHERE id=?' : 'SELECT content FROM aster_projects WHERE active=1')
      .get(...(id ? [id] : [])) as { content: string } | undefined;
    if (!result) throw new Error('请先选择一个项目。');
    return JSON.parse(result.content) as Project;
  };
  const all = () => (db.prepare('SELECT content FROM aster_projects ORDER BY rowid DESC').all() as Array<{ content: string }>)
    .map(r => JSON.parse(r.content) as Project);
  const select = (id: string) => {
    row(id);
    db.prepare('UPDATE aster_projects SET active=(id=?)').run(id);
  };
  function state(): AsterState {
    const projects = all();
    return {
      activeId: projects.length ? row().id : '', projects,
      reminders: reminders.list(), quiet: reminders.getQuietHours(), model: ports.connection()?.model || '',
    };
  }
  function scan(p: Project): Source[] {
    const sources: Source[] = [];
    for (const s of p.sources) {
      try {
        const current = readSource(p.root, s.path);
        s.changed = current.version !== s.version;
        s.missing = false;
        sources.push(current);
      } catch {
        s.missing = true;
        s.changed = true;
      }
    }
    const versions = new Map(sources.map(s => [s.path, s.version]));
    for (const report of p.reports) {
      for (const e of report.evidence) e.stale = versions.get(e.path) !== e.version;
    }
    return sources;
  }
  function startProject(root: string) {
    const canonical = fs.realpathSync(root);
    if (!fs.statSync(canonical).isDirectory()) throw new Error('请选择项目文件夹。');
    const old = all().find(p => p.root === canonical);
    if (old) { select(old.id); return; }
    const id = randomUUID();
    db.transaction(() => {
      save({
        id, root: canonical, name: path.basename(canonical) || canonical,
        sources: [], reports: [], notes: [], schedule: { enabled: false, weekday: 5, time: '17:00' },
      });
      select(id);
    })();
  }

  // Mark interrupted file creation for review without replaying it after restart.
  const incomplete = db.prepare('SELECT project, file FROM aster_exports').all() as Array<{project:string; file:string}>;
  for (const entry of incomplete) {
    const p = row(entry.project);
    p.issue = '上次保存未正常结束，请先核对。若目标不存在可再次确认，已有文件不会被覆盖。' + entry.file;
    save(p);
  }

  async function generate(p: Project, query: string, local: boolean, background: boolean) {
    if (pending.has(p.id)) throw new Error('本项目正在生成草稿，请稍候。');
    const sources = scan(p);
    save(p);
    if (!sources.length || p.sources.some(s => s.missing)) throw new Error('资料不可读或尚未添加，请检查来源。');
    const previous = p.reports.find(r => r.status === 'confirmed' && !r.excludedFromContext);
    if (background && previous && !previous.openItems.length && !p.sources.some(s => s.changed)) return;
    const connection = local ? undefined : ports.connection();
    if (!local && !connection) throw new Error('请配置兼容 Chat Completions 的模型，或使用本地摘录。');
    if (background && (p.endpoint !== connection?.endpoint || p.approvedModel !== connection?.model)) {
      p.schedule.enabled = false;
      save(p);
      throw new Error('模型或地址已变更，计划已暂停，请重新授权。');
    }
    // For a broad review, take the first passage from each selected file before
    // admitting additional passages. A long note must not crowd out other files.
    const evidence = query ? retrieveEvidence(sources, query, 10) : (() => {
      const groups = sources.map(source => retrieveEvidence([source], '', 10));
      const budget = Math.max(10, groups.length);
      const selection: ReturnType<typeof retrieveEvidence> = [];
      for (let turn = 0; turn < 10 && selection.length < budget; turn++) {
        for (const parts of groups) {
          if (parts[turn]) selection.push({ ...parts[turn], id: 'E' + (selection.length + 1) });
          if (selection.length === budget) break;
        }
      }
      return selection;
    })();
    if (!evidence.length) throw new Error('没有匹配的资料，请换个关键词或清空问题查看全部。');
    const input: ReviewInput = { query, evidence, notes: p.notes, previous };
    pending.add(p.id);
    try {
      const result = connection ? await (ports.generate ?? modelReview)(input, connection) : localReview(input);
      const fresh = row(p.id);
      if (JSON.stringify(fresh) !== JSON.stringify(p)) throw new Error('生成期间项目已变更，请核对后重试。');
      const report: AsterReport = {
        ...result, id: randomUUID(), createdAt: now(), previousId: previous?.id, status: 'draft',
        engine: connection?.model || '本地摘录',
        evidence: evidence.map(({id, path: sourcePath, version, start, end, text: excerpt}) => ({
          id, path: sourcePath, version, start, end, text: excerpt, stale: false,
        })),
      };
      fresh.reports.unshift(report);
      scan(fresh);
      fresh.issue = report.evidence.some(e => e.stale) ? '生成期间有资料发生变化，请复核后重新生成。' : undefined;
      save(fresh);
    } finally { pending.delete(p.id); }
  }

  function confirm(p: Project, a: Extract<AsterAction, { type: 'confirm' }>) {
    const current = p.reports[0];
    if (!current || current.id !== a.id || current.status !== 'draft' || current.excludedFromContext) throw new Error('草稿已更改，请刷新后再确认。');
    if (!Array.isArray(a.openItems) || a.openItems.length > 30) throw new Error('待办最多 30 项。');
    current.openItems = a.openItems.map(s => text(s, 500)).filter(Boolean);
    current.body = text(a.body, 24000, true);
    scan(p);
    if (current.evidence.some(e => e.stale)) throw new Error('来源已变化，请刷新并重新生成，避免确认旧引用。');
    for (const [, ref] of current.body.matchAll(/\[(E\d+)\]/g)) {
      if (!current.evidence.some(e => e.id === ref)) throw new Error('引用不存在，请核对 ' + ref);
    }
    const dir = path.join(output, p.id);
    fs.mkdirSync(dir, { recursive: true });
    if (fs.realpathSync(dir) !== path.join(fs.realpathSync(dataDir), 'reviews', p.id)) throw new Error('输出位置异常。');
    const file = path.join(dir, current.id + '.md');
    if (fs.existsSync(file)) throw new Error('此文件已存在，未重复写入。请先人工核对 ' + file);
    const lines = ['# ' + p.name + ' · 项目复盘', '', current.body, '', '## 下一步',
      ...current.openItems.map(s => '- [ ] ' + s), '', '## 来源与版本',
      ...current.evidence.map(e => '- [' + e.id + '] ' + e.path + ' · L' + e.start + '–' + e.end + ' · ' + e.version.slice(0, 12)), ''];
    // Only a new explicit confirmation may reuse an interrupted intent for the exact same absent file.
    const journal = db.prepare('SELECT project, file FROM aster_exports WHERE id=?').get(current.id) as
      { project: string; file: string } | undefined;
    if (journal && (journal.project !== p.id || journal.file !== file)) throw new Error('上次保存目标不一致，请人工核对。');
    if (!journal) db.prepare('INSERT INTO aster_exports(id,project,file) VALUES(?,?,?)').run(current.id, p.id, file);
    try {
      fs.writeFileSync(file, lines.join('\n'), {flag: 'wx', flush: true});
      current.status = 'confirmed';
      current.file = file;
      for (const s of p.sources) {
        const cited = current.evidence.find(e => e.path === s.path);
        if (cited) { s.version = cited.version; s.changed = false; }
      }
      p.issue = undefined;
      db.transaction(() => {
        save(p);
        db.prepare('DELETE FROM aster_exports WHERE id=?').run(current.id);
      })();
    } catch {
      const old = row(p.id);
      old.issue = '写入结果需要核对，未自动重试。' + file;
      save(old);
      throw new Error(old.issue);
    }
  }

  async function dispatch(a: AsterAction): Promise<AsterState> {
    if (!a || typeof a.type !== 'string') throw new Error('无效操作');
    if (a.type === 'state') return state();
    if (a.type === 'create') {
      const folder = await ports.directory();
      if (folder) startProject(folder);
    } else if (a.type === 'select') select(text(a.id, 64, true));
    else if (a.type === 'quiet') reminders.setQuietHours({enabled: a.enabled, start: a.start, end: a.end});
    else if (a.type === 'snooze') reminders.snooze(a.id, a.minutes);
    else if (a.type === 'complete') reminders.complete(a.id);
    else if (a.type === 'removeReminder') reminders.remove(a.id);
    else if (a.type === 'remind') reminders.add({ title: text(a.title, 180, true), dueAt: a.dueAt,
      repeat: a.repeat, projectId: all().length ? row().id : undefined });
    else {
      const p = row();
      if (a.type === 'attach') {
        const paths = await ports.files(p.root);
        const current = row(p.id);
        for (const file of paths) {
          const source = readSource(current.root, file);
          if (!current.sources.some(s => s.path === source.path)) {
            if (current.sources.length >= 24) throw new Error('单项目最多选择 24 份文本资料。');
            current.sources.push({path:source.path,version:'',changed:true,missing:false});
          }
        }
        // A new source needs a fresh background consent.
        if (current.sources.length !== p.sources.length && current.schedule.enabled) {
          current.schedule.enabled = false;
          current.issue = '资料范围已变更，请重新开启计划以确认授权。';
        }
        scan(current);
        save(current);
      } else if (a.type === 'generate') {
        if (typeof a.local !== 'boolean') throw new Error('请选择生成方式。');
        await generate(p, text(a.query, 1600), a.local, false);
      } else if (a.type === 'confirm') confirm(p, a);
      else if (a.type === 'open') {
        const r = p.reports.find(report => report.id === a.id && report.status === 'confirmed');
        const expected = r && path.join(output, p.id, r.id + '.md');
        if (!expected || r?.file !== expected || fs.realpathSync(expected) !== path.join(fs.realpathSync(dataDir), 'reviews', p.id, r.id + '.md')) {
          throw new Error('文件不存在或已移动。');
        }
        await ports.open(expected);
      } else {
        switch (a.type) {
          case 'refresh': scan(p); break;
          case 'detach':
            if (!p.sources.some(s => s.path === a.id)) throw new Error('未找到该资料。');
            p.sources = p.sources.filter(s => s.path !== a.id);
            // Later reports can paraphrase earlier material even if they no longer cite it.
            // Keep the history readable but break the entire carry-over chain after a revocation.
            for (const r of p.reports) r.excludedFromContext = true;
            p.schedule.enabled = false;
            p.endpoint = undefined;
            p.approvedModel = undefined;
            p.issue = '资料已移除。旧复盘仅供查看，自动计划已暂停。请检查保留的项目记忆，再生成新草稿。';
            scan(p);
            break;
          case 'note': {
            const note = {id: a.id || randomUUID(), text:text(a.text, 1200, true), source:text(a.source, 400) || '用户确认'};
            if (a.id && !p.notes.some(n => n.id === a.id)) throw new Error('找不到该记忆。');
            p.notes = [note, ...p.notes.filter(n => n.id !== note.id)];
            if (p.notes.length > 32) throw new Error('单项目最多 32 条确认记忆。');
            break;
          }
          case 'removeNote': p.notes = p.notes.filter(n => n.id !== a.id); break;
          case 'schedule': {
            if (typeof a.enabled !== 'boolean' || !Number.isInteger(a.weekday) || a.weekday < 0 || a.weekday > 6
              || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(a.time)) throw new Error('请选择有效的星期和时间。');
            const connection = ports.connection();
            if (a.enabled && (!connection || !p.sources.length)) throw new Error('请先添加资料并配置模型。');
            p.schedule = { enabled:a.enabled, weekday:a.weekday, time:a.time };
            p.armedAt = now();
            p.endpoint = a.enabled ? connection?.endpoint : undefined;
            p.approvedModel = a.enabled ? connection?.model : undefined;
            p.issue = undefined;
            break;
          }
          default: throw new Error('不支持的操作');
        }
        save(p);
      }
    }
    return state();
  }

  async function tick() {
    reminders.tick();
    for (const { id } of all()) {
      const p = row(id);
      if (!p.schedule.enabled || pending.has(p.id)) continue;
      const slot = latestWeeklySlot(now(), p.schedule.weekday, p.schedule.time);
      if (slot < (p.armedAt ?? now()) || String(slot) === p.lastSlot) continue;
      p.lastSlot = String(slot);
      p.issue = '计划已开始，若异常退出请检查草稿并手动重试。';
      save(p);
      try {
        const lastReport = p.reports[0]?.id;
        await generate(p, '', false, true);
        const fresh = row(p.id);
        const madeDraft = fresh.reports[0]?.id !== lastReport;
        if (!madeDraft) {fresh.issue = undefined; save(fresh);}
        if (madeDraft && fresh.schedule.enabled) {
          reminders.add({ title: fresh.name + ' · 复盘草稿待确认', repeat:'once', dueAt:now(), projectId:p.id });
        }
      } catch (err) {
        const latest = row(p.id);
        latest.issue = err instanceof Error ? err.message : '计划未完成，请检查资料和模型。';
        save(latest);
        if (latest.schedule.enabled) reminders.add({title:latest.name + ' · 复盘失败，请核对',repeat:'once', dueAt:now(), projectId:p.id});
      }
    }
    reminders.tick();
  }
  return { dispatch, tick };
}
