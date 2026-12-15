'use client';
import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { Printer, FileDown, CheckCircle2, ChevronLeft, Shell } from 'lucide-react';
import { api, Booking, displayDate, money } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { useSession } from '@/components/shell';
import './print.css';

export default function Voucher({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user } = useSession();
  const [stay, setStay] = useState<Booking | null>(null);
  const [error, setError] = useState('');
  const [printing, setPrinting] = useState(false);
  const path = '/bookings/' + encodeURIComponent(id) + '/voucher';
  useEffect(() => {
    let current = true;
    api<Booking>(path)
      .then((data) => {
        if (current) setStay(data);
      })
      .catch((e) => {
        if (current) setError(e.message);
      });
    return () => {
      current = false;
    };
  }, [path]);
  async function print() {
    setPrinting(true);
    try {
      const latest = await api<Booking>(path);
      setStay(latest);
      await document.fonts.ready;
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      window.print();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPrinting(false);
    }
  }
  const back = user?.role === 'ADMIN' ? '/admin' : '/trips';
  if (error)
    return (
      <main className="container page">
        <div className="empty" role="alert">
          {error}
          <Link href={back}>Back to bookings</Link>
        </div>
      </main>
    );
  if (!stay)
    return (
      <main className="container page">
        <div className="skeleton" aria-label="Loading booking" />
      </main>
    );
  const hotel = stay.room.hotel;
  const nights = stay.total / stay.nightlyRate;
  return (
    <main className="voucher-page">
      <div className="voucher-actions">
        <Link className="back" href={back}>
          <ChevronLeft size={16} />
          Bookings
        </Link>
        <a className="btn btn-outline btn-sm" download href={'/api/bookings/' + id + '/invoice'}>
          <FileDown size={16} />
          Invoice PDF
        </a>
        <Button disabled={printing} onClick={print}>
          <Printer size={16} />
          Print e-booking
        </Button>
      </div>
      <article className="voucher-sheet">
        <div className="voucher-top">
          <div className="brand">
            <Shell size={30} />
            StayHub<span>.</span>
          </div>
          <span className="voucher-status">
            <CheckCircle2 size={16} />
            Confirmed
          </span>
        </div>
        <div className="voucher-hero">
          <div className="kicker">E-BOOKING</div>
          <h1>{hotel.name}</h1>
          <p>
            {hotel.city}, {hotel.region}
          </p>
        </div>
        <div className="voucher-dates">
          {[
            ['Check-in', displayDate(stay.checkIn)],
            ['Check-out', displayDate(stay.checkOut)],
            ['Duration', nights + ' ' + (nights === 1 ? 'night' : 'nights')],
          ].map(([k, v]) => (
            <div key={k}>
              <span>{k}</span>
              <strong>{v}</strong>
            </div>
          ))}
        </div>
        <div className="voucher-grid">
          <div>
            <span>Guest name</span>
            <strong>{stay.user?.name}</strong>
          </div>
          <div>
            <span>Room</span>
            <strong>{stay.room.name}</strong>
          </div>
          <div>
            <span>Guests</span>
            <strong>{stay.guests}</strong>
          </div>
          <div>
            <span>Payment</span>
            <strong>Paid · {money(stay.total)}</strong>
          </div>
        </div>
        <div className="voucher-reference">
          <span>Booking reference</span>
          <strong>{stay.id}</strong>
        </div>
        <div className="voucher-foot">
          <p>Present this confirmation and your ID at check-in.</p>
          <small>
            {stay.payment.provider === 'mock'
              ? 'Demo booking · No funds were charged.'
              : 'Midtrans Sandbox booking'}
          </small>
        </div>
      </article>
    </main>
  );
}
