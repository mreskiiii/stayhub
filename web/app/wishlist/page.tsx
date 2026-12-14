'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { HotelCard } from '@/components/hotel-card';
import { useSession, SignInPrompt, Skeleton } from '@/components/shell';
import { api, Hotel } from '@/lib/api';
export default function Wishlist() {
  const { user, ready, saved } = useSession(),
    [hotels, setHotels] = useState<Hotel[] | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    if (!user) return;
    let live = true;
    api<Hotel[]>('/wishlist')
      .then((h) => {
        if (live) setHotels(h);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [user, saved]);
  return (
    <main className="container page">
      <div className="kicker">SAVED PLACES</div>
      <h1>Your wishlist</h1>
      {!ready ? (
        <Skeleton />
      ) : !user ? (
        <SignInPrompt title="Sign in to see your wishlist" />
      ) : error ? (
        <p role="alert">{error}</p>
      ) : !hotels ? (
        <Skeleton />
      ) : hotels.length ? (
        <div className="cards">
          {hotels.map((h) => (
            <HotelCard key={h.id} hotel={h} />
          ))}
        </div>
      ) : (
        <div className="empty">
          <h2>Where would you like to stay?</h2>
          <p>Tap the heart on a hotel to save it here.</p>
          <Link className="btn btn-primary" href="/">
            Explore stays
          </Link>
        </div>
      )}
    </main>
  );
}
