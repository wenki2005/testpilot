import { confirmAction } from '../../../shared/feedback';
import { useEffect, useRef, useState } from 'react';
import { coreChainStatus, type CoreState, type CoreRun, type CoreStatus } from '../../../../../src/domain/regression/core-chain-definitions';
import './core-chains.css';
import CoreChainResults from './core-chain-results';
const root = '/api/system-module-regression/core-chains', names: Record<CoreStatus, string> = { passed: '通过', failed: '失败', blocked: '阻塞', not_executed: '未执行' }, active = (r: CoreRun) => ['queued', 'running', 'awaiting-login'].includes(r.phase);
async function api<T>(url: string, body?: unknown): Promise<T> {
    const r = await fetch(root + url, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), v = await r.json();
    if (!r.ok)
        throw Error(v.error ?? '核心链路操作未完成。');
    return v;
}
export default function DepartmentCoreChains({ systemId, occupied, state, run, onRun, onRefresh, onBar }: {
    systemId: string;
    occupied: boolean;
    state?: CoreState;
    run?: CoreRun;
    onRun: (id: string) => void;
    onRefresh: () => Promise<void>;
    onBar?: (bar: { count: number; steps: number; canRun: boolean; label: string; run: () => void }) => void;
}) {
    const [error, setError] = useState(''), [busy, setBusy] = useState(false), [selected, setSelected] = useState<string[]>([]), [expanded, setExpanded] = useState('');
    const running = state?.runs.find(active), historical = !!run, blocked = occupied || !!running || busy;
    const definitions = run?.chains ?? state?.definitions ?? [];
    const selectedSteps = definitions.filter(c => selected.includes(c.id)).reduce((n, c) => n + c.steps.length, 0);
    const runSelected = () => void perform(async () => { const next = await api<CoreRun>('/runs', { systemId, chainIds: selected, requestId: crypto.randomUUID() }); onRun(next.id); });
    const runSelectedRef = useRef(runSelected);
    runSelectedRef.current = runSelected;
    useEffect(() => { onBar?.({ count: selected.length, steps: selectedSteps, canRun: !blocked && !!state?.supported && selected.length > 0, label: running ? '正在运行' : historical ? '按此范围重新运行' : '开始运行', run: () => runSelectedRef.current() }); }, [selected.length, selectedSteps, blocked, state?.supported, running?.id, historical, onBar]);
    useEffect(() => { setSelected((run?.chains ?? state?.definitions ?? []).map(c => c.id)); setExpanded(''); }, [systemId, run?.id, !!state]);
    async function perform(fn: () => Promise<void>) {
        if (busy)
            return;
        setBusy(true);
        setError('');
        try {
            await fn();
            await onRefresh();
        }
        catch (e) {
            setError((e as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return <section className="core-journeys" aria-label="核心用例链路">
  <div className="sm-heading"><h2>{historical ? '本批次链路' : '链路'}</h2></div>
  {error && <p className="sm-error" role="alert">{error}</p>}
  {state && !state.supported && <p className="sm-error">请先选择部门申样测试系统并绑定测试数据库。</p>}
  {running && <section className="sm-progress sm-live-progress" aria-label="当前运行状态">
    <div className="sm-live-meter"><span>{(() => { const chain = run?.chains.find(c => c.steps.some(s => s.startedAt && !s.finishedAt)); const step = chain?.steps.find(s => s.startedAt && !s.finishedAt); const index = chain && step ? chain.steps.indexOf(step) + 1 : 0; const startedAt = run?.createdAt ? Date.parse(run.createdAt) : null; const spent = startedAt ? Math.max(0, Math.floor((Date.now() - startedAt) / 1000)) : null; const elapsed = spent === null ? '' : ' · 已用 ' + Math.floor(spent / 60) + ':' + String(spent % 60).padStart(2, '0'); return chain ? `正在运行：${chain.title} · 第 ${index}/${chain.steps.length} 步 ${step?.title ?? ''}${elapsed}` : running.message; })()}</span><progress aria-label="核心链路进度" value={(run?.chains ?? []).reduce((n, c) => n + c.steps.filter(s => s.finishedAt).length, 0)} max={(run?.chains ?? []).reduce((n, c) => n + c.steps.length, 0) || 1}/></div>
    <div className="sm-live-actions">{running.phase === 'awaiting-login' && <button disabled={busy} onClick={() => void perform(async () => { await api('/runs/' + running.id + '/continue', {}); })}>我已登录</button>}<button disabled={busy} onClick={() => { void (async () => { const ok = await confirmAction({ title: '停止本次运行？', description: '已产生的运行结果会保留，可在运行报告里查看。', confirmLabel: '停止运行', cancelLabel: '继续运行', danger: true }); if (!ok) return; await perform(async () => { await api('/runs/' + running.id + '/cancel', {}); }); })(); }}>停止运行</button></div>
  </section>}
  <div className="sm-table"><table><thead><tr><th><input type="checkbox" aria-label="选择全部核心链路" disabled={blocked || historical} checked={definitions.length > 0 && definitions.every(c => selected.includes(c.id))} onChange={e => setSelected(e.target.checked ? definitions.map(c => c.id) : [])}/></th><th>链路</th><th>步骤</th><th>运行结果</th><th>操作</th></tr></thead><tbody>
   {definitions.map((chain, index) => { const actual = run?.chains.find(c => c.id === chain.id), status = actual ? coreChainStatus(actual) : 'not_executed', passed = actual?.steps.filter(s => s.status === 'passed').length ?? 0, first = actual?.steps.find(s => s.status !== 'passed'), working = !!running && run?.id === running.id && first?.startedAt && !first.finishedAt; return <tr key={chain.id}><td><input type="checkbox" aria-label={'选择链路' + chain.title} checked={selected.includes(chain.id)} disabled={blocked || historical} onChange={e => setSelected(ids => e.target.checked ? [...ids, chain.id] : ids.filter(id => id !== chain.id))}/></td><td><button className="core-chain-name" title="查看链路步骤" aria-expanded={expanded === chain.id} onClick={() => setExpanded(expanded === chain.id ? '' : chain.id)}><span>{index + 1}.</span>{chain.title}</button></td><td><div className="core-step-segs" aria-label={'共 ' + chain.steps.length + ' 步'}>{chain.steps.map((step, stepIndex) => { const stepStatus = actual?.steps[stepIndex]?.status ?? 'not_executed'; return <i key={stepIndex} className={'core-step-seg ' + stepStatus} title={stepIndex + 1 + '. ' + step.title + ' · ' + names[stepStatus]}/>; })}</div></td><td><strong>{passed} / {chain.steps.length} 通过</strong><div className="core-step-summary">{working ? '正在核验：' + first.title : ''}</div>{(actual || working) && <span className={'sm-badge sm-' + (working ? 'not_executed' : status)}>{working ? '运行中' : names[status]}</span>}</td><td><button className="sm-link" onClick={() => setExpanded(chain.id)}>查看用例</button></td></tr>; })}
   {!state && <tr><td colSpan={5}>正在加载核心链路…</td></tr>}
  </tbody></table></div>

  {expanded && <CoreChainResults chainId={expanded} definitions={definitions} run={run} onClose={() => setExpanded('')}/>}
 </section>;
}
