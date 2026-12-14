'use client';
import Link from 'next/link';
import { Heart, MapPin, Star } from 'lucide-react';
import { useSession } from './shell';
import { Hotel, money } from '@/lib/api';
export function HotelCard({ hotel: h, query = '' }: { hotel: Hotel; query?: string }) {
  const { saved, toggle } = useSession();
  const params = new URLSearchParams(query);
  if (params.has('checkIn') && h.rooms[0]) params.set('room', h.rooms[0].id);
  const href = '/hotels/' + h.id + (params.size ? '?' + params : '');
  return (
    <article className="hotel-card">
      <div className="card-photo">
        <Link href={href} aria-label={'View ' + h.name}>
          <img src={h.images[0]} alt={h.name + ' in ' + h.city} loading="lazy" />
        </Link>
        <span className="category-tag">{h.category}</span>
        <button
          className={'heart ' + (saved.has(h.id) ? 'saved' : '')}
          aria-label={'Save ' + h.name}
          aria-pressed={saved.has(h.id)}
          onClick={() => void toggle(h.id)}
        >
          <Heart size={17} />
        </button>
      </div>
      <div className="card-body">
        <div className="location">
          <MapPin size={13} />
          {h.city}, {h.region}
        </div>
        <div className="card-title">
          <Link href={href}>
            <h3>{h.name}</h3>
          </Link>
          {h.rating !== null && (
            <span className="rating">
              <Star size={13} />
              {h.rating.toFixed(1)}
            </span>
          )}
        </div>
        <p className="amenities">{h.amenities.slice(0, 3).join('  ·  ')}</p>
        <div className="rate">
          <strong>{money(h.price)}</strong> <span>/ night</span>
        </div>
      </div>
    </article>
  );
}
