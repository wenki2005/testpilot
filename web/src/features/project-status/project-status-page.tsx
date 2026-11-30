import { useEffect, useMemo, useState } from 'react';
import type { CaseEditorCatalog } from '../../../../src/domain/cases/case-script-contract';
import type { SystemModuleState } from '../../../../src/domain/regression/module-catalog-contract';
import { sidebarProjectEvents } from '../../shared/project-selection';
import './project-status-page.css';
import CaseEvidenceDialog from '../../shared/case-evidence-dialog';

const root = (location.pathname.startsWith('/dify/') ? '/dify' : '') + '/api/system-module-regression';
async function request<T>(path: string): Promise<T> { const response = await fetch(path); const value = await response.json(); if (!response.ok) throw Error(value.error ?? '读取项目状态失败。'); return value; }
export default function ProjectStatusPage({ systemId, onNavigate }: { systemId?: string; onNavigate: (page: 'case-scripts' | 'dify-regression') => void }) {
    const [state, setState] = useState<SystemModuleState>();
    const [catalog, setCatalog] = useState<CaseEditorCatalog>();
    const [selected, setSelected] = useState(systemId ?? '');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [rateSort, setRateSort] = useState<'none' | 'desc' | 'asc'>('none');
    const activeSystemId = selected || state?.systems[0]?.id || '';
    useEffect(() => { if (systemId && systemId !== selected) setSelected(systemId); }, [systemId]);
    useEffect(() => { let live = true; request<SystemModuleState>(root).then(next => { if (!live) return; setState(next); setSelected(current => current || next.systems[0]?.id || ''); }).catch(e => live && setError((e as Error).message)).finally(() => live && setLoading(false)); return () => { live = false; }; }, []);
    useEffect(() => { if (!activeSystemId) return; let live = true; request<CaseEditorCatalog>(root + '/case-editor?systemId=' + encodeURIComponent(activeSystemId)).then(value => live && setCatalog(value)).catch(e => live && setError((e as Error).message)); return () => { live = false; }; }, [activeSystemId]);
    useEffect(() => { if (!state) return; window.dispatchEvent(new CustomEvent(sidebarProjectEvents.state, { detail: { systems: state.systems, systemId: activeSystemId, disabled: false } })); const select = (event: Event) => setSelected((event as CustomEvent<string>).detail); window.addEventListener(sidebarProjectEvents.select, select); return () => window.removeEventListener(sidebarProjectEvents.select, select); }, [state, activeSystemId]);
    const system = state?.systems.find(item => item.id === activeSystemId);
    const modules = state?.modules.filter(item => item.systemId === activeSystemId && !item.archived) ?? [];
    const cases = catalog?.cases ?? [];
    const pending = cases.filter(item => item.scriptReview?.status === 'pending').length;
    // 待核对里还有一部分是空脚本，它们不是“核对后能跑”，而是根本没有步骤可执行
    // 每条用例取它最近一次的执行结果（跨批次合并，重跑只保留最后一次）
    const latestByCase = useMemo(() => {
        const merged = new Map<string, { status: string; at: number; detail?: string; title?: string; runId?: string; evidence?: string; moduleName?: string }>();
        const batches = (state?.batches ?? []).filter(item => item.systemId === activeSystemId && item.phase !== 'cancelled')
            .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
        for (const batch of batches) {
            const at = Date.parse(batch.updatedAt ?? batch.createdAt);
            for (const job of batch.jobs ?? []) {
                for (const result of job.results ?? []) {
                    const previous = merged.get(result.caseId);
                    if (!previous || at >= previous.at) merged.set(result.caseId, { status: result.status, at, detail: result.detail, title: result.title, runId: job.documentRunId, evidence: result.evidence, moduleName: job.moduleName });
                }
            }
        }
        return merged;
    }, [state, activeSystemId]);
    const latest = useMemo(() => {
        const tally = { passed: 0, failed: 0, blocked: 0, not_executed: 0, never: 0, at: 0 };
        const classify = (status: string) => status === 'passed' ? 'passed' : status === 'failed' || status === 'error' ? 'failed' : status === 'blocked' ? 'blocked' : 'not_executed';
        // 用用例列表里模块首次出现的顺序，module 数组自身顺序不是业务顺序
        const position = new Map<string, number>();
        for (const item of cases) if (!position.has(item.moduleId)) position.set(item.moduleId, position.size);
        const rows = modules.map(module => {
            const own = cases.filter(item => item.moduleId === module.id);
            const row = { id: module.id, name: module.name, total: own.length, passed: 0, failed: 0, blocked: 0, not_executed: 0, never: 0 };
            for (const item of own) {
                const hit = latestByCase.get(item.id);
                const key = hit ? classify(hit.status) : 'never';
                row[key] += 1;
                tally[key] += 1;
                if (hit && hit.at > tally.at) tally.at = hit.at;
            }
            return row;
        }).filter(row => row.total > 0).sort((a, b) => (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0));
        return { ...tally, rows, covered: cases.length - tally.not_executed - tally.never };
    }, [cases, modules, latestByCase]);
    const sortedRows = useMemo(() => {
        if (rateSort === 'none') return latest.rows;
        const rate = (row: typeof latest.rows[number]) => row.total ? row.passed / row.total : 0;
        return [...latest.rows].sort((a, b) => (rateSort === 'desc' ? -1 : 1) * (rate(a) - rate(b)));
    }, [latest, rateSort]);
    const showNotExecuted = latest.not_executed > 0;
    const failedCases = useMemo(() => cases
        .map(c => ({ id: c.id, title: c.title, ...(latestByCase.get(c.id) ?? {}) }))
        .filter(c => c.status === 'failed')
        .sort((a, b) => a.id.localeCompare(b.id)), [cases, latestByCase]);
    const blockedCases = useMemo(() => cases
        .map(c => ({ id: c.id, title: c.title, ...(latestByCase.get(c.id) ?? {}) }))
        .filter(c => c.status === 'blocked')
        .sort((a, b) => a.id.localeCompare(b.id)), [cases, latestByCase]);
    const passedCases = useMemo(() => cases.map(c => ({ id: c.id, title: c.title, ...(latestByCase.get(c.id) ?? {}) })).filter(c => c.status === 'passed'), [cases, latestByCase]);
    const notExecutedCases = useMemo(() => cases.map(c => ({ id: c.id, title: c.title, ...(latestByCase.get(c.id) ?? {}) })).filter(c => c.status === 'not_executed'), [cases, latestByCase]);
    const neverCases = useMemo(() => cases.map(c => ({ id: c.id, title: c.title, ...(latestByCase.get(c.id) ?? {}) })).filter(c => !latestByCase.has(c.id)), [cases, latestByCase]);
    const [otherOpen, setOtherOpen] = useState('');
    const [otherDetail, setOtherDetail] = useState<string>();
    const [failedOpen, setFailedOpen] = useState(false);
    const [failedDetail, setFailedDetail] = useState<string>();
    const [blockedOpen, setBlockedOpen] = useState(false);
    const [blockedDetail, setBlockedDetail] = useState<string>();
    const statusSegments = [
        { key: 'passed', label: '通过', className: 'passed' },
        { key: 'failed', label: '失败', className: 'failed' },
        { key: 'blocked', label: '阻塞', className: 'blocked' },
        { key: 'not_executed', label: '未执行', className: 'not-executed' },
        { key: 'never', label: '从未运行', className: 'never' }
    ] as const;
    if (loading && !state) return <section className="project-status-page"><div className="project-status-empty">正在加载…</div></section>;
    return <section className="project-status-page" aria-label="项目状态">
      <header className="project-status-top"><h1>{system?.name ?? '当前测试项目'}</h1><div className="project-status-actions"><button type="button" className="project-status-primary" onClick={() => window.location.reload()}>刷新</button></div></header>
      {error && <div className="project-status-error" role="alert">{error}</div>}
      <div className="project-status-metrics"><button type="button" onClick={() => onNavigate('case-scripts')}><strong>{cases.length || '—'}</strong><span>用例</span></button><button type="button" onClick={() => onNavigate('dify-regression')}><strong>{modules.length || '—'}</strong><span>模块</span></button><button type="button" onClick={() => onNavigate('dify-regression')}><strong>{catalog?.chains.length || '—'}</strong><span>核心链路</span></button><button type="button" className={pending ? 'warning' : ''} onClick={() => { const url = new URL(location.href); url.searchParams.set('review', 'pending'); history.replaceState(null, '', url); onNavigate('case-scripts'); }} title="只看脚本待核对的用例"><strong>{pending || 0}</strong><span>脚本待核对</span></button></div>
      <section className="project-status-panel project-status-latest" aria-label="最新测试结果">
        <div className="project-status-latest-head">
          <h3>最新测试结果</h3>
          <span className="project-status-latest-stamp">{latest.at ? `${new Date(latest.at).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}` : '还没有执行记录'}</span>
        </div>
        <div className="project-status-tiles">
          {statusSegments.filter(segment => segment.key !== 'not_executed' || latest.not_executed > 0).map(segment => {
            const clickable = latest[segment.key] > 0;
            const open = () => { if (segment.key === 'failed') setFailedOpen(true); else if (segment.key === 'blocked') setBlockedOpen(true); else setOtherOpen(segment.key); };
            return <div key={segment.key} role={clickable ? 'button' : undefined} tabIndex={clickable ? 0 : undefined} onClick={() => clickable && open()} onKeyDown={e => { if (clickable && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(); } }} className={`project-status-tile ${segment.className}${clickable ? ' project-status-tile-clickable' : ''}`}><strong>{latest[segment.key]}</strong><span>{segment.label}</span></div>;
        })}
        </div>
        
        {latest.rows.length > 0 && <table className="project-status-table">
          <thead><tr><th>模块</th><th className="ps-num">用例</th><th className="ps-num">通过</th><th className="ps-num">失败</th><th className="ps-num">阻塞</th>{showNotExecuted && <th className="ps-num">未执行</th>}<th className="ps-num">未运行</th><th className="ps-num ps-sortable" title="按通过率排序" onClick={() => setRateSort(value => value === 'none' ? 'desc' : value === 'desc' ? 'asc' : 'none')}>通过率 <span className="ps-caret">{rateSort === 'desc' ? '↓' : rateSort === 'asc' ? '↑' : '↕'}</span></th></tr></thead>
          <tbody>{sortedRows.map(row => <tr key={row.id}>
            <td>{row.name}</td><td className="ps-num">{row.total}</td>
            <td className={"ps-num " + (row.passed ? "passed" : "ps-zero")}>{row.passed}</td><td className={"ps-num " + (row.failed ? "failed" : "ps-zero")}>{row.failed}</td>
            <td className={"ps-num " + (row.blocked ? "blocked" : "ps-zero")}>{row.blocked}</td>{showNotExecuted && <td className={"ps-num " + (row.not_executed ? "not-executed" : "ps-zero")}>{row.not_executed}</td>}
            <td className={"ps-num " + (row.never ? "never" : "ps-zero")}>{row.never}</td>
            <td className="ps-num"><span className="ps-rate"><span className="ps-rate-track"><i style={{ width: (row.total ? Math.round((row.passed / row.total) * 100) : 0) + "%" }}/></span><b>{row.total ? Math.round((row.passed / row.total) * 100) : 0}%</b></span></td>
          </tr>)}</tbody>
        </table>}
      </section>
      {otherOpen && (() => { const list = otherOpen === 'passed' ? passedCases : otherOpen === 'not_executed' ? notExecutedCases : neverCases; const title = otherOpen === 'passed' ? '通过用例' : otherOpen === 'not_executed' ? '未执行用例' : '从未运行用例'; return <div className="ps-mask" role="presentation" onClick={() => { setOtherOpen(''); setOtherDetail(undefined); }}>
        <div className="ps-modal" role="dialog" aria-label={title} onClick={e => e.stopPropagation()}>
          <header><h3>{title} <span className={'ps-tag ' + (otherOpen === 'passed' ? 'pass' : 'never')}>{list.length} 条</span></h3><button type="button" onClick={() => { setOtherOpen(''); setOtherDetail(undefined); }}>关闭</button></header>
          <div className="ps-body"><table className="ps-table"><thead><tr><th style={{ width: 84 }}>编号</th><th>用例</th><th style={{ width: 190 }}>结果</th><th style={{ width: 60 }}/></tr></thead><tbody>
            {list.map(item => <tr key={item.id}><td>{item.id.replace('xmind-', '')}</td><td>{item.title}</td><td className={otherOpen === 'passed' ? 'ps-reason ps-pass' : 'ps-reason'}>{otherOpen === 'passed' ? '通过' : (item.detail ?? '—')}</td><td><button type="button" className="ps-link" onClick={() => setOtherDetail(item.id)}>查看</button></td></tr>)}
          </tbody></table></div>
          <footer><span>共 {list.length} 条</span></footer>
        </div>
      </div>; })()}
      {otherDetail && <CaseEvidenceDialog
        cases={(otherOpen === 'passed' ? passedCases : otherOpen === 'not_executed' ? notExecutedCases : neverCases).map(row => ({ id: row.id, title: row.title, status: row.status ?? (otherOpen === 'never' ? 'not_executed' : otherOpen), moduleName: row.moduleName, at: row.at ?? 0, detail: otherOpen === 'passed' ? '通过' : row.detail, ...(row.runId && row.evidence ? { evidenceUrl: `${root}/evidence/${row.runId}/${row.evidence}` } : {}) }))}
        index={0}
        onChange={() => undefined}
        onClose={() => setOtherDetail(undefined)}
      />}
      {failedOpen && <div className="ps-mask" role="presentation" onClick={() => { setFailedOpen(false); setFailedDetail(undefined); }}>
        <div className="ps-modal" role="dialog" aria-label="失败用例" onClick={e => e.stopPropagation()}>
          <header><h3>失败用例 <span className="ps-tag fail">{failedCases.length} 条</span></h3><button type="button" onClick={() => { setFailedOpen(false); setFailedDetail(undefined); }}>关闭</button></header>
          <div className="ps-body">
            <table className="ps-table">
              <thead><tr><th style={{ width: 84 }}>编号</th><th>用例</th><th style={{ width: 190 }}>失败原因</th><th style={{ width: 60 }}/></tr></thead>
              <tbody>
                {failedCases.map(item => <tr key={item.id}>
                  <td>{item.id.replace('xmind-', '')}</td>
                  <td>{item.title}</td>
                  <td className="ps-reason">{item.detail ?? '—'}</td>
                  <td><button type="button" className="ps-link" onClick={() => setFailedDetail(item.id)}>查看</button></td>
                </tr>)}
              </tbody>
            </table>
          </div>
          <footer><span>共 {failedCases.length} 条</span></footer>
        </div>
      </div>}
      {blockedOpen && <div className="ps-mask" role="presentation" onClick={() => { setBlockedOpen(false); setBlockedDetail(undefined); }}>
        <div className="ps-modal" role="dialog" aria-label="阻塞用例" onClick={e => e.stopPropagation()}>
          <header><h3>阻塞用例 <span className="ps-tag block">{blockedCases.length} 条</span></h3><button type="button" onClick={() => { setBlockedOpen(false); setBlockedDetail(undefined); }}>关闭</button></header>
          <div className="ps-body">
            <table className="ps-table">
              <thead><tr><th style={{ width: 84 }}>编号</th><th>用例</th><th style={{ width: 190 }}>阻塞原因</th><th style={{ width: 60 }}/></tr></thead>
              <tbody>
                {blockedCases.map(item => <tr key={item.id}>
                  <td>{item.id.replace('xmind-', '')}</td>
                  <td>{item.title}</td>
                  <td className="ps-reason ps-block-reason">{item.detail ?? '—'}</td>
                  <td><button type="button" className="ps-link" onClick={() => setBlockedDetail(item.id)}>查看</button></td>
                </tr>)}
              </tbody>
            </table>
          </div>
          <footer><span>共 {blockedCases.length} 条</span></footer>
        </div>
      </div>}
      {blockedDetail && <CaseEvidenceDialog
        cases={blockedCases.map(row => ({ id: row.id, title: row.title, status: 'blocked', moduleName: row.moduleName, at: row.at ?? 0, detail: row.detail, ...(row.runId && row.evidence ? { evidenceUrl: `${root}/evidence/${row.runId}/${row.evidence}` } : {}) }))}
        index={Math.max(0, blockedCases.findIndex(c => c.id === blockedDetail))}
        onChange={next => setBlockedDetail(blockedCases[next]?.id)}
        onClose={() => setBlockedDetail(undefined)}
      />}
      {failedDetail && <CaseEvidenceDialog
        cases={failedCases.map(row => ({ id: row.id, title: row.title, status: 'failed', moduleName: row.moduleName, at: row.at ?? 0, detail: row.detail, ...(row.runId && row.evidence ? { evidenceUrl: `${root}/evidence/${row.runId}/${row.evidence}` } : {}) }))}
        index={Math.max(0, failedCases.findIndex(c => c.id === failedDetail))}
        onChange={next => setFailedDetail(failedCases[next]?.id)}
        onClose={() => setFailedDetail(undefined)}
      />}
    </section>;
}
