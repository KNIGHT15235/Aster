export interface AsterEvidence {
  id: string;
  path: string;
  version: string;
  start: number;
  end: number;
  text: string;
  stale: boolean;
}
export interface AsterReport {
  id: string;
  createdAt: number;
  body: string;
  openItems: string[];
  evidence: AsterEvidence[];
  status: 'draft' | 'confirmed';
  file?: string;
  engine: string;
  previousId?: string;
  excludedFromContext?: boolean;
}
export interface AsterNote { id: string; text: string; source: string }
export interface AsterSource { path: string; version: string; changed: boolean; missing: boolean }
export interface AsterReminder {
  id: string;
  title: string;
  dueAt: number;
  repeat: 'once' | 'weekly';
  projectId?: string;
  status: 'pending' | 'notified' | 'done';
}
export interface AsterProject {
  id: string;
  name: string;
  root: string;
  sources: AsterSource[];
  reports: AsterReport[];
  notes: AsterNote[];
  schedule: { enabled: boolean; weekday: number; time: string };
  issue?: string;
}
export interface AsterState {
  projects: AsterProject[];
  activeId: string;
  reminders: AsterReminder[];
  quiet: { enabled: boolean; start: string; end: string };
  model: string;
}
export type AsterAction =
  | { type: 'state' | 'create' | 'attach' | 'refresh' }
  | { type: 'select' | 'detach' | 'removeNote' | 'complete' | 'removeReminder' | 'open'; id: string }
  | { type: 'generate'; query: string; local: boolean }
  | { type: 'confirm'; id: string; body: string; openItems: string[] }
  | { type: 'note'; text: string; source: string; id?: string }
  | { type: 'schedule'; enabled: boolean; weekday: number; time: string }
  | { type: 'remind'; title: string; dueAt: number; repeat: 'once' | 'weekly' }
  | { type: 'snooze'; id: string; minutes: number }
  | { type: 'quiet'; enabled: boolean; start: string; end: string };

export const ASTER_WORKSPACE = 'aster:workspace';
