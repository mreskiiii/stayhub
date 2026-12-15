'use client';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { api, Hotel, Room, User, Booking, Payment, money, today, addDays } from '@/lib/api';
import { useSession, SignInPrompt, Skeleton } from '@/components/shell';
import { Button } from '@/components/ui/button';
type Report = {
  bookings: number;
  revenue: number;
  occupied: number;
  capacity: number;
  rows: { name: string; revenue: number; occupied: number; capacity: number; occupancy: number }[];
};
type Customer = User & { _count: { bookings: number } };
type Ledger = Payment & { booking: { total: number; user: { name: string } } };
type Editor = { type: 'hotels' | 'rooms'; value: Partial<Hotel & Room> };
const tabs = ['Reports', 'Properties', 'Bookings', 'Customers', 'Payments'] as const;
export default function Admin() {
  const { ready, user } = useSession();
  const [tab, setTab] = useState<(typeof tabs)[number]>('Reports'),
    [report, setReport] = useState<Report | null>(null),
    [hotels, setHotels] = useState<Hotel[]>([]),
    [bookings, setBookings] = useState<Booking[]>([]),
    [customers, setCustomers] = useState<Customer[]>([]),
    [payments, setPayments] = useState<Ledger[]>([]),
    [from, setFrom] = useState(addDays(today(), -29)),
    [to, setTo] = useState(today()),
    [range, setRange] = useState(''),
    [edit, setEdit] = useState<Editor | null>(null),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    if (user?.role !== 'ADMIN') return;
    let live = true;
    setLoading(true);
    setError('');
    async function load() {
      switch (tab) {
        case 'Reports': {
          const r = await api<Report>('/admin/reports' + range);
          if (live) setReport(r);
          break;
        }
        case 'Properties': {
          const r = await api<Hotel[]>('/admin/hotels');
          if (live) setHotels(r);
          break;
        }
        case 'Bookings': {
          const r = await api<Booking[]>('/admin/bookings');
          if (live) setBookings(r);
          break;
        }
        case 'Customers': {
          const r = await api<Customer[]>('/admin/customers');
          if (live) setCustomers(r);
          break;
        }
        case 'Payments': {
          const r = await api<Ledger[]>('/admin/payments');
          if (live) setPayments(r);
          break;
        }
      }
    }
    load()
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [tab, range, user, revision]);
  async function mutate(path: string, method: string, body?: unknown) {
    setBusy(true);
    try {
      await api(path, method, body);
      setEdit(null);
      setRevision((v) => v + 1);
      toast.success('Changes saved');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!ready)
    return (
      <main className="container page">
        <Skeleton />
      </main>
    );
  if (!user) return <SignInPrompt title="Administrator sign-in" />;
  if (user.role !== 'ADMIN')
    return (
      <main className="container empty">
        <h2>Administrator access required</h2>
      </main>
    );
  return (
    <main className="container page">
      <div className="kicker">STAYHUB OPERATIONS</div>
      <h1>Management dashboard</h1>
      <div className="chips admin-tabs">
        {tabs.map((t) => (
          <button
            key={t}
            className={'chip ' + (tab === t ? 'selected' : '')}
            onClick={() => {
              setTab(t);
              setEdit(null);
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {error ? (
        <p className="error" role="alert">
          {error} <button onClick={() => setRevision((v) => v + 1)}>Retry</button>
        </p>
      ) : loading ? (
        <Skeleton />
      ) : (
        <>
          {tab === 'Reports' && report && (
            <>
              <form
                className="report-filters"
                onSubmit={(e) => {
                  e.preventDefault();
                  setRange('?from=' + from + '&to=' + to);
                }}
              >
                <label>
                  From
                  <input
                    type="date"
                    required
                    value={from}
                    max={to}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                </label>
                <label>
                  Through
                  <input
                    required
                    type="date"
                    min={from}
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                  />
                </label>
                <Button>Apply dates</Button>
              </form>
              <div className="stats">
                {[
                  ['Revenue received', money(report.revenue)],
                  ['Bookings created', report.bookings],
                  ['Occupancy', Math.round((report.occupied / (report.capacity || 1)) * 100) + '%'],
                ].map(([k, v]) => (
                  <div className="panel" key={k}>
                    <small>{k}</small>
                    <strong>{v}</strong>
                  </div>
                ))}
              </div>
              <div className="panel table-wrap">
                <table>
                  <thead>
                    <tr>
                      {['Property', 'Revenue', 'Room nights sold', 'Occupancy'].map((s) => (
                        <th key={s}>{s}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.map((r) => (
                      <tr key={r.name}>
                        <td>{r.name}</td>
                        <td>{money(r.revenue)}</td>
                        <td>
                          {r.occupied} / {r.capacity}
                        </td>
                        <td>{(100 * r.occupancy).toFixed(1)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {tab === 'Properties' && (
            <div className="stack">
              {edit ? (
                <PropertyEditor
                  initial={edit}
                  busy={busy}
                  close={() => setEdit(null)}
                  save={(body) =>
                    mutate(
                      '/admin/' + edit.type + (edit.value.id ? '/' + edit.value.id : ''),
                      edit.value.id ? 'PATCH' : 'POST',
                      body,
                    )
                  }
                />
              ) : (
                <>
                  <div>
                    <Button onClick={() => setEdit({ type: 'hotels', value: {} })}>
                      Add hotel
                    </Button>
                  </div>
                  {hotels.map((h) => (
                    <div key={h.id} className="panel stack">
                      <div className="section-heading">
                        <div>
                          <small>
                            {h.city} · {h.active ? 'Listed' : 'Archived'}
                          </small>
                          <h2>{h.name}</h2>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setEdit({ type: 'hotels', value: h })}
                        >
                          Edit hotel
                        </Button>
                      </div>
                      {h.rooms.map((r) => (
                        <div key={r.id} className="summary-line">
                          <span>
                            {r.name} · {money(r.nightlyRate)} · {r.capacity} guests ·{' '}
                            {r.active ? 'Listed' : 'Archived'}
                          </span>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setEdit({ type: 'rooms', value: r })}
                          >
                            Edit room
                          </Button>
                        </div>
                      ))}
                      <div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setEdit({ type: 'rooms', value: { hotelId: h.id } })}
                        >
                          Add room
                        </Button>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
          {tab === 'Bookings' && (
            <div className="panel table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Guest / property</th>
                    <th>Stay</th>
                    <th>Total</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map((b) => (
                    <tr key={b.id}>
                      <td>
                        {b.user?.name}
                        <small>
                          {b.room.hotel.name} · {b.room.name}
                        </small>
                      </td>
                      <td>
                        {b.checkIn.slice(0, 10)} – {b.checkOut.slice(0, 10)}
                      </td>
                      <td>{money(b.total)}</td>
                      <td>{b.status}</td>
                      <td>
                        {b.status === 'CONFIRMED' && b.payment.status === 'PAID' && (
                          <a className="btn btn-primary btn-sm" href={'/booking/' + b.id}>
                            Print e-booking
                          </a>
                        )}
                        {b.payment.paidAt && (
                          <a
                            className="btn btn-outline btn-sm"
                            target="_blank"
                            rel="noopener"
                            href={'/api/bookings/' + b.id + '/invoice?view=inline'}
                          >
                            View invoice
                          </a>
                        )}
                        {['HELD', 'CONFIRMED'].includes(b.status) &&
                          b.checkIn.slice(0, 10) >= today() && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => {
                                if (confirm('Cancel this booking and release the room?'))
                                  void mutate('/bookings/' + b.id + '/cancel', 'POST');
                              }}
                            >
                              Cancel
                            </Button>
                          )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {tab === 'Customers' && (
            <div className="panel table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Bookings</th>
                    <th>Access</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((c) => (
                    <tr key={c.id}>
                      <td>
                        {c.name}
                        <small>{c.email}</small>
                      </td>
                      <td>{c._count.bookings}</td>
                      <td>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void mutate('/admin/customers/' + c.id, 'PATCH', { active: !c.active })
                          }
                        >
                          {c.active ? 'Disable' : 'Enable'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {tab === 'Payments' && (
            <div className="panel table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Booking / guest</th>
                    <th>Provider</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Refund reference</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.bookingId}>
                      <td>
                        {p.booking.user.name}
                        <small>{p.bookingId}</small>
                      </td>
                      <td>{p.provider}</td>
                      <td>{money(p.booking.total)}</td>
                      <td>{p.status}</td>
                      <td>
                        {p.status === 'REFUND_DUE' ? (
                          <Button
                            disabled={busy}
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const reference = prompt('Enter the completed refund reference');
                              if (reference)
                                void mutate('/admin/payments/' + p.bookingId + '/refund', 'POST', {
                                  reference,
                                });
                            }}
                          >
                            Record refund
                          </Button>
                        ) : (
                          p.refundReference || '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </main>
  );
}
function PropertyEditor({
  initial,
  busy,
  close,
  save,
}: {
  initial: Editor;
  busy: boolean;
  close: () => void;
  save: (body: unknown) => void;
}) {
  const v = initial.value,
    isHotel = initial.type === 'hotels';
  return (
    <form
      className="panel editor"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget),
          s = (k: string) => String(f.get(k) || ''),
          list = (k: string) =>
            s(k)
              .split('\n')
              .map((x) => x.trim())
              .filter(Boolean);
        save({
          name: s('name'),
          active: f.get('active') === 'on',
          ...(isHotel
            ? {
                city: s('city'),
                region: s('region'),
                description: s('description'),
                category: s('category'),
                images: list('images'),
                amenities: list('amenities'),
              }
            : {
                hotelId: v.hotelId,
                capacity: Number(s('capacity')),
                nightlyRate: Number(s('nightlyRate')),
              }),
        });
      }}
    >
      <h2>
        {v.id ? 'Edit' : 'Add'} {isHotel ? 'hotel' : 'room'}
      </h2>
      <label>
        Name
        <input name="name" required minLength={2} defaultValue={v.name} />
      </label>
      {isHotel ? (
        <>
          <div className="pair">
            <label>
              City
              <input required name="city" defaultValue={v.city} />
            </label>
            <label>
              Region
              <input required name="region" defaultValue={v.region} />
            </label>
          </div>
          <label>
            Category
            <select name="category" defaultValue={v.category}>
              {['Nature', 'Beachfront', 'Heritage', 'City'].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            Description
            <textarea name="description" minLength={10} required defaultValue={v.description} />
          </label>
          <label>
            Images (one HTTPS URL or local /images/ path per line)
            <textarea
              required
              name="images"
              defaultValue={v.images?.join('\n') || '/images/suite.jpg'}
            />
          </label>
          <label>
            Amenities (one per line)
            <textarea name="amenities" defaultValue={v.amenities?.join('\n')} />
          </label>
        </>
      ) : (
        <div className="pair">
          <label>
            Capacity
            <input
              type="number"
              name="capacity"
              required
              min={1}
              max={12}
              defaultValue={v.capacity || 2}
            />
          </label>
          <label>
            Nightly rate (IDR)
            <input
              type="number"
              name="nightlyRate"
              required
              min={10000}
              max={50000000}
              defaultValue={v.nightlyRate || 1000000}
            />
          </label>
        </div>
      )}
      <label>
        <span>
          <input
            name="active"
            type="checkbox"
            style={{ width: 'auto' }}
            defaultChecked={v.active !== false}
          />{' '}
          Listed for booking
        </span>
      </label>
      <div className="actions">
        <Button disabled={busy}>Save changes</Button>
        <Button type="button" variant="outline" onClick={close}>
          Close
        </Button>
      </div>
    </form>
  );
}
