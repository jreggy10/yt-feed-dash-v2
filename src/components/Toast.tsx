import { useToast } from '../store/toast';

export function Toast() {
  const msg = useToast();
  return (
    <div className={`toast${msg ? ' on' : ''}`} role="status" aria-live="polite">
      {msg?.text}
    </div>
  );
}
