'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Shell } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useSession } from '@/components/shell';
import { Button } from '@/components/ui/button';
export default function Login() {
  const [register, setRegister] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const { refresh } = useSession(),
    router = useRouter();
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError('');
    try {
      await api('/auth/' + (register ? 'register' : 'login'), 'POST', data);
      await refresh();
      const dest = new URLSearchParams(location.search).get('next');
      router.replace(dest && /^\/(?!\/)/.test(dest) && !dest.includes('\\') ? dest : '/');
      toast.success(register ? 'Account created' : 'Welcome back');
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
      <form onSubmit={submit} className="auth-form stack">
        <Shell className="teal" size={35} />
        <div>
          <div className="kicker">STAYHUB ACCOUNT</div>
          <h1>{register ? 'Create an account' : 'Welcome back'}</h1>
          <p>
            {register
              ? 'Save your favorite hotels and reserve your next stay.'
              : 'Sign in to manage your stays and wishlist.'}
          </p>
        </div>
        {register && (
          <label>
            Full name
            <input required name="name" autoComplete="name" minLength={2} />
          </label>
        )}
        <label>
          Email address
          <input required name="email" type="email" autoComplete="email" />
        </label>
        <label>
          Password
          <input
            required
            name="password"
            type="password"
            minLength={register ? 10 : 1}
            autoComplete={register ? 'new-password' : 'current-password'}
          />
        </label>
        {!register && (
          <Link href="/forgot-password" className="text-link" style={{ alignSelf: 'flex-end' }}>
            Forgot password?
          </Link>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Button disabled={busy}>
          {busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}
        </Button>
        <button
          type="button"
          className="text-link"
          onClick={() => {
            setRegister(!register);
            setError('');
          }}
        >
          {register ? 'Already registered? Sign in' : 'New to StayHub? Create an account'}
        </button>
      </form>
    </main>
  );
}
