'use client';

import { useEffect } from 'react';
import { createPortal } from 'react-dom';

export function generationBillingOffer(error: string | null | undefined): boolean {
  return error === 'unpriced' || error === 'no_identity' || error === 'insufficient';
}

export function GenerationBillingPrompt({
  open,
  onClose,
  onLogin,
  onGuest,
  copy,
}: {
  open: boolean;
  onClose: () => void;
  onLogin: () => void;
  onGuest: () => void;
  copy: { title: string; body: string; login: string; guest: string; close: string };
}) {
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open, onClose]);

  if (!open) return null;
  const dialog = (
    <div className="fixed inset-0 z-[200] grid place-items-center bg-black/45 p-5 backdrop-blur-sm" onMouseDown={(event) => { if (event.currentTarget === event.target) onClose(); }}>
      <section className="relative w-full max-w-[430px] rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-7 text-left text-[var(--text)] shadow-[0_24px_70px_rgba(17,17,17,0.27)]" role="dialog" aria-modal="true" aria-labelledby="generation-auth-title">
        <button type="button" className="absolute right-4 top-3.5 h-8 w-8 text-2xl leading-none text-[var(--text3)]" aria-label={copy.close} onClick={onClose}>×</button>
        <h2 id="generation-auth-title" className="pr-10 text-[23px] font-semibold leading-tight">{copy.title}</h2>
        <p className="mt-2.5 text-sm leading-relaxed text-[var(--text3)]">{copy.body}</p>
        <div className="mt-6 grid gap-2.5">
          <button type="button" className="flex w-full items-center justify-center gap-2 rounded-md border border-[var(--border2)] bg-[var(--surface)] px-4 py-2.5 text-sm font-semibold" onClick={onLogin}>
            {copy.login}
          </button>
          <button type="button" className="w-full rounded-md border border-[var(--border2)] bg-[var(--surface)] px-4 py-2.5 text-sm font-semibold" onClick={onGuest}>{copy.guest}</button>
        </div>
      </section>
    </div>
  );
  if (typeof document === 'undefined') return dialog;
  return createPortal(dialog, document.body);
}
