import { ArrowTopRightOnSquareIcon, CheckIcon, DocumentTextIcon, PencilSquareIcon, SparklesIcon } from '@heroicons/react/24/outline';
import type { AsterAction, AsterProject, AsterReport } from '@shared/aster';
import { useState } from 'react';

import { openModelSettings } from '../../services/asterSetup';
import { dateLabel, fileName, type RunAction, t } from './workspace';

interface ReviewProps {
  project: AsterProject; model: string; run: RunAction; busy?: AsterAction['type']; attach: () => void;
}

export function Review({ project, model, run, busy, attach }: ReviewProps) {
  const [query, setQuery] = useState('');
  const [local, setLocal] = useState(false);
  const [selection, setSelection] = useState('');
  const current = project.reports.find(report => report.id === selection) ?? project.reports[0];
  const prior = project.reports.find(report => report.status === 'confirmed' && !report.excludedFromContext);
  const missing = project.sources.some(source => source.missing);
  const usable = project.sources.length > 0;
  const offline = local || !model;

  return <div className="aw-stack">
    <form className="aw-card" onSubmit={async event => {
      event.preventDefault();
      const next = await run({ type: 'generate', query: query.trim(), local: offline });
      if (next) setSelection('');
    }}>
      <div className="aw-line">
        <h3>{t('生成本期复盘', 'Generate a review')}</h3>
        <span className="aw-grow" />
        <label className="aw-check"><input type="checkbox" data-testid="aster-local" checked={offline}
          onChange={event => !model ? openModelSettings() : setLocal(event.target.checked)} />
          {t('离线摘录', 'Offline excerpts')}</label>
      </div>
      <div className="aw-line aw-gap">
        <input className="aw-grow" data-testid="aster-query" maxLength={1600} value={query} onChange={e => setQuery(e.target.value)}
          aria-label={t('复盘重点', 'Focus')} placeholder={t('本次重点，例如搜索功能的发布进展（可选）', 'What should this review focus on? (optional)')} />
        {usable
          ? <button type="submit" className="aw-button" data-testid="aster-generate" disabled={missing}><SparklesIcon />
            {busy === 'generate' ? t('生成中…', 'Working…') : t('生成草稿', 'Generate draft')}</button>
          : <button type="button" className="aw-button" onClick={attach}>{t('添加资料', 'Add files')}</button>}
      </div>
      {missing && <p className="aw-alert">{t('请先到项目概览移出或恢复缺失资料。', 'Remove or restore missing files in Overview first.')}</p>}
      <p className="aw-fine">
        {offline ? t('仅在本机整理摘录，无需网络。', 'Excerpts are prepared on this device without a network connection.')
          : t('所选片段、确认记忆、上期摘要与待办会发给当前模型 ', 'Selected excerpts, confirmed notes, prior summary and open items go to ') + model}
        {prior && <span> · {t('延续自 ', 'Carry over from ')}{dateLabel(prior.createdAt)} ({prior.openItems.length})</span>}
      </p>
    </form>
    {current ? <div>
      <div className="aw-line aw-history">
        <h3>{t('复盘记录', 'Reviews')}</h3>
        <span className="aw-grow" />
        <select aria-label={t('历史复盘', 'History')} value={current.id} onChange={e => setSelection(e.target.value)}>
          {project.reports.map((report,index) => <option value={report.id} key={report.id}>
            {'#' + (project.reports.length - index)} · {dateLabel(report.createdAt)} · {report.status === 'draft' ? t('草稿', 'Draft') : t('已确认', 'Confirmed')}
          </option>)}
        </select>
      </div>
      <ReportEditor key={current.id + current.status} report={current} latest={current.id === project.reports[0]?.id} run={run} />
    </div> : <div className="aw-card aw-empty">
      <DocumentTextIcon /><h3>{t('第一份复盘会出现在这里', 'Your first review will appear here')}</h3>
      <p>{t('从资料中提取事实，核对引用后再确认。原文件保持不变。', 'Verify the facts and citations before accepting the draft. Your originals stay intact.')}</p>
    </div>}
  </div>;
}

function ReportEditor({ report, latest, run }: { report: AsterReport; latest: boolean; run: RunAction }) {
  const confirmed = report.status === 'confirmed';
  const draft = !confirmed && latest && !report.excludedFromContext;
  const [body, setBody] = useState(report.body);
  const [items, setItems] = useState(report.openItems.join('\n'));
  const [edit, setEdit] = useState(false);
  const [selected, setSelected] = useState(report.evidence[0]?.id);
  const evidence = report.evidence.find(item => item.id === selected);
  const confirm = async () => {
    const openItems = items.split('\n').map(line => line.trim()).filter(Boolean);
    await run({ type: 'confirm', id: report.id, body: body.trim(), openItems }, t('已保存到独立成果目录', 'Saved to the separate output folder'));
  };
  const textParts = body.split(/(\[E\d+\])/g);
  return <div className="aw-columns">
    <section className="aw-card">
      <div className="aw-line">
        <em className={'aw-pill ' + (draft ? 'warn' : 'ok')}>{confirmed ? t('已确认', 'Confirmed') : draft ? t('待确认', 'Draft') : t('历史草稿', 'Archived draft')}</em>
        <span className="aw-sub aw-grow">{report.engine}</span>
        {draft && <button type="button" className="aw-link" data-testid="aster-edit" onClick={() => setEdit(!edit)}>
          <PencilSquareIcon />{edit ? t('预览', 'Preview') : t('编辑正文', 'Edit')}</button>}
      </div>
      {edit ? <textarea data-testid="aster-body" className="aw-gap" rows={10} maxLength={24000} value={body} onChange={e => setBody(e.target.value)} />
        : <div data-testid="aster-body" className="aw-prose">{textParts.map((part, index) => {
          const id = part.slice(1, -1);
          const source = index % 2 ? report.evidence.find(item => item.id === id) : undefined;
          return source ? <button type="button" key={index} className={'aw-cite' + (source.stale ? ' stale' : '')}
            onClick={() => setSelected(id)}>{part}</button> : part;
        })}</div>}
      {draft && report.evidence.some(item => item.stale) && <p className="aw-alert">{t('引用已失效，请重新生成。', 'Regenerate this draft to refresh stale citations.')}</p>}
      <label className="aw-label">{t('带到下一期的事项', 'Carry forward')}
        {draft
          ? <textarea data-testid="aster-open-items" rows={3} value={items}
            placeholder={t('每行一项，已完成的事项可直接移除', 'One per line. Remove completed items.')} onChange={e => setItems(e.target.value)} />
          : <span className="aw-pre">{items || t('暂无待办', 'None')}</span>}
      </label>
      {draft
        ? <button type="button" data-testid="aster-confirm" className="aw-button aw-gap" disabled={!body.trim() || report.evidence.some(item => item.stale)} onClick={confirm}>
          <CheckIcon />{t('确认并保存', 'Confirm and save')}</button>
        : confirmed && <button type="button" className="aw-link aw-gap" data-testid="aster-open" onClick={() => void run({ type: 'open', id: report.id })}>
          <ArrowTopRightOnSquareIcon />{t('打开复盘文件', 'Open file')}</button>}
    </section>
    <aside className="aw-card aw-sources">
      <h3>{t('引用依据', 'Evidence')} <span className="aw-count">{report.evidence.length}</span></h3>
      {!evidence && <p>{t('当前没有可定位的引用，请人工核对。', 'No locatable citations. Please verify manually.')}</p>}
      {evidence && <>
        <div className="aw-chips">
          {report.evidence.map(item => <button key={item.id} type="button" data-testid="aster-evidence" title={item.path}
            aria-pressed={item.id === selected} onClick={() => setSelected(item.id)}>{item.id}{item.stale ? ' !' : ''}</button>)}
        </div>
        <h4 title={evidence.path}>{fileName(evidence.path)}</h4>
        <p className="aw-fine">{evidence.path}</p>
        <p className="aw-fine" title={evidence.version}>L{evidence.start}–{evidence.end} · {t('版本 ', 'Revision ')}{evidence.version.slice(0, 12)}</p>
        {evidence.stale && <p className="aw-alert">{t('来源发生变化，下方是生成时的内容。', 'The source changed. This is the original excerpt.')}</p>}
        <blockquote data-testid="aster-quote">{evidence.text}</blockquote>
      </>}
    </aside>
  </div>;
}
