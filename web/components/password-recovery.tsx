'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { KeyRound } from 'lucide-react';
import { api } from '@/lib/api';
import { Button } from './ui/button';
import { useSession } from './shell';
export function PasswordRecovery({ reset = false }: { reset?: boolean }) {
  const { refresh } = useSession();
  const [local, setLocal] = useState(false);
  const [token, setToken] = useState<string | null>(null),
    [done, setDone] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    if (reset) setToken(new URLSearchParams(location.hash.slice(1)).get('token') || '');
  }, [reset]);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError('');
    if (reset && form.get('password') !== form.get('confirm')) {
      setError('Passwords must match.');
      return;
    }
    setBusy(true);
    try {
      if (reset) {
        await api('/auth/reset-password', 'POST', { token, password: form.get('password') });
        history.replaceState(null, '', location.pathname);
        setToken('');
        await refresh();
      } else {
        const result = await api<{ delivery: string }>('/auth/forgot-password', 'POST', {
          email: form.get('email'),
        });
        setLocal(result.delivery === 'local');
      }
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-page">
      <div className="auth-image">
        <img src="/images/pool.jpg" alt="Tropical hotel pool" />
      </div>
      <div className="auth-form stack">
        <KeyRound className="teal" size={32} />
        <h1>
          {done
            ? reset
              ? 'Password updated'
              : local
                ? 'Check the local inbox'
                : 'Check your email'
            : reset
              ? 'Set a new password'
              : 'Forgot your password?'}
        </h1>
        {done ? (
          <p role="status">
            {reset
              ? 'You can now sign in with your new password.'
              : local
                ? 'For active accounts, open the latest message in the StayHub .local/mail folder. The link expires in 15 minutes.'
                : 'If your email belongs to an active account, you will receive a link valid for 15 minutes.'}
          </p>
        ) : reset && token === '' ? (
          <p>Open the link from your reset email or request another one.</p>
        ) : (
          <form className="stack" onSubmit={submit}>
            {reset ? (
              <>
                <label>
                  New password
                  <input
                    required
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={10}
                  />
                </label>
                <small>Use at least 10 characters.</small>
                <label>
                  Confirm new password
                  <input
                    name="confirm"
                    required
                    type="password"
                    autoComplete="new-password"
                    minLength={10}
                  />
                </label>
              </>
            ) : (
              <>
                <p>Enter your account email to receive a one-time reset link.</p>
                <label>
                  Email address
                  <input name="email" required type="email" autoComplete="email" />
                </label>
              </>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <Button disabled={busy || (reset && !token)}>
              {busy ? 'Please wait…' : reset ? 'Save new password' : 'Send reset link'}
            </Button>
          </form>
        )}
        {reset && !done && (
          <Link className="text-link" href="/forgot-password">
            Request another link
          </Link>
        )}
        <Link className="text-link" href="/login">
          Back to sign in
        </Link>
      </div>
    </main>
  );
}
