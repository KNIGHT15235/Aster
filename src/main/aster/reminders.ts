import type Database from 'better-sqlite3';
import { randomUUID } from 'crypto';

const Repeat = { Once: 'once', Weekly: 'weekly' } as const;
const Status = { Pending: 'pending', Notified: 'notified', Done: 'done' } as const;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export interface ReminderInput {
  title: string;
  dueAt: number;
  repeat: typeof Repeat[keyof typeof Repeat];
  projectId?: string;
}

export interface Reminder extends ReminderInput {
  id: string;
  status: typeof Status[keyof typeof Status];
}

export interface QuietHours {
  enabled: boolean;
  start: string;
  end: string;
}

type Row = Omit<Reminder, 'projectId'> & {
  projectId: string | null;
  anchor: number;
  readyAt: number | null;
};

function timestamp(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0 || !Number.isFinite(new Date(value).getTime())) {
    throw new Error('提醒时间无效');
  }
  return value;
}

// Compute from the original local calendar time, even after a snooze or a DST change.
function weeklyWindow(anchor: number, time: number): { latest: number; next: number } {
  const slot = (week: number) => {
    const date = new Date(anchor);
    return date.setDate(date.getDate() + 7 * week);
  };
  let week = Math.max(0, Math.floor((time - anchor) / WEEK_MS));
  if (week > 0 && slot(week) > time) week--;
  if (slot(week + 1) <= time) week++;
  return { latest: slot(week), next: timestamp(slot(week + 1)) };
}

function isQuiet(settings: QuietHours, now: number): boolean {
  if (!settings.enabled) return false;
  const date = new Date(now);
  const time = [date.getHours(), date.getMinutes()].map(n => String(n).padStart(2, '0')).join(':');
  return settings.start < settings.end
    ? time >= settings.start && time < settings.end
    : time >= settings.start || time < settings.end;
}

function publicReminder(row: Row): Reminder {
  return {
    id: row.id, title: row.title, dueAt: row.dueAt, repeat: row.repeat,
    status: row.status, ...(row.projectId ? { projectId: row.projectId } : {}),
  };
}

/** The caller owns the database, the notification transport, and the timer. */
export function createReminders(
  db: Database.Database,
  notify: (id: string, title: string) => void,
  now: () => number = Date.now,
) {
  // due_at is the displayed occurrence. ready_at is the next eligible delivery,
  // including an unacknowledged weekly reminder's next occurrence.
  db.exec(`
    CREATE TABLE IF NOT EXISTS aster_reminders (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      project_id TEXT,
      cadence TEXT NOT NULL CHECK (cadence IN ('once', 'weekly')),
      status TEXT NOT NULL CHECK (status IN ('pending', 'notified', 'done')),
      anchor INTEGER NOT NULL,
      due_at INTEGER NOT NULL,
      ready_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS aster_reminders_ready ON aster_reminders(ready_at);
    CREATE TABLE IF NOT EXISTS aster_reminder_quiet_hours (
      singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
      enabled INTEGER NOT NULL,
      start TEXT NOT NULL,
      end TEXT NOT NULL
    );
    INSERT OR IGNORE INTO aster_reminder_quiet_hours VALUES (1, 0, '22:00', '08:00');
  `);

  const fields = 'id, title, project_id AS projectId, cadence AS repeat, status, anchor, due_at AS dueAt, ready_at AS readyAt';
  const find = db.prepare(`SELECT ${fields} FROM aster_reminders WHERE id = ?`);
  const all = db.prepare(`SELECT ${fields} FROM aster_reminders ORDER BY status = 'done', due_at, id`);
  const due = db.prepare(`SELECT ${fields} FROM aster_reminders WHERE ready_at <= ? ORDER BY ready_at, id`);
  const insert = db.prepare(`
    INSERT INTO aster_reminders (id, title, project_id, cadence, status, anchor, due_at, ready_at)
    VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)
  `);
  const reschedule = db.prepare(`
    UPDATE aster_reminders SET due_at = ?, ready_at = ?, status = 'pending' WHERE id = ?
  `);
  const finish = db.prepare("UPDATE aster_reminders SET ready_at = NULL, status = 'done' WHERE id = ?");
  const erase = db.prepare('DELETE FROM aster_reminders WHERE id = ?');
  const quiet = db.prepare('SELECT enabled, start, end FROM aster_reminder_quiet_hours WHERE singleton = 1');
  const saveQuiet = db.prepare('UPDATE aster_reminder_quiet_hours SET enabled = ?, start = ?, end = ? WHERE singleton = 1');
  const claim = db.prepare(`
    UPDATE aster_reminders SET status = 'notified', due_at = ?, ready_at = ?
    WHERE id = ? AND ready_at = ? AND status = ?
  `);
  const retry = db.prepare(`
    UPDATE aster_reminders SET status = 'pending', ready_at = due_at
    WHERE id = ? AND status = 'notified' AND due_at = ?
  `);

  function get(id: string): Row {
    const item = find.get(id) as Row | undefined;
    if (!item) throw new Error('找不到这条提醒');
    return item;
  }

  function getQuietHours(): QuietHours {
    const row = quiet.get() as { enabled: number; start: string; end: string };
    return { ...row, enabled: Boolean(row.enabled) };
  }

  return {
    list: (): Reminder[] => (all.all() as Row[]).map(publicReminder),
    add(input: ReminderInput): Reminder {
      if (!input || typeof input.title !== 'string' || !input.title.trim()) throw new Error('请输入提醒内容');
      if (input.repeat !== Repeat.Once && input.repeat !== Repeat.Weekly) throw new Error('重复方式无效');
      if (input.projectId != null && typeof input.projectId !== 'string') throw new Error('项目标识无效');
      const dueAt = timestamp(input.dueAt);
      if (input.repeat === Repeat.Weekly) weeklyWindow(dueAt, dueAt);
      const id = randomUUID();
      insert.run(id, input.title.trim(), input.projectId?.trim() || null, input.repeat, dueAt, dueAt, dueAt);
      return publicReminder(get(id));
    },
    snooze(id: string, minutes: number): Reminder {
      if (!Number.isSafeInteger(minutes) || minutes < 1) throw new Error('请填写正整数分钟数');
      const reminder = get(id);
      if (reminder.status === Status.Done) throw new Error('已完成的提醒不能延后');
      const dueAt = timestamp(now() + minutes * 60_000);
      reschedule.run(dueAt, dueAt, id);
      return publicReminder(get(id));
    },
    complete(id: string): Reminder {
      const row = get(id);
      if (row.repeat === Repeat.Weekly) {
        const { next } = weeklyWindow(row.anchor, Math.max(now(), row.dueAt));
        reschedule.run(next, next, id);
      } else {
        finish.run(id);
      }
      return publicReminder(get(id));
    },
    remove: (id: string): boolean => erase.run(id).changes > 0,
    getQuietHours,
    setQuietHours(value: QuietHours): QuietHours {
      if (!value || typeof value.enabled !== 'boolean'
        || typeof value.start !== 'string' || typeof value.end !== 'string'
        || !TIME.test(value.start) || !TIME.test(value.end)
        || (value.enabled && value.start === value.end)) {
        throw new Error('请使用 HH:mm 格式，启用时起止时间不能相同');
      }
      saveQuiet.run(Number(value.enabled), value.start, value.end);
      return getQuietHours();
    },
    tick(): number {
      const time = timestamp(now());
      if (isQuiet(getQuietHours(), time)) return 0;
      let count = 0;
      for (const row of due.all(time) as Row[]) {
        // Collapse missed weeks into one notice. Persist the claim before invoking
        // the external callback so a restart or another timer cannot replay it.
        const window = row.repeat === Repeat.Weekly ? weeklyWindow(row.anchor, time) : null;
        const occurrence = Math.max(row.readyAt!, window?.latest ?? 0);
        if (!claim.run(occurrence, window?.next ?? null, row.id, row.readyAt, row.status).changes) continue;
        try {
          notify(row.id, row.title);
          count++;
        } catch {
          // Only retry if the callback did not already complete, snooze, or remove it.
          retry.run(row.id, occurrence);
          console.warn('[AsterReminders] Notification failed. Will retry on the next tick.');
        }
      }
      return count;
    },
  };
}
