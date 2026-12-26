import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { createReminders } from './reminders';

const databases: Database.Database[] = [];
const folders: string[] = [];
const time = (day: number, hour = 9, minute = 0) => new Date(2026, 0, day, hour, minute).getTime();

function open(filename = ':memory:') {
  const db = new Database(filename);
  databases.push(db);
  return db;
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const db of databases.splice(0)) if (db.open) db.close();
  for (const folder of folders.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

describe('Aster reminders', () => {
  test('persists quiet hours, catches up on restart and does not replay a claimed notice', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'aster-reminders-'));
    folders.push(directory);
    const filename = path.join(directory, 'aster.sqlite');
    let now = time(1, 21);
    const notify = vi.fn();
    const db = open(filename);
    const first = createReminders(db, notify, () => now);
    const reminder = first.add({ title: '  回看项目  ', dueAt: time(1, 22), repeat: 'once', projectId: 'p1' });
    const settings = { enabled: true, start: '22:00', end: '08:00' };
    first.setQuietHours(settings);
    expect(first.tick()).toBe(0);
    now = time(1, 22);
    expect(first.tick()).toBe(0);
    db.close();

    const reopened = open(filename);
    const second = createReminders(reopened, notify, () => now);
    expect(second.getQuietHours()).toEqual(settings);
    expect(second.list()).toEqual([{ ...reminder, title: '回看项目', projectId: 'p1', status: 'pending' }]);
    now = time(2, 7, 59);
    expect(second.tick()).toBe(0);
    now = time(2, 8);
    expect(second.tick()).toBe(1);
    expect(second.list()[0].status).toBe('notified');
    reopened.close();
    const third = createReminders(open(filename), notify, () => now);
    expect(third.tick()).toBe(0);
    expect(notify).toHaveBeenCalledExactlyOnceWith(reminder.id, '回看项目');
  });

  test('supports same-day quiet intervals and snooze, completion and removal', () => {
    let now = time(1, 12, 15);
    const send = vi.fn();
    const service = createReminders(open(), send, () => now);
    service.setQuietHours({ enabled: true, start: '12:00', end: '13:00' });
    const { id } = service.add({ title: 'review', dueAt: now, repeat: 'once' });
    expect(service.tick()).toBe(0);
    now = time(1, 13);
    expect(service.tick()).toBe(1);
    expect(service.snooze(id, 20)).toMatchObject({ dueAt: time(1, 13, 20), status: 'pending' });
    now = time(1, 13, 19);
    expect(service.tick()).toBe(0);
    now = time(1, 13, 20);
    expect(service.tick()).toBe(1);
    expect(service.complete(id).status).toBe('done');
    expect(service.tick()).toBe(0);
    expect(() => service.snooze(id, 5)).toThrow();
    expect(service.remove(id)).toBe(true);
    expect(service.remove(id)).toBe(false);
    expect(service.list()).toEqual([]);
  });

  test('weekly reminders retain their time after snooze and skip missed weeks without a burst', () => {
    let now = time(1);
    const notify = vi.fn();
    const service = createReminders(open(), notify, () => now);
    const { id } = service.add({ title: 'stand-up', dueAt: now, repeat: 'weekly' });
    expect(service.tick()).toBe(1);
    service.snooze(id, 45);
    now = time(1, 9, 45);
    expect(service.tick()).toBe(1);
    expect(service.complete(id)).toMatchObject({ status: 'pending', dueAt: time(8) });
    now = time(23);
    expect(service.tick()).toBe(1);
    expect(service.list()[0]).toMatchObject({ status: 'notified', dueAt: time(22) });
    expect(service.tick()).toBe(0);
    now = time(29);
    expect(service.tick()).toBe(1);
    expect(service.tick()).toBe(0);
    expect(notify).toHaveBeenCalledTimes(4);
  });

  test('reentrant or competing timers do not claim the same notice twice', () => {
    const db = open();
    const notify = vi.fn();
    const second = createReminders(db, notify, () => time(1));
    const first = createReminders(db, (id, title) => {
      notify(id, title);
      second.tick();
    }, () => time(1));
    first.add({ title: 'one', dueAt: time(1, 8), repeat: 'once' });
    first.add({ title: 'two', dueAt: time(1, 9), repeat: 'once' });
    first.tick();
    expect(notify.mock.calls.map(([, title]) => title)).toEqual(['one', 'two']);
    expect(second.tick()).toBe(0);
  });

  test('one failed notification is retried without replaying successful notifications', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const send = vi.fn().mockImplementationOnce(() => { throw new Error('notification unavailable'); });
    const service = createReminders(open(), send, () => time(2));
    service.add({ title: 'failed', dueAt: time(1), repeat: 'once' });
    service.add({ title: 'sent', dueAt: time(2), repeat: 'once' });
    expect(service.tick()).toBe(1);
    expect(service.tick()).toBe(1);
    expect(service.tick()).toBe(0);
    expect(send.mock.calls.map(([, title]) => title)).toEqual(['failed', 'sent', 'failed']);
  });

  test('rejects malformed input and does not mutate quiet hours on validation failure', () => {
    const service = createReminders(open(), vi.fn(), () => time(1));
    const settings = service.getQuietHours();
    expect(() => service.add({ title: ' ', dueAt: time(1), repeat: 'once' })).toThrow();
    expect(() => service.add({ title: 'bad date', dueAt: NaN, repeat: 'weekly' })).toThrow();
    expect(() => service.setQuietHours({ enabled: true, start: '24:00', end: '08:00' })).toThrow();
    expect(() => service.setQuietHours({ enabled: true, start: '08:00', end: '08:00' })).toThrow();
    expect(service.getQuietHours()).toEqual(settings);
    expect(service.list()).toEqual([]);
    const { id } = service.add({ title: 'valid', dueAt: time(1), repeat: 'once' });
    expect(() => service.snooze(id, -5)).toThrow();
    expect(service.complete(id).status).toBe('done');
    expect(service.tick()).toBe(0);
  });
});
