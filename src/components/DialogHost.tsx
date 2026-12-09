import { useEffect, useState } from 'react';
import { DIALOG_EVENT, type DialogRequest } from '../services/dialog';
import ConfirmModal from './ConfirmModal';

/** Mounted once in App. Shows whatever confirmDialog() asked for. */
export default function DialogHost() {
  const [queue, setQueue] = useState<DialogRequest[]>([]);

  useEffect(() => {
    const onAsk = (e: Event) => {
      const detail = (e as CustomEvent<DialogRequest>).detail;
      if (detail) setQueue((q) => [...q, detail]);
    };
    window.addEventListener(DIALOG_EVENT, onAsk);
    return () => window.removeEventListener(DIALOG_EVENT, onAsk);
  }, []);

  const current = queue[0];
  const close = (ok: boolean) => {
    if (!current) return;
    current.resolve(ok);
    setQueue((q) => q.slice(1));
  };

  return (
    <ConfirmModal
      isOpen={!!current}
      title={current?.title}
      message={current?.message}
      object={current?.object}
      confirmText={current?.confirmText}
      cancelText={current?.cancelText}
      destructive={current?.destructive}
      onConfirm={() => close(true)}
      onCancel={() => close(false)}
    />
  );
}
