/**
 * One calm confirmation dialog for the whole app, replacing the browser's
 * confirm(). Same shape as confirm(): ask, then get true/false back.
 *
 *   if (!(await confirmDialog({ title: 'حذف الباص', object: busName }))) return;
 */
export interface ConfirmOptions {
  title: string;
  /** One short line. Optional. */
  message?: string;
  /** The thing being acted on, shown in regular weight. */
  object?: string;
  confirmText?: string;
  cancelText?: string;
  /** Destructive actions get the restrained red text button. */
  destructive?: boolean;
}

export const DIALOG_EVENT = 'marsilia-confirm';

export interface DialogRequest extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    window.dispatchEvent(
      new CustomEvent<DialogRequest>(DIALOG_EVENT, { detail: { ...options, resolve } })
    );
  });
}
