'use client';
import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { MapPin, Star, Heart, ChevronLeft, ChevronRight, Check, UsersRound } from 'lucide-react';
import { toast } from 'sonner';
import { api, Hotel, Booking, today, addDays, money, displayDate } from '@/lib/api';
import { useSession, Skeleton } from './shell';
import { Button } from './ui/button';
export function StayDetail({ id }: { id: string }) {
  const [hotel, setHotel] = useState<Hotel | null>(null),
    [error, setError] = useState(''),
    [photo, setPhoto] = useState(0),
    [roomId, setRoom] = useState(''),
    [guests, setGuests] = useState(1),
    [arrival, setArrival] = useState(addDays(today(), 1)),
    [departure, setDeparture] = useState(addDays(today(), 2)),
    [month, setMonth] = useState(today().slice(0, 7) + '-01'),
    [blocked, setBlocked] = useState<string[]>([]),
    [available, setAvailable] = useState(false),
    [busy, setBusy] = useState(false),
    [calendarError, setCalendarError] = useState(''),
    [refresh, setRefresh] = useState(0);
  const { user, saved, toggle } = useSession(),
    router = useRouter(),
    request = useRef({ payload: '', key: '' });
  useEffect(() => {
    let live = true;
    const p = new URLSearchParams(location.search);
    api<Hotel>('/hotels/' + id)
      .then((h) => {
        if (!live) return;
        setHotel(h);
        const g = Number(p.get('guests') || 1);
        setGuests(g);
        setRoom(
          h.rooms.find((r) => r.id === p.get('room') && r.capacity >= g)?.id ||
            h.rooms.find((r) => r.capacity >= g)?.id ||
            h.rooms[0]?.id ||
            '',
        );
        if (p.get('checkIn') && p.get('checkOut')) {
          setArrival(p.get('checkIn')!);
          setDeparture(p.get('checkOut')!);
          setMonth(p.get('checkIn')!.slice(0, 7) + '-01');
        }
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [id]);
  useEffect(() => {
    if (!roomId) return;
    let live = true;
    setAvailable(false);
    setCalendarError('');
    api<{ unavailable: string[] }>('/rooms/' + roomId + '/availability?from=' + month)
      .then((v) => {
        if (live) {
          setBlocked(v.unavailable);
          setAvailable(true);
        }
      })
      .catch((e) => {
        if (live) setCalendarError(e.message);
      });
    return () => {
      live = false;
    };
  }, [roomId, month, refresh]);
  if (error)
    return (
      <main className="container empty" role="alert">
        {error}
        <Link href="/">Back to explore</Link>
      </main>
    );
  if (!hotel)
    return (
      <main className="container page">
        <Skeleton />
      </main>
    );
  const h = hotel,
    room = h.rooms.find((r) => r.id === roomId),
    nights = (Date.parse(departure) - Date.parse(arrival)) / 86400000;
  const conflict = blocked.some((d) => d >= arrival && d < departure);
  function shift(n: number) {
    const d = new Date(month);
    d.setUTCMonth(d.getUTCMonth() + n);
    setMonth(d.toISOString().slice(0, 10));
  }
  async function reserve(e: React.FormEvent) {
    e.preventDefault();
    const p = new URLSearchParams({
      checkIn: arrival,
      checkOut: departure,
      guests: String(guests),
      room: roomId,
    });
    if (!user) {
      router.push('/login?next=' + encodeURIComponent('/hotels/' + id + '?' + p));
      return;
    }
    setBusy(true);
    try {
      const data = { roomId, checkIn: arrival, checkOut: departure, guests };
      const payload = JSON.stringify(data);
      if (request.current.payload !== payload)
        request.current = { payload, key: crypto.randomUUID() };
      const b = await api<Booking>('/bookings', 'POST', data, {
        'Idempotency-Key': request.current.key,
      });
      toast.success('Room held for checkout');
      router.push('/trips?checkout=' + b.id);
    } catch (e) {
      toast.error((e as Error).message);
      setRefresh((v) => v + 1);
    } finally {
      setBusy(false);
    }
  }
  const base = new Date(month),
    weekOffset = (base.getUTCDay() + 6) % 7,
    days = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate();
  return (
    <main className="container page">
      <Link className="back" href="/">
        <ChevronLeft size={16} /> Explore stays
      </Link>
      <div className="section-heading">
        <div>
          <div className="kicker">{h.category}</div>
          <h1>{h.name}</h1>
          <p className="location">
            <MapPin size={15} />
            {h.city}, {h.region}{' '}
            {h.rating && (
              <span className="rating">
                <Star size={14} />
                {h.rating.toFixed(1)} · {h.reviewCount} reviews
              </span>
            )}
          </p>
        </div>
        <Button variant="outline" onClick={() => void toggle(id)}>
          <Heart size={16} />
          {saved.has(id) ? 'Saved' : 'Save'}
        </Button>
      </div>
      <div className="gallery">
        <img src={h.images[photo]} alt={h.name + ' gallery image ' + (photo + 1)} />
        <div className="gallery-controls">
          <button
            aria-label="Previous photo"
            onClick={() => setPhoto((photo + h.images.length - 1) % h.images.length)}
          >
            <ChevronLeft />
          </button>
          <span>
            {photo + 1} / {h.images.length}
          </span>
          <button aria-label="Next photo" onClick={() => setPhoto((photo + 1) % h.images.length)}>
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="details-grid">
        <div className="stack">
          <section>
            <h2>About the stay</h2>
            <p>{h.description}</p>
            <div className="chips">
              {h.amenities.map((a) => (
                <span key={a} className="chip">
                  <Check size={15} />
                  {a}
                </span>
              ))}
            </div>
          </section>
          <section className="panel">
            <div className="section-heading">
              <h2>Room availability</h2>
              <div className="row">
                <button
                  className="icon-btn"
                  aria-label="Previous month"
                  disabled={month <= today().slice(0, 7) + '-01'}
                  onClick={() => shift(-1)}
                >
                  <ChevronLeft />
                </button>
                <button className="icon-btn" aria-label="Next month" onClick={() => shift(1)}>
                  <ChevronRight />
                </button>
              </div>
            </div>
            <p>
              {room?.name} ·{' '}
              {new Intl.DateTimeFormat('en', {
                timeZone: 'UTC',
                month: 'long',
                year: 'numeric',
              }).format(base)}
            </p>
            {calendarError ? (
              <p role="alert">
                {calendarError} <button onClick={() => setRefresh((v) => v + 1)}>Retry</button>
              </p>
            ) : (
              <div className="calendar" aria-label="Availability calendar">
                {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
                  <b key={d}>{d}</b>
                ))}
                {Array.from({ length: weekOffset }, (_, i) => (
                  <span key={'blank' + i} />
                ))}
                {Array.from({ length: days }, (_, i) => {
                  const d = addDays(month, i),
                    taken = blocked.includes(d);
                  return (
                    <button
                      key={d}
                      title={d + (taken ? ' unavailable' : '')}
                      aria-label={'Check in ' + d}
                      disabled={!available || taken || d < today()}
                      className={d >= arrival && d < departure ? 'in-range' : ''}
                      onClick={() => {
                        setArrival(d);
                        setDeparture(addDays(d, 1));
                      }}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>
            )}
            <small>Choose a date to set check-in. Crossed-out dates are unavailable.</small>
          </section>
          <section>
            <h2>Guest reviews</h2>
            {h.reviews?.length ? (
              h.reviews.map((v, i) => (
                <div className="review" key={i}>
                  <strong>{v.booking.user.name}</strong>
                  <span className="rating">
                    <Star size={13} />
                    {v.stars}
                  </span>
                  <p>{v.comment}</p>
                </div>
              ))
            ) : (
              <p>Guest reviews will appear after completed stays.</p>
            )}
          </section>
        </div>
        <form className="panel reserve stack" onSubmit={reserve}>
          <div>
            <div className="kicker">YOUR RESERVATION</div>
            <h2>
              {room ? money(room.nightlyRate) : 'Unavailable'} <small>/ night</small>
            </h2>
          </div>
          <label>
            Room
            <select
              value={roomId}
              onChange={(e) => {
                setRoom(e.target.value);
                setGuests(Math.min(guests, h.rooms.find((r) => r.id === e.target.value)!.capacity));
              }}
            >
              {h.rooms.map((r) => (
                <option value={r.id} key={r.id}>
                  {r.name} · {r.capacity} guests
                </option>
              ))}
            </select>
          </label>
          <div className="pair">
            <label>
              Check-in
              <input
                type="date"
                min={today()}
                required
                value={arrival}
                onChange={(e) => {
                  const v = e.target.value;
                  setArrival(v);
                  if (v) {
                    setMonth(v.slice(0, 7) + '-01');
                    if (v >= departure) setDeparture(addDays(v, 1));
                  }
                }}
              />
            </label>
            <label>
              Check-out
              <input
                type="date"
                required
                min={arrival ? addDays(arrival, 1) : today()}
                max={arrival ? addDays(arrival, 30) : undefined}
                value={departure}
                onChange={(e) => setDeparture(e.target.value)}
              />
            </label>
          </div>
          <label>
            Guests
            <select value={guests} onChange={(e) => setGuests(Number(e.target.value))}>
              {Array.from({ length: room?.capacity || 1 }, (_, i) => (
                <option key={i}>{i + 1}</option>
              ))}
            </select>
          </label>
          <div className="summary-line">
            <span>{nights > 0 ? nights : 0} nights</span>
            <strong>{money((room?.nightlyRate || 0) * Math.max(nights || 0, 0))}</strong>
          </div>
          {conflict && <span role="alert">The room is booked during these dates.</span>}
          <Button
            disabled={busy || !room || conflict || !available || !(nights > 0 && nights <= 30)}
          >
            {busy ? 'Reserving…' : 'Reserve room'}
          </Button>
          <small>Checkout holds the room for 15 minutes.</small>
        </form>
      </div>
    </main>
  );
}
