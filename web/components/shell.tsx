'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Shell,
  Heart,
  Compass,
  BriefcaseBusiness,
  UserRound,
  LogOut,
  Menu,
  X,
  MapPinned,
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { api, type Hotel, type User } from '@/lib/api';
import { Button } from './ui/button';
type Session = {
  user: User | null;
  ready: boolean;
  refresh: () => Promise<void>;
  saved: Set<string>;
  toggle: (id: string) => Promise<void>;
};
const Context = createContext<Session>(null!);
export const useSession = () => useContext(Context);
export function Brand() {
  return (
    <Link className="brand" href="/" aria-label="StayHub home">
      <Shell aria-hidden="true" size={33} strokeWidth={1.55} />
      StayHub<span>.</span>
    </Link>
  );
}
export function ShellLayout({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null),
    [ready, setReady] = useState(false),
    [saved, setSaved] = useState(new Set<string>()),
    [open, setOpen] = useState(false);
  const pathname = usePathname(),
    router = useRouter();
  async function refresh() {
    try {
      const u = await api<User>('/auth/me');
      setUser(u);
      setSaved(new Set((await api<Hotel[]>('/wishlist')).map((h) => h.id)));
    } catch {
      setUser(null);
      setSaved(new Set());
    } finally {
      setReady(true);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  useEffect(() => {
    setOpen(false);
  }, [pathname]);
  async function toggle(id: string) {
    if (!user) {
      router.push('/login?next=' + encodeURIComponent(location.pathname + location.search));
      return;
    }
    try {
      const exists = saved.has(id);
      await api('/wishlist/' + id, exists ? 'DELETE' : 'PUT');
      setSaved((previous) => {
        const copy = new Set(previous);
        if (exists) copy.delete(id);
        else copy.add(id);
        return copy;
      });
      toast.success(exists ? 'Removed from wishlist' : 'Saved to wishlist');
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  const links = [
    { href: '/', label: 'Explore', Icon: Compass },
    { href: '/directory', label: 'Hotel directory', Icon: MapPinned },
    { href: '/wishlist', label: 'Wishlist', Icon: Heart },
    { href: '/trips', label: 'My trips', Icon: BriefcaseBusiness },
  ];
  return (
    <Context.Provider value={{ user, ready, refresh, saved, toggle }}>
      <header className="site-header">
        <div className="nav-inner">
          <Brand />
          <nav className={open ? 'main-nav is-open' : 'main-nav'} aria-label="Main navigation">
            {links.map(({ href, label, Icon }) => (
              <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined}>
                <Icon size={16} />
                {label}
              </Link>
            ))}
            {user?.role === 'ADMIN' && <Link href="/admin">Admin</Link>}
          </nav>
          <div className="account">
            {user ? (
              <>
                <span>{user.name.split(' ')[0]}</span>
                <button
                  className="icon-btn"
                  aria-label="Sign out"
                  onClick={async () => {
                    try {
                      await api('/auth/logout', 'POST');
                      await refresh();
                      router.push('/');
                    } catch (e) {
                      toast.error((e as Error).message);
                    }
                  }}
                >
                  <LogOut size={17} />
                </button>
              </>
            ) : (
              <Button asChild size="sm">
                <Link href="/login">
                  <UserRound size={15} />
                  Sign in
                </Link>
              </Button>
            )}
            <button
              className="mobile-menu icon-btn"
              aria-label="Toggle navigation"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              {open ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      {children}
      <footer className="footer">
        <Brand />
        <span>Indonesian stays, thoughtfully selected.</span>
        <Link href="/trips">My trips</Link>
      </footer>
      <Toaster position="bottom-right" richColors />
    </Context.Provider>
  );
}
export function Skeleton() {
  return (
    <div className="cards" aria-label="Loading stays" role="status">
      {[0, 1, 2].map((n) => (
        <div className="skeleton" key={n} />
      ))}
    </div>
  );
}
export function SignInPrompt({ title }: { title: string }) {
  const path = usePathname();
  return (
    <div className="empty">
      <UserRound />
      <h2>{title}</h2>
      <Button asChild>
        <Link href={'/login?next=' + encodeURIComponent(path)}>Sign in</Link>
      </Button>
    </div>
  );
}
