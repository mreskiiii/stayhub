'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Download, CalendarDays, Printer } from 'lucide-react';
import { api, Booking, money, displayDate, today } from '@/lib/api';
import { useSession, Skeleton, SignInPrompt } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { DirectoryTrips, type Order } from '@/components/directory-rates';
export default function Trips() {
  const { ready, user } = useSession();
  const [orders, setOrders] = useState<Order[]>([]);
  const [rows, setRows] = useState<Booking[] | null>(null),
    [checkout, setCheckout] = useState(''),
    [cancel, setCancel] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function load() {
    const [local, external] = await Promise.all([
      api<Booking[]>('/bookings'),
      api<Order[]>('/directory/orders'),
    ]);
    setRows(local);
    setOrders(external);
    setError('');
  }
  useEffect(() => {
    if (!user) return;
    const reload = () => load().catch((e) => setError(e.message));
    void reload();
    setCheckout(new URLSearchParams(location.search).get('checkout') || '');
    const timer = setInterval(reload, 30000);
    return () => clearInterval(timer);
  }, [user]);
  async function action(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function pay(b: Booking) {
    const session = await api<{ provider: string; url?: string }>(
      '/bookings/' + b.id + '/checkout',
      'POST',
    );
    if (session.url) {
      location.assign(session.url);
      return;
    }
    const result = await api<{ status: string }>('/bookings/' + b.id + '/mock-pay', 'POST');
    if (result.status !== 'CONFIRMED') throw Error('Hold expired. Check the payment status.');
    setCheckout('');
    toast.success('Payment received. Your stay is confirmed.');
  }
  return (
    <main className="container page">
      <div className="kicker">YOUR RESERVATIONS</div>
      <h1>My trips</h1>
      {!ready ? (
        <Skeleton />
      ) : !user ? (
        <SignInPrompt title="Sign in to see your trips" />
      ) : error ? (
        <div role="alert">
          {error}{' '}
          <button onClick={() => void load().catch((e) => setError(e.message))}>Retry</button>
        </div>
      ) : !rows ? (
        <Skeleton />
      ) : !rows.length && !orders.length ? (
        <div className="empty">
          <h2>Your next trip starts here</h2>
          <Link className="btn btn-primary" href="/">
            Explore stays
          </Link>
        </div>
      ) : (
        <div className="stack">
          {!!orders.length && <DirectoryTrips orders={orders} reload={load} />}
          {rows.map((b) => (
            <article key={b.id} className="panel trip">
              <img src={b.room.hotel.images[0]} alt={b.room.hotel.name} />
              <div className="trip-body">
                <div className="row">
                  <span className="badge">{b.status}</span>
                  <small>{b.payment.status.replaceAll('_', ' ')}</small>
                </div>
                <h2>{b.room.hotel.name}</h2>
                <p>
                  {b.room.name} · {b.guests} guests
                </p>
                <p className="location">
                  <CalendarDays size={15} />
                  {displayDate(b.checkIn)} – {displayDate(b.checkOut)}
                </p>
                <strong>{money(b.total)}</strong>
                <div className="actions">
                  {b.status === 'HELD' && (
                    <Button size="sm" onClick={() => setCheckout(b.id)}>
                      Checkout
                    </Button>
                  )}
                  {b.status === 'CONFIRMED' && b.payment.status === 'PAID' && (
                    <Link className="btn btn-primary btn-sm" href={'/booking/' + b.id}>
                      <Printer size={15} />
                      Print e-booking
                    </Link>
                  )}
                  {b.payment.paidAt && (
                    <a
                      className="btn btn-outline btn-sm"
                      href={'/api/bookings/' + b.id + '/invoice'}
                      download
                    >
                      <Download size={15} />
                      Invoice
                    </a>
                  )}
                  {['HELD', 'CONFIRMED'].includes(b.status) &&
                    b.checkIn.slice(0, 10) >= today() && (
                      <Button size="sm" variant="ghost" onClick={() => setCancel(b.id)}>
                        Cancel booking
                      </Button>
                    )}
                </div>
                {checkout === b.id && b.status === 'HELD' && (
                  <div className="inset stack">
                    <h3>Complete checkout</h3>
                    <p>
                      {b.payment.provider === 'mock'
                        ? 'Demo payment · No funds will be charged.'
                        : 'Pay securely through Midtrans Sandbox.'}{' '}
                      Hold ends at{' '}
                      {new Date(b.expiresAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      .
                    </p>
                    <Button disabled={busy} onClick={() => void action(() => pay(b))}>
                      {b.payment.provider === 'mock'
                        ? 'Confirm demo payment'
                        : 'Continue to Midtrans'}
                    </Button>
                  </div>
                )}
                {cancel === b.id && (
                  <div className="inset">
                    <p>
                      Cancel this reservation and release the room? Paid bookings will be queued for
                      a refund.
                    </p>
                    <div className="actions">
                      <Button variant="outline" onClick={() => setCancel('')}>
                        Keep stay
                      </Button>
                      <Button
                        disabled={busy}
                        onClick={() =>
                          void action(async () => {
                            await api('/bookings/' + b.id + '/cancel', 'POST');
                            setCancel('');
                            toast.success('Booking cancelled');
                          })
                        }
                      >
                        Confirm cancellation
                      </Button>
                    </div>
                  </div>
                )}
                {b.status === 'CONFIRMED' && b.checkOut.slice(0, 10) <= today() && !b.review && (
                  <form
                    className="inset stack"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void action(async () => {
                        await api('/bookings/' + b.id + '/review', 'POST', {
                          stars: Number(f.get('stars')),
                          comment: f.get('comment'),
                        });
                        toast.success('Review published');
                      });
                    }}
                  >
                    <h3>Review your stay</h3>
                    <label>
                      Rating
                      <select name="stars">
                        {[5, 4, 3, 2, 1].map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Your review
                      <textarea required minLength={5} maxLength={1500} name="comment" />
                    </label>
                    <Button disabled={busy}>Post review</Button>
                  </form>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
