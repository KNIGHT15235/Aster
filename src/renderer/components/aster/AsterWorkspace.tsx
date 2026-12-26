import './workspace.css';

import {
  ArrowPathIcon, ArrowRightIcon, BellIcon, BookOpenIcon, CheckCircleIcon, ChevronDownIcon,
  ClockIcon, DocumentTextIcon, FolderPlusIcon, PaperClipIcon, PencilSquareIcon, PlusIcon, XMarkIcon,
} from '@heroicons/react/24/outline';
import type { AsterAction, AsterProject, AsterState } from '@shared/aster';
import { useCallback, useEffect, useRef, useState } from 'react';

import { openModelSettings } from '../../services/asterSetup';
import { ConfigServiceEvent } from '../../services/config';
import { Nightscape } from './Nightscape';
import { Memory, Planner } from './Planner';
import { Review } from './Review';
import { actionError, dateLabel, dayLabels, fileName, request, type RunAction, t, type Tab,tab } from './workspace';

export default function AsterWorkspace({ onChat }: { onChat: () => void }) {
  const [state, setState] = useState<AsterState>();
  const [section, setSection] = useState<Tab>(tab.Overview);
  const [busy, setBusy] = useState<AsterAction['type']>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const lock = useRef(false);
  const revision = useRef(0);
  const page = useRef<HTMLDivElement>(null);
  const project = state?.projects.find(item => item.id === state.activeId);

  const reload = useCallback(async () => {
    if (lock.current) return;
    const id = ++revision.current;
    try {
      const next = await request({ type: 'state' });
      if (id === revision.current) setState(next);
    } catch (err) {
      if (id === revision.current) setError(actionError(err));
    }
  }, []);
  useEffect(() => {
    void reload();
    const poll = window.setInterval(() => { if (!document.hidden) void reload(); }, 45000);
    window.addEventListener('focus', reload);
    window.addEventListener(ConfigServiceEvent.Updated, reload);
    return () => {
      revision.current += 1;
      window.clearInterval(poll);
      window.removeEventListener('focus', reload);
      window.removeEventListener(ConfigServiceEvent.Updated, reload);
    };
  }, [reload]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const run: RunAction = async (action, message) => {
    if (lock.current) return null;
    lock.current = true;
    revision.current += 1;
    setBusy(action.type);
    setError('');
    setNotice('');
    try {
      const next = await request(action);
      setState(next);
      if (message) setNotice(message);
      if (action.type === 'select' || (action.type === 'create' && next.activeId !== project?.id)) {
        setSection(tab.Overview);
        page.current?.scrollTo(0, 0);
      }
      return next;
    } catch (err) {
      setError(actionError(err));
      return null;
    } finally {
      lock.current = false;
      setBusy(undefined);
    }
  };

  const create = (
    <button type="button" className="aw-button" data-testid="aster-create" onClick={() => void run({ type: 'create' })}>
      <FolderPlusIcon />{t('选择项目文件夹', 'Choose project folder')}
    </button>
  );
  const tabs = [
    { id: tab.Overview, text: t('项目概览', 'Overview'), icon: BookOpenIcon },
    { id: tab.Review, text: t('复盘', 'Review'), icon: PencilSquareIcon },
    { id: tab.Memory, text: t('项目记忆', 'Memory'), icon: DocumentTextIcon },
    { id: tab.Plan, text: t('计划与提醒', 'Schedule'), icon: BellIcon },
  ];
  const pending = state?.reminders.filter(r => r.status !== 'done' && (!r.projectId || r.projectId === project?.id)) ?? [];
  const changed = project?.sources.filter(file => file.changed && !file.missing).length ?? 0;
  const latest = project?.reports.find(report => !report.excludedFromContext);
  const confirmed = project?.reports.find(report => report.status === 'confirmed' && !report.excludedFromContext);
  const attach = () => void run({ type: 'attach' });
  const refresh = () => void run({ type: 'refresh' }, t('资料状态已更新', 'Sources refreshed'));
  return (
    <div className="aw" ref={page} data-testid="aster-page">
      <fieldset className="aw-page" disabled={!!busy} aria-busy={!!busy}>
        <header className="aw-header">
          <h1>{t('项目工作台', 'Workspace')}</h1>
          <span className="aw-grow" />
          <button type="button" className="aw-model" title={state?.model} onClick={openModelSettings}>
            <span className={'aw-dot' + (state?.model ? ' on' : '')} />
            <span>{state?.model || t('设置模型', 'Model settings')}</span>
          </button>
          {project && <div className="aw-switch">
            <select data-testid="aster-project" value={project.id} aria-label={t('切换项目', 'Switch project')}
              onChange={event => void run({ type: 'select', id: event.target.value })}>
              {state?.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select><ChevronDownIcon />
          </div>}
          {project && <button type="button" className="aw-button secondary" data-testid="aster-create"
            onClick={() => void run({ type: 'create' })}><PlusIcon />{t('新建项目', 'New project')}</button>}
        </header>

        {!state && !error && <p role="status">{t('正在打开工作台…', 'Opening workspace…')}</p>}
        {state && !project && <>
          <div className="aw-hero welcome">
            <Nightscape />
            <div className="aw-hero-text">
              <span className="aw-overline">ASTER &nbsp; / &nbsp; WORKSPACE</span>
              <h2>{t('从一个项目开始', 'Start with a project')}</h2>
              <p>{t('选好资料，生成带出处的复盘。下一次，从尚未完成的事继续。', 'Review your sources and pick up unfinished work next time.')}</p>
              <div className="aw-line">{create}<button type="button" className="aw-ghost" onClick={onChat}>{t('打开通用对话', 'Open chat')}<ArrowRightIcon /></button></div>
            </div>
          </div>
          <div className="aw-steps">
            <section><PaperClipIcon /><h3>{t('选择资料', 'Choose sources')}</h3><p>{t('只读取你挑选的文件。项目工作台不会自动扫描整个文件夹。', 'Only the files you add are read. The workspace does not scan the entire folder.')}</p></section>
            <section><BookOpenIcon /><h3>{t('逐条核对', 'Check the evidence')}</h3><p>{t('用离线摘录或自己的模型整理内容，点击引用查看文件版本和行号。', 'Use offline excerpts or your model. Inspect citations by version and line.')}</p></section>
            <section><CheckCircleIcon /><h3>{t('延续进度', 'Carry work forward')}</h3><p>{t('确认后保留待办，按周生成草稿。每份复盘都由你决定是否保存。', 'Carry forward confirmed tasks and review scheduled drafts before accepting them.')}</p></section>
          </div>
        </>}
        {state && project && <>
          {section === tab.Overview && (
            <div className="aw-hero">
              <Nightscape />
              <div className="aw-hero-text">
                <span className="aw-overline">{t('当前项目', 'ACTIVE PROJECT')}</span>
                <h2 title={project.name}>{project.name}</h2>
                <p title={project.root}>{project.root}</p>
                <div className="aw-line">
                  <button type="button" className="aw-button" onClick={() => setSection(tab.Review)}><PencilSquareIcon />
                    {latest?.status === 'draft' ? t('检查草稿', 'Review draft') : t('撰写复盘', 'Start a review')}
                  </button>
                  <button type="button" className="aw-ghost" data-testid="aster-attach" onClick={attach}><PlusIcon />{t('添加资料', 'Add files')}</button>
                </div>
              </div>
            </div>
          )}
          <nav className="aw-tabs">
            {tabs.map(item => (
              <button key={item.id} type="button" data-testid={'aster-' + item.id} aria-current={section === item.id ? 'page' : undefined}
                onClick={() => setSection(item.id)}>
                <item.icon />{item.text}
                {item.id === tab.Review && latest?.status === 'draft' && <span className="aw-dot amber" />}
              </button>
            ))}
          </nav>

          {project.issue && <p className="aw-alert">{project.issue}</p>}
          {section === tab.Overview && (
            <div className="aw-columns">
              <section className="aw-card">
                <div className="aw-line">
                  <h3>{t('本期资料', 'Sources')} <span className="aw-count">{project.sources.length}</span></h3>
                  <span className="aw-grow" />
                  <button type="button" data-testid="aster-refresh" className="aw-link" onClick={refresh}>
                    <ArrowPathIcon />{t('检查变动', 'Refresh')}
                  </button>
                </div>
                <p>{changed ? t(changed + ' 份文件新增或已更新', changed + ' new or updated files') : t('以最近一次确认的复盘为基准', 'Compared with the last confirmed review')}</p>
                <Sources project={project} run={run} />
                <button type="button" className="aw-drop" onClick={attach}>
                  <PlusIcon />{t('选择文件', 'Choose files')}
                </button>
                <p className="aw-fine">{t('项目内的 UTF-8 文本，如 .md、.txt、.ts、.py。最多 24 份，每份不超过 512 KiB。', 'Up to 24 UTF-8 project files such as .md, .txt, .ts and .py. Up to 512 KiB each.')}</p>
              </section>
              <aside className="aw-stack">
                <section className="aw-card">
                  <div className="aw-line">
                    <h3>{t('待跟进', 'Open items')} <span className="aw-count">{confirmed?.openItems.length ?? 0}</span></h3>
                    <span className="aw-grow" />
                    <button className="aw-link" type="button" onClick={() => setSection(tab.Review)}>{t('查看复盘', 'Reviews')}<ArrowRightIcon /></button>
                  </div>
                  <p>{confirmed ? dateLabel(confirmed.createdAt) : t('确认复盘后，未完成事项会显示在这里。', 'Items from your confirmed review appear here.')}</p>
                  {confirmed?.openItems.map((text, index) => <div key={index} className="aw-todo"><i />{text}</div>)}
                  {confirmed && !confirmed.openItems.length && <p>{t('上期事项已完成', 'Nothing outstanding')}</p>}
                </section>
                <section className="aw-card soft">
                  <div className="aw-line"><h3>{t('接下来', 'Up next')}</h3><span className="aw-grow" /><button type="button" onClick={() => setSection(tab.Plan)} className="aw-link">{t('管理', 'Manage')}<ArrowRightIcon /></button></div>
                  {pending.sort((a,b) => a.dueAt - b.dueAt).slice(0, 3).map(reminder => (
                    <div key={reminder.id} className="aw-row"><BellIcon /><span>{reminder.title}<small>{dateLabel(reminder.dueAt)}</small></span></div>
                  ))}
                  <div className="aw-row"><ClockIcon /><span>{t('每周复盘', 'Weekly review')}<small>{project.schedule.enabled
                    ? dayLabels()[project.schedule.weekday] + ' ' + project.schedule.time
                    : t('未安排', 'Not scheduled')}</small></span></div>
                </section>
              </aside>
            </div>
          )}
          <div key={project.id}>
            <div hidden={section !== tab.Review}><Review project={project} model={state.model} run={run} busy={busy} attach={attach} /></div>
            <div hidden={section !== tab.Memory}><Memory project={project} run={run} /></div>
            <div hidden={section !== tab.Plan}><Planner key={String(project.schedule.enabled)} project={project} state={state} run={run} /></div>
          </div>
        </>}
      </fieldset>
      {(error || notice || busy) && (
        <div className={'aw-toast' + (error ? ' bad' : '')} role={error ? 'alert' : 'status'}>
          {error || notice || (busy === 'generate' ? t('正在整理复盘…', 'Writing review…') : t('正在处理…', 'Working…'))}
          {error && <button type="button" onClick={() => { setError(''); if (!state) void reload(); }} aria-label={t('关闭', 'Close')}><XMarkIcon /></button>}
        </div>
      )}
    </div>
  );
}

function Sources({ project, run }: { project: AsterProject; run: RunAction }) {
  return <div className="aw-files">{project.sources.map(source => (
    <div key={source.path} className="aw-row">
      <div className="aw-file-icon"><DocumentTextIcon /></div>
      <span title={source.path}>{fileName(source.path)}<small>{source.path}</small></span>
      <em className={'aw-pill ' + (source.missing ? 'warn' : source.changed ? 'ok' : '')}>
        {source.missing ? t('缺失', 'Missing') : source.changed ? t('有变动', 'Changed') : t('未变', 'Same')}
      </em>
      <button className="aw-icon" type="button" title={t('移出资料清单，保留原件', 'Detach without deleting')} onClick={() => void run({ type: 'detach', id: source.path })}><XMarkIcon /></button>
    </div>
  ))}</div>;
}
