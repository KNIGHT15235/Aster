import { BellIcon, CheckIcon, ClockIcon, PencilSquareIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import type { AsterNote, AsterProject, AsterState } from '@shared/aster';
import { useState } from 'react';

import { openModelSettings } from '../../services/asterSetup';
import { dateLabel, dayLabels, defaultDue, type RunAction, t } from './workspace';

interface Props { project: AsterProject; run: RunAction }

export function Memory({ project, run }: Props) {
  const [note, setNote] = useState<Partial<AsterNote>>({});
  return <div className="aw-columns">
    <form className="aw-card aw-stack" onSubmit={async event => {
      event.preventDefault();
      if (await run({ type: 'note', id: note.id, text: note.text?.trim() ?? '', source: note.source?.trim() || t('手动添加', 'Manual') },
        t('记忆已确认', 'Saved to memory'))) setNote({});
    }}>
      <h3>{note.id ? t('修改记忆', 'Edit memory') : t('新增记忆', 'Add a memory')}</h3>
      <label className="aw-label">{t('要延续的信息', 'What to remember')}
        <textarea required data-testid="aster-note-text" rows={5} maxLength={1200} placeholder={t('例如，只有出现发布记录时才标记为已上线。', 'For example, only mark a feature as shipped after a release.')}
          value={note.text ?? ''} onChange={e => setNote({ ...note, text: e.target.value })} />
      </label>
      <label className="aw-label">{t('来源（可选）', 'Source (optional)')}
        <input data-testid="aster-note-source" maxLength={400} placeholder={t('文件名或决策背景', 'File name or context')} value={note.source ?? ''}
          onChange={e => setNote({ ...note, source: e.target.value })} />
      </label>
      <p>{t('确认后，这些内容会用作本项目后续复盘的上下文。', 'Confirmed notes inform future reviews of this project.')}</p>
      <div className="aw-line">
        <button type="submit" className="aw-button" data-testid="aster-note-save" disabled={!note.text?.trim()}><CheckIcon />{t('确认记忆', 'Save memory')}</button>
        {note.id && <button type="button" className="aw-link" onClick={() => setNote({})}>{t('取消', 'Cancel')}</button>}
      </div>
    </form>
    <div className="aw-stack">
      <h3>{t('已确认记忆', 'Confirmed memories')} <span className="aw-count">{project.notes.length}</span></h3>
      {!project.notes.length && <p>{t('添加你希望反复使用的项目事实、约定或写作偏好。', 'Add facts, conventions or writing preferences you want to reuse.')}</p>}
      {project.notes.map(item => <article key={item.id} className="aw-card">
        <div className="aw-pre">{item.text}</div>
        <div className="aw-line aw-gap">
          <span className="aw-sub aw-grow">{item.source}</span>
          <button type="button" className="aw-icon" title={t('编辑', 'Edit')} onClick={() => setNote(item)}><PencilSquareIcon /></button>
          <button type="button" className="aw-icon" title={t('删除记忆', 'Delete memory')} onClick={async () => {
            if (window.confirm(t('删除这条项目记忆？', 'Delete this memory?')) && await run({ type: 'removeNote', id: item.id }) && note.id === item.id) setNote({});
          }}><TrashIcon /></button>
        </div>
      </article>)}
    </div>
  </div>;
}

export function Planner({ project, state, run }: Props & { state: AsterState }) {
  const [schedule, setSchedule] = useState(project.schedule);
  const [quiet, setQuiet] = useState(state.quiet);
  const [title, setTitle] = useState('');
  const [due, setDue] = useState(() => defaultDue());
  const [weekly, setWeekly] = useState(false);
  const reminders = state.reminders.filter(item => !item.projectId || item.projectId === project.id)
    .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || a.dueAt - b.dueAt);
  return <div className="aw-columns">
    <div className="aw-stack">
      <form className="aw-card aw-stack" onSubmit={async event => {
        event.preventDefault();
        if (await run({ type: 'remind', title: title.trim(), dueAt: new Date(due).getTime(), repeat: weekly ? 'weekly' : 'once' },
          t('已添加提醒', 'Reminder added'))) {
          setTitle('');
          setDue(defaultDue());
          setWeekly(false);
        }
      }}>
        <h3>{t('提醒我', 'Remind me')}</h3>
        <input data-testid="aster-reminder-title" maxLength={180} required aria-label={t('提醒内容', 'Reminder title')} value={title}
          onChange={e => setTitle(e.target.value)} placeholder={t('例如，跟进本周尚未发布的功能', 'Follow up on unreleased changes')} />
        <div className="aw-line aw-wrap">
          <input type="datetime-local" className="aw-grow" required data-testid="aster-reminder-due" aria-label={t('提醒时间', 'When')}
            value={due} onChange={e => setDue(e.target.value)} />
          <label className="aw-check"><input type="checkbox" checked={weekly} onChange={e => setWeekly(e.target.checked)} />{t('每周重复', 'Weekly')}</label>
        </div>
        <div><button className="aw-button" type="submit" disabled={!title.trim()} data-testid="aster-reminder-save"><PlusIcon />{t('添加提醒', 'Add reminder')}</button></div>
      </form>
      <section className="aw-card">
        <h3>{t('项目提醒', 'Reminders')} <span className="aw-count">{reminders.length}</span></h3>
        {!reminders.length && <p>{t('还没有安排提醒。', 'No reminders yet.')}</p>}
        {reminders.map(item => <div className="aw-row" key={item.id}>
          {item.status === 'done' ? <CheckIcon /> : <BellIcon />}
          <span>{item.title}<small>{dateLabel(item.dueAt)}{item.repeat === 'weekly' && t(' · 每周', ' · Weekly')}{item.status === 'done' && t(' · 已完成', ' · Done')}{item.status === 'notified' && t(' · 已通知', ' · Notified')}</small></span>
          {item.status !== 'done' && <>
            <button type="button" className="aw-link" data-testid="aster-complete" onClick={() => void run({ type: 'complete', id: item.id })}>{t('完成', 'Done')}</button>
            <button type="button" className="aw-icon" data-testid="aster-snooze" title={t('10 分钟后再提醒', 'Snooze for 10 minutes')} onClick={() => void run({ type: 'snooze', id: item.id, minutes: 10 })}><ClockIcon /></button>
          </>}
          <button type="button" className="aw-icon" title={t('删除提醒', 'Remove reminder')} onClick={() => void run({ type: 'removeReminder', id: item.id })}><TrashIcon /></button>
        </div>)}
      </section>
    </div>
    <div className="aw-stack">
      <form className="aw-card aw-stack" onSubmit={event => {
        event.preventDefault();
        void run({ type: 'schedule', enabled: schedule.enabled, weekday: schedule.weekday, time: schedule.time }, t('复盘计划已保存', 'Schedule saved'));
      }}>
        <h3>{t('每周复盘', 'Weekly review')}</h3>
        <div className="aw-line aw-wrap">
          <select className="aw-grow" aria-label={t('星期', 'Weekday')} data-testid="aster-weekday" value={schedule.weekday} onChange={e => setSchedule({ ...schedule, weekday: Number(e.target.value) })}>
            {dayLabels().map((label, index) => <option key={index} value={index}>{label}</option>)}
          </select>
          <input type="time" required data-testid="aster-time" aria-label={t('执行时间', 'Schedule time')} value={schedule.time} onChange={e => setSchedule({ ...schedule, time: e.target.value })} />
        </div>
        <p>{t('Aster 运行时按计划读取所选资料并生成草稿。所选片段、确认记忆、上期摘要与待办会发给当前模型。', 'While Aster is running, it reads selected sources and sends excerpts, confirmed notes, the prior summary and open items to your model to write a draft.')}</p>
        <button type="button" className="aw-link" onClick={openModelSettings}>{state.model || t('先配置模型', 'Connect a model')}</button>
        <label className="aw-check"><input data-testid="aster-schedule" type="checkbox" checked={schedule.enabled} onChange={e => setSchedule({ ...schedule, enabled: e.target.checked })} />{t('允许按以上范围每周生成草稿', 'Allow weekly drafts with this scope')}</label>
        <button className="aw-button secondary" type="submit" data-testid="aster-schedule-save" disabled={schedule.enabled && !state.model}>{t('保存计划', 'Save schedule')}</button>
      </form>
      <form className="aw-card aw-stack" onSubmit={event => {
        event.preventDefault();
        void run({ type: 'quiet', ...quiet }, t('免打扰时段已保存', 'Quiet hours saved'));
      }}>
        <label className="aw-check"><input type="checkbox" data-testid="aster-quiet" checked={quiet.enabled} onChange={e => setQuiet({ ...quiet, enabled: e.target.checked })} />{t('所有项目免打扰', 'Quiet hours for all projects')}</label>
        <div className="aw-line">
          <input type="time" required aria-label={t('开始', 'Start')} value={quiet.start} onChange={e => setQuiet({ ...quiet, start: e.target.value })} />–
          <input type="time" required aria-label={t('结束', 'End')} value={quiet.end} onChange={e => setQuiet({ ...quiet, end: e.target.value })} />
        </div>
        <button type="submit" data-testid="aster-quiet-save" className="aw-link">{t('保存免打扰设置', 'Save quiet hours')}</button>
      </form>
    </div>
  </div>;
}
