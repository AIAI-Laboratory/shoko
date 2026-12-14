import { useEffect, useRef } from 'react';

type CloseFn = () => void;

const stack: CloseFn[] = [];
let listening = false;

function handleKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape' && stack.length > 0) {
    e.preventDefault();
    const top = stack[stack.length - 1];
    top();
  }
}

function ensureListener() {
  if (!listening) {
    window.addEventListener('keydown', handleKeyDown);
    listening = true;
  }
}

/**
 * Registers an Escape-key dismiss handler in a LIFO stack so nested modals/drawers
 * always close from topmost to bottommost.
 */
export function useEscapeDismiss(active: boolean, onClose: CloseFn) {
  const cbRef = useRef(onClose);
  cbRef.current = onClose;

  useEffect(() => {
    if (!active) return;
    ensureListener();
    const wrapper: CloseFn = () => cbRef.current();
    stack.push(wrapper);
    return () => {
      const idx = stack.lastIndexOf(wrapper);
      if (idx !== -1) stack.splice(idx, 1);
    };
  }, [active]);
}

/**
 * Backdrop onMouseDown helper: closes only when clicking directly on the backdrop
 * (never when dragging text selection from inside the modal out to the backdrop).
 */
export function backdropMouseDown(onClose: CloseFn) {
  return (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };
}
