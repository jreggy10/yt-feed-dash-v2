import { dismissToast, useToast } from '../store/toast';

export function Toast() {
  const t = useToast();
  return (
    <div className={`toast${t?.visible ? ' on' : ''}${t?.action ? ' has-action' : ''}`} role="status" aria-live="polite">
      <span>{t?.text}</span>
      {t?.action ? (
        <button
          className="small toast-action"
          tabIndex={t.visible ? 0 : -1}
          onClick={() => { t.action!.run(); dismissToast(); }}
        >
          {t.action.label}
        </button>
      ) : null}
    </div>
  );
}
