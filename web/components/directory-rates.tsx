'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { X, CalendarDays } from 'lucide-react';
import { api, displayDate, addDays, today } from '@/lib/api';
import { Button } from './ui/button';
import { useSession } from './shell';

export type Source = 'offline' | 'test' | 'production';
export type Dates = { checkIn: string; checkOut: string; guests: number; demo: boolean };
export type Rate = {
  quote?: string;
  room: string;
  currency: string;
  total: string;
  policy: string;
  paymentType: string;
  bookable: boolean;
};
export type Group = { state: 'unmatched' | 'no-offer' | 'error' | 'available'; rates?: Rate[] };
export type Order = {
  id: string;
  hotelName: string;
  room: string;
  orderId: string | null;
  confirmation: string | null;
  source: string;
  status: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  currency: string;
  total: string;
  policy: string;
};
export const amount = (rate: { currency: string; total: string }) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: rate.currency,
    maximumFractionDigits: rate.currency === 'IDR' ? 0 : 4,
  }).format(Number(rate.total));
export function DateSearch({
  source,
  demoAllowed,
  onSearch,
  initial,
}: {
  source: Source;
  demoAllowed: boolean;
  onSearch: (dates: Dates) => void;
  initial: Dates | null;
}) {
  const [start, setStart] = useState(initial?.checkIn || addDays(today(), 1)),
    [end, setEnd] = useState(initial?.checkOut || addDays(today(), 2));
  const offline = source === 'offline';
  return (
    <section className="date-panel">
      <div className="rate-note">
        <CalendarDays size={19} />
        <strong>
          {offline
            ? 'Live rates unavailable'
            : source === 'test'
              ? 'Amadeus test inventory'
              : 'Amadeus room offers'}
        </strong>
      </div>
      <p>
        {offline
          ? demoAllowed
            ? 'Amadeus is not connected. Preview sample prices and simulate a booking without contacting a hotel.'
            : 'Amadeus Enterprise access is required to retrieve rates.'
          : source === 'test'
            ? 'Sandbox prices and bookings are for testing only.'
            : 'One room per stay. Availability depends on the selected dates and the hotel’s participation.'}
      </p>
      {(!offline || demoAllowed) && (
        <form
          className="date-search"
          onSubmit={(event) => {
            event.preventDefault();
            onSearch({
              checkIn: start,
              checkOut: end,
              guests: Number(new FormData(event.currentTarget).get('guests')),
              demo: offline,
            });
          }}
        >
          <label>
            Check-in
            <input
              type="date"
              required
              min={today()}
              value={start}
              onChange={(event) => {
                const value = event.target.value;
                setStart(value);
                if (value && (value >= end || addDays(value, 30) < end)) setEnd(addDays(value, 1));
              }}
            />
          </label>
          <label>
            Check-out
            <input
              type="date"
              required
              min={start ? addDays(start, 1) : today()}
              max={start ? addDays(start, 30) : undefined}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
          <label>
            Adults
            <select name="guests" defaultValue={initial?.guests || 1}>
              {Array.from({ length: 9 }, (_, i) => (
                <option key={i}>{i + 1}</option>
              ))}
            </select>
          </label>
          <Button>{offline ? 'Preview demo rates' : 'Check availability'}</Button>
        </form>
      )}
    </section>
  );
}
export function RoomRates({
  group,
  dates,
  name,
  pageQuery,
}: {
  group?: Group;
  dates: Dates;
  name: string;
  pageQuery: string;
}) {
  const [selected, setSelected] = useState<Rate | null>(null);
  const { user } = useSession();
  if (!group)
    return (
      <div className="rates" role="status">
        Checking offers…
      </div>
    );
  if (group.state !== 'available')
    return (
      <div className="rates">
        {
          {
            unmatched: 'No verified Amadeus match',
            error: 'Could not retrieve rates. Try again.',
            'no-offer': 'No offer returned for this stay.',
          }[group.state]
        }
      </div>
    );
  const rates = group.rates || [];
  const preview = dates.demo;
  return (
    <div className="rates">
      {rates.map((rate, index) => (
        <div className="offer-row" key={index}>
          <div>
            <span>{preview ? 'Demo rate' : rate.room}</span>
            <strong>
              {amount(rate)} <small>total</small>
            </strong>
            {!rate.bookable && (
              <small>
                {rate.paymentType === 'NONE'
                  ? 'Booking access unavailable'
                  : 'Additional payment arrangements required'}
              </small>
            )}
          </div>
          {rate.bookable &&
            (user ? (
              <Button size="sm" onClick={() => setSelected(rate)}>
                {preview ? 'Try booking' : 'Review offer'}
              </Button>
            ) : (
              <Link
                className="btn btn-sm btn-outline"
                href={'/login?next=' + encodeURIComponent('/directory?' + pageQuery)}
              >
                Sign in to book
              </Link>
            ))}
        </div>
      ))}
      {selected && (
        <OrderDialog name={name} dates={dates} rate={selected} close={() => setSelected(null)} />
      )}
    </div>
  );
}
function OrderDialog({
  name,
  dates,
  rate,
  close,
}: {
  name: string;
  dates: Dates;
  rate: Rate;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    key = useRef(''),
    router = useRouter();
  const [submitting, setSubmitting] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError('');
    key.current ||= crypto.randomUUID();
    const guest = dates.demo ? undefined : Object.fromEntries(new FormData(event.currentTarget));
    try {
      const order = await api<Order>(
        '/directory/orders',
        'POST',
        { quote: rate.quote, guest },
        { 'Idempotency-Key': key.current },
      );
      if (order.status === 'DECLINED') {
        setError('The provider declined the reservation. Check the dates and search again.');
        return;
      }
      toast.success(
        order.status === 'CONFIRMED'
          ? dates.demo
            ? 'Simulation saved in My trips'
            : 'Reservation confirmed'
          : 'Check My trips for your booking status.',
      );
      router.push('/trips');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="order-dialog"
      aria-labelledby="order-heading"
      onCancel={(e) => {
        if (submitting) e.preventDefault();
        else close();
      }}
    >
      <form className="stack" onSubmit={submit}>
        <div className="section-heading">
          <strong>{dates.demo ? 'Booking simulation' : 'Review reservation'}</strong>
          <button
            type="button"
            className="icon-btn"
            disabled={submitting}
            aria-label="Close"
            onClick={close}
          >
            <X size={17} />
          </button>
        </div>
        <h2 id="order-heading">{name}</h2>
        <div>
          {displayDate(dates.checkIn)} – {displayDate(dates.checkOut)} · {dates.guests} adult
          {dates.guests === 1 ? '' : 's'}
          <p>{rate.room}</p>
        </div>
        <div className="summary-line">
          <span>Stay total</span>
          <strong>{amount(rate)}</strong>
        </div>
        <p>{rate.policy}</p>
        {!dates.demo && (
          <>
            <p>
              Pay at the property. Your account email and the lead guest’s details will be sent to
              Amadeus.
            </p>
            <label>
              Title
              <select name="title">
                <option>MR</option>
                <option>MS</option>
                <option>MRS</option>
              </select>
            </label>
            <div className="pair">
              <label>
                First name
                <input required name="firstName" maxLength={60} autoComplete="given-name" />
              </label>
              <label>
                Last name
                <input required name="lastName" maxLength={60} autoComplete="family-name" />
              </label>
            </div>
            <label>
              Phone with country code
              <input
                type="tel"
                name="phone"
                required
                placeholder="+628123456789"
                pattern="[+][1-9][0-9]{7,14}"
                autoComplete="tel"
              />
            </label>
          </>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <Button disabled={submitting}>
          {submitting ? 'Submitting…' : dates.demo ? 'Confirm demo booking' : 'Confirm booking'}
        </Button>
      </form>
    </dialog>
  );
}
export function DirectoryTrips({
  orders,
  reload,
}: {
  orders: Order[];
  reload: () => Promise<void>;
}) {
  return (
    <div className="stack">
      {orders.map((order) => (
        <article className="panel stack" key={order.id}>
          <div className="row">
            <span className="badge">
              {order.source === 'demo'
                ? 'SIMULATION'
                : order.source === 'test'
                  ? 'AMADEUS TEST'
                  : 'AMADEUS'}
            </span>
            <strong>{order.status.replaceAll('_', ' ')}</strong>
          </div>
          <h2>{order.hotelName}</h2>
          <div>
            {displayDate(order.checkIn)} – {displayDate(order.checkOut)} · {order.guests} adult
            {order.guests === 1 ? '' : 's'}
            <p>{order.room}</p>
          </div>
          <strong>{amount(order)} total</strong>
          {order.source === 'demo' ? (
            <p>Simulated booking. No hotel was contacted or charged.</p>
          ) : (
            <>
              <p>{order.policy}</p>
              {order.orderId && <p>Amadeus reference · {order.orderId}</p>}
              {order.confirmation && <p>Hotel confirmation · {order.confirmation}</p>}
              {['REVIEW', 'PENDING', 'SUBMITTING'].includes(order.status) && (
                <p>
                  Confirmation pending. Contact the booking agency before trying again. Reference{' '}
                  {order.id}.
                </p>
              )}
              {order.status === 'CONFIRMED' && (
                <small>
                  Pay at the property. Contact the booking agency for changes or cancellation.
                </small>
              )}
            </>
          )}
          {order.source === 'demo' && order.status === 'CONFIRMED' && (
            <div>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  try {
                    await api('/directory/orders/' + order.id + '/cancel-demo', 'POST');
                    await reload();
                  } catch (e) {
                    toast.error((e as Error).message);
                  }
                }}
              >
                Cancel simulation
              </Button>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
