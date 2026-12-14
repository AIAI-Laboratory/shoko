import React, { createContext, useContext, useState } from 'react';
import { backdropMouseDown, useEscapeDismiss } from '../hooks/useEscapeDismiss';

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
}

type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function useConfirm(): ConfirmFn {
  const fn = useContext(ConfirmContext);
  if (!fn) {
    throw new Error('useConfirm must be used within ConfirmProvider');
  }
  return fn;
}

export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<{
    opts: ConfirmOptions;
    resolve: (ok: boolean) => void;
  } | null>(null);

  const confirm: ConfirmFn = (opts) =>
    new Promise<boolean>((resolve) => {
      setState({ opts, resolve });
    });

  const handleClose = (ok: boolean) => {
    if (!state) return;
    const res = state.resolve;
    setState(null);
    res(ok);
  };

  useEscapeDismiss(!!state, () => handleClose(false));

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {state && (
        <div
          onMouseDown={backdropMouseDown(() => handleClose(false))}
          className="fixed inset-0 bg-black/30 backdrop-blur-[1px] flex items-center justify-center z-[60] p-4"
        >
          <div className="bg-white rounded-xl shadow-2xl border border-zinc-200 w-full max-w-sm overflow-hidden">
            <div className="p-5 space-y-2">
              <h3 className="text-sm font-semibold text-zinc-950">{state.opts.title}</h3>
              {state.opts.message && (
                <p className="text-xs text-zinc-600 leading-relaxed">{state.opts.message}</p>
              )}
            </div>
            <div className="px-5 py-3 bg-zinc-50 border-t border-zinc-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => handleClose(false)}
                className="h-8 px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-200/70 rounded-md cursor-pointer"
                autoFocus
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleClose(true)}
                className="h-8 px-3.5 text-xs font-medium bg-red-600 text-white hover:bg-red-700 rounded-md shadow-xs cursor-pointer"
              >
                {state.opts.confirmLabel || 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
};
