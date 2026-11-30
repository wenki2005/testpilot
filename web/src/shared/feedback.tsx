import { useEffect, useState } from 'react';
import './feedback.css';

export type ToastTone = 'success' | 'error' | 'info';
type ToastAction = { label: string; run: () => void };
type ToastItem = { id: number; message: string; tone: ToastTone; action?: ToastAction };
type ConfirmRequest = {
    title: string;
    description?: string;
    confirmLabel: string;
    cancelLabel?: string;
    danger?: boolean;
    resolve: (ok: boolean) => void;
};

let toastSeq = 0;
const toastListeners = new Set<(item: ToastItem) => void>();
let confirmListener: ((request: ConfirmRequest) => void) | null = null;

export function toast(message: string, options: { tone?: ToastTone; action?: ToastAction } = {}) {
    const item: ToastItem = { id: ++toastSeq, message, tone: options.tone ?? 'info', action: options.action };
    if (!toastListeners.size) return item.id;
    toastListeners.forEach(listener => listener(item));
    return item.id;
}

export function confirmAction(options: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
    if (!confirmListener) {
        const text = options.title + (options.description ? '\n' + options.description : '');
        return Promise.resolve(window.confirm(text));
    }
    return new Promise(resolve => confirmListener!({ ...options, resolve }));
}

export function FeedbackHost() {
    const [toasts, setToasts] = useState<ToastItem[]>([]);
    const [request, setRequest] = useState<ConfirmRequest | null>(null);

    useEffect(() => {
        const onToast = (item: ToastItem) => {
            setToasts(current => [...current.slice(-2), item]);
            window.setTimeout(() => setToasts(current => current.filter(entry => entry.id !== item.id)), 3600);
        };
        toastListeners.add(onToast);
        confirmListener = (next: ConfirmRequest) => setRequest(next);
        return () => {
            toastListeners.delete(onToast);
            if (confirmListener) confirmListener = null;
        };
    }, []);

    const answer = (ok: boolean) => {
        request?.resolve(ok);
        setRequest(null);
    };

    return <>
        <div className="fb-toasts" aria-live="polite" aria-atomic="false">
            {toasts.map(item => <div key={item.id} className={'fb-toast fb-' + item.tone}>
                <span className="fb-toast-text">{item.message}</span>
                {item.action && <button type="button" className="fb-toast-action" onClick={() => { item.action?.run(); setToasts(current => current.filter(entry => entry.id !== item.id)); }}>{item.action.label}</button>}
            </div>)}
        </div>
        {request && <div className="fb-mask" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) answer(false); }}>
            <div className="fb-dialog" role="dialog" aria-modal="true" aria-label={request.title}>
                <h3>{request.title}</h3>
                {request.description && <p>{request.description}</p>}
                <div className="fb-dialog-actions">
                    <button type="button" onClick={() => answer(false)}>{request.cancelLabel ?? '取消'}</button>
                    <button type="button" className={request.danger ? 'fb-danger' : 'fb-primary'} onClick={() => answer(true)}>{request.confirmLabel}</button>
                </div>
            </div>
        </div>}
    </>;
}
