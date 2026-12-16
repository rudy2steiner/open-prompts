'use client';

import { useEffect, useRef, useState } from 'react';
import { signIn } from 'next-auth/react';
import { useLocale, useTranslations } from 'next-intl';
import { FcGoogle } from 'react-icons/fc';
import { FiEye, FiEyeOff } from 'react-icons/fi';
import { OPEN_PROMPTS_LOGO_DATA_URL } from './open-prompts-logo';

type Step = 'login' | 'register' | 'verify' | 'forgot' | 'recover' | 'change';

export function SignInDialog({ open, signup, onClose }: { open: boolean; signup?: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  if (!open) return null;
  return (
    <dialog ref={dialog} onCancel={onClose} aria-labelledby="auth-title"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      className="m-auto max-h-[94dvh] max-w-[94vw] rounded-2xl bg-transparent p-0 backdrop:bg-black/45 backdrop:backdrop-blur-sm">
      <AuthForm signup={signup} onClose={onClose} />
    </dialog>
  );
}

async function post(path: string, body: object) {
  return fetch('/api/auth/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
}

export function AuthForm({ signup, onClose, callbackUrl, fallback, authError }: {
  signup?: boolean; onClose?: () => void; callbackUrl?: string; fallback?: string; authError?: boolean;
}) {
  const t = useTranslations('OpenPrompts.login');
  const locale = useLocale();
  const [step, setStep] = useState<Step>(signup ? 'register' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [ticket, setTicket] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [message, setMessage] = useState(authError ? t('errorGeneric') : '');
  const auth = step === 'login' || step === 'register';
  const checking = step === 'verify' || step === 'recover';
  const registering = step === 'register' || step === 'verify';
  const target = () => callbackUrl || window.location.href;
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  function go(next: Step, notice = '') {
    setStep(next);
    setVisible(false);
    setMessage(notice);
    setCode('');
    if (next !== 'verify') setPassword('');
    if (next !== 'change') setTicket('');
  }

  async function login() {
    const result = await signIn('credentials', { email, password, redirect: false, callbackUrl: target() });
    if (!result?.ok || result.error) return go('login', t('errorCredentials'));
    window.location.assign(result.url || target());
  }

  async function submit(resend = false) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      if ((step === 'register' || step === 'change') && new TextEncoder().encode(password).length > 72) {
        return setMessage(t('passwordRule'));
      }
      if (step === 'login') return await login();
      if (step === 'register' || step === 'forgot' || resend) {
        const result = await post('email-code', { email, locale, purpose: registering ? 'register' : 'reset' });
        if (!result.ok) return setMessage(result.status === 429 ? t('slowDown') : t('errorGeneric'));
        setSeconds(60);
        return go(registering ? 'verify' : 'recover');
      }
      const action = step === 'verify' ? 'register' : step === 'recover' ? 'reset' : 'ticket';
      const result = await post('register', { email, action, code: ticket || code, password });
      if (result.status === 409) return go('login', t('existing'));
      if (!result.ok) {
        if (step === 'change') return go('forgot', t('badCode'));
        return setMessage(result.status === 400 ? t('badCode') : t('errorGeneric'));
      }
      if (step === 'recover') {
        setTicket((await result.json()).ticket);
        return go('change');
      }
      if (step === 'change') return go('login', t('resetDone'));
      await login();
    } catch {
      setMessage(t('errorGeneric'));
    } finally {
      setBusy(false);
    }
  }

  const input = 'mt-1.5 h-12 w-full rounded-xl border border-[var(--border2)] bg-[var(--surface)] px-3 text-base font-normal outline-none focus:border-[var(--amber)]';
  const link = 'text-sm font-semibold text-[var(--amber2)] hover:underline';
  const title = checking ? t('magicTitle') : step === 'login' ? t('welcomeBack') : registering ? t('submitRegister') : t('reset');
  return (
    <section className="relative w-[410px] max-w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-6 py-7 text-center text-[var(--text)] sm:px-8">
      <button type="button" aria-label={t('close')} onClick={() => onClose ? onClose() : window.location.assign(fallback || '/')}
        className="absolute right-3 top-3 h-8 w-8 text-2xl text-[var(--text3)]">×</button>
      {!auth && <button type="button" disabled={busy} aria-label={t('back')} className="absolute left-3 top-3 h-8 w-8 text-xl"
        onClick={() => go(registering ? 'register' : step === 'forgot' ? 'login' : 'forgot')}>←</button>}
      <img src={OPEN_PROMPTS_LOGO_DATA_URL} alt="" width={34} height={39} className="mx-auto" />
      <h2 id="auth-title" className="mb-5 mt-3 font-serif text-2xl font-semibold">{title}</h2>
      {auth && <button type="button" disabled={busy} onClick={() => void signIn('google', { callbackUrl: target() })}
        className="mb-5 flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-[var(--border2)] text-sm font-semibold hover:border-[var(--amber)]">
        <FcGoogle size={20} />{t('oauthGoogle')}
      </button>}
      <form onSubmit={e => { e.preventDefault(); void submit(); }}>
        <fieldset disabled={busy} className="grid min-w-0 gap-4 text-left text-sm font-medium">
          {(auth || step === 'forgot') && <label>{t('labelEmail')}
            <input className={input} type="email" autoComplete="email" required maxLength={254} value={email}
              onChange={e => setEmail(e.target.value)} placeholder={t('emailPlaceholder')} />
          </label>}
          {(auth || step === 'change') && <label>{t('labelPassword')}
            <span className="relative block">
              <input className={input + ' pr-12'} type={visible ? 'text' : 'password'} minLength={8} required
                autoComplete={step === 'login' ? 'current-password' : 'new-password'} value={password}
                onChange={e => setPassword(e.target.value)} placeholder={step === 'login' ? t('passwordPlaceholder') : t('passwordRule')} />
              <button type="button" aria-label={t('labelPassword')} aria-pressed={visible} onClick={() => setVisible(!visible)}
                className="absolute bottom-0 right-0 grid h-12 w-12 place-items-center text-[var(--text3)]">{visible ? <FiEyeOff /> : <FiEye />}</button>
            </span>
          </label>}
          {step === 'login' && <button type="button" className={link + ' justify-self-end'} onClick={() => go('forgot')}>{t('forgot')}</button>}
          {checking && <>
            <p className="break-all text-center text-[var(--text2)]">{email}</p>
            <input aria-label={t('magicTitle')} className={input + ' text-center text-2xl tracking-[.4em]'} inputMode="numeric"
              autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={e => setCode(e.target.value)} placeholder="000000" />
          </>}
          {message && <p role="alert" className="text-center text-[var(--text2)]">{message}</p>}
          <button type="submit" className="h-12 rounded-xl bg-[#f4ad35] font-semibold text-[#211e19] hover:bg-[#ffbc4d] disabled:opacity-60">
            {busy ? t('submitBusy') : step === 'login' ? t('submitLogin') : step === 'forgot' ? t('sendCode') :
              step === 'change' ? t('reset') : checking ? t('verify') : t('submitRegister')}
          </button>
          {checking && <button type="button" disabled={seconds > 0} className={link + ' disabled:opacity-60'} onClick={() => void submit(true)}>
            {t('magicResend')} {seconds > 0 && seconds + 's'}
          </button>}
        </fieldset>
      </form>
      {auth && <p className="mt-5 text-sm text-[var(--text2)]">
        {registering ? t('switchToLogin') : t('switchToRegister')}{' '}
        <button type="button" disabled={busy} className={link} onClick={() => go(registering ? 'login' : 'register')}>
          {registering ? t('submitLogin') : t('tabRegister')}
        </button>
      </p>}
      {registering && <p className="mt-4 text-xs text-[var(--text3)]">{t('disclaimer')}</p>}
    </section>
  );
}
