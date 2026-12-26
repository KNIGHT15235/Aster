import type Database from 'better-sqlite3';
import { type BrowserWindow, dialog, ipcMain, Notification, shell } from 'electron';

import { ASTER_WORKSPACE, type AsterAction } from '../../shared/aster';

import { reviewConnection } from './review';
import { createWorkspace } from './workspace';

export function registerAster(db: Database.Database, dataDir: string,
  window: () => BrowserWindow | null, settings: () => Parameters<typeof reviewConnection>[0]) {
  const parent = () => {
    const current = window();
    if (!current || current.isDestroyed()) throw new Error('请先打开项目工作台。');
    return current;
  };
  const workspace = createWorkspace(db, dataDir, {
    connection: () => reviewConnection(settings()),
    async directory() {
      const clicked = await dialog.showOpenDialog(parent(), { title: '选择项目文件夹', properties: ['openDirectory'] });
      return clicked.canceled ? undefined : clicked.filePaths[0];
    },
    async files(root) {
      const clicked = await dialog.showOpenDialog(parent(), {
        title: '选择项目内的文本资料', defaultPath:root, properties: ['openFile','multiSelections'],
        filters: [{ name: '文本资料', extensions: ['md','txt','csv','ts','tsx','py','js','rst','go','java','css','sql','mjs','vue'] }],
      });
      return clicked.canceled ? [] : clicked.filePaths;
    },
    async open(file) {
      const error = await shell.openPath(file);
      if (error) shell.showItemInFolder(file);
    },
    notify(_id, body) {
      if (!Notification.isSupported()) return;
      const note = new Notification({title:'Aster', body});
      note.on('click', () => { window()?.show(); window()?.focus(); });
      note.show();
    },
  });
  ipcMain.handle(ASTER_WORKSPACE, (event, action: AsterAction) => {
    const main = parent().webContents;
    if (event.sender !== main || event.senderFrame !== main.mainFrame) throw new Error('仅主工作台可访问项目。');
    return workspace.dispatch(action);
  });
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await workspace.tick(); }
    catch { console.warn('[Aster] Local schedule tick did not finish'); }
    finally { running = false; }
  };
  const timer = setInterval(tick, 15000);
  void tick();
  return () => {
    clearInterval(timer);
    ipcMain.removeHandler(ASTER_WORKSPACE);
  };
}
