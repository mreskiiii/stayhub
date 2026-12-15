'use client';
import { useEffect, useRef, useState } from 'react';
import {
  MapPin,
  CalendarDays,
  UsersRound,
  Search,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  LayoutGrid,
  Waves,
  Trees,
  Landmark,
  Building2,
  ChevronDown,
  LocateFixed,
} from 'lucide-react';
import { api, Hotel, addDays, today } from '@/lib/api';
import { HotelCard } from './hotel-card';
import { Directory } from './directory';
import { Skeleton } from './shell';
import { Button } from './ui/button';
import Link from 'next/link';
const slides = [
  { photo: 'coast', place: 'Uluwatu, Bali' },
  { photo: 'ubud', place: 'Ubud, Bali' },
  { photo: 'island', place: 'Labuan Bajo, Flores' },
];
const styles = [
  { name: 'All stays', Icon: LayoutGrid },
  { name: 'Beachfront', Icon: Waves },
  { name: 'Nature', Icon: Trees },
  { name: 'Heritage', Icon: Landmark },
  { name: 'City', Icon: Building2 },
];
export function Explore() {
  const [slide, setSlide] = useState(0),
    [q, setQ] = useState(''),
    [arrival, setArrival] = useState(''),
    [departure, setDeparture] = useState(''),
    [guests, setGuests] = useState('1'),
    [category, setCategory] = useState('All stays'),
    [sort, setSort] = useState('featured'),
    [price, setPrice] = useState(''),
    [filters, setFilters] = useState(false),
    [criteria, setCriteria] = useState(''),
    [hotels, setHotels] = useState<Hotel[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0);
  const collection = useRef<HTMLElement>(null);
  useEffect(() => {
    let current = true;
    const params = new URLSearchParams(criteria);
    params.set('sort', sort);
    if (category !== 'All stays') params.set('category', category);
    if (price) params.set('maxPrice', price);
    setLoading(true);
    setError('');
    api<Hotel[]>('/hotels?' + params)
      .then((data) => {
        if (current) setHotels(data);
      })
      .catch((e) => {
        if (current) setError(e.message);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [category, sort, price, criteria, retry]);
  function search(e: React.FormEvent) {
    e.preventDefault();
    const p = new URLSearchParams({ guests });
    if (q.trim()) p.set('q', q.trim());
    if (arrival) {
      p.set('checkIn', arrival);
      p.set('checkOut', departure);
    }
    setCriteria(p.toString());
    collection.current?.scrollIntoView({ behavior: 'smooth' });
  }
  const current = slides[slide],
    detailQuery = new URLSearchParams(criteria);
  const destination = detailQuery.get('q') || '';
  const adults = Number(detailQuery.get('guests') || 1);
  const showCollection =
    !destination ||
    hotels.length > 0 ||
    loading ||
    error ||
    filters ||
    price ||
    category !== 'All stays';
  function clearSearch() {
    setCriteria('');
    setQ('');
    setArrival('');
    setDeparture('');
    setGuests('1');
  }
  return (
    <main>
      <section className="hero" aria-label="Discover Indonesian hotels">
        <img
          key={current.photo}
          className="hero-img"
          src={'/images/' + current.photo + '.jpg'}
          alt="Tropical island resort with a pool and palms"
          fetchPriority="high"
        />
        <div className="hero-tint" />
        <div className="hero-inner">
          <div className="hero-copy">
            <span className="eyebrow">
              <i /> THE INDONESIA COLLECTION
            </span>
            <h1>
              Somewhere
              <br />
              <em>extraordinary.</em>
            </h1>
            <p>Discover exceptional stays across the Indonesian archipelago.</p>
          </div>
          <div className="hero-controls">
            <span>
              <MapPin size={15} />
              {current.place}
            </span>
            <div>
              <button aria-label="Previous destination" onClick={() => setSlide((slide + 2) % 3)}>
                <ChevronLeft size={17} />
              </button>
              <button aria-label="Next destination" onClick={() => setSlide((slide + 1) % 3)}>
                <ChevronRight size={17} />
              </button>
            </div>
          </div>
        </div>
      </section>
      <div className="container search-wrap">
        <form className="search-panel" onSubmit={search}>
          <label className="search-field destination">
            <MapPin />
            <span>
              Destination
              <input
                placeholder="Where are you going?"
                maxLength={120}
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </span>
          </label>
          <label className="search-field">
            <CalendarDays />
            <span>
              Check-in
              <input
                aria-label="Check-in"
                type="date"
                min={today()}
                required={!!departure}
                value={arrival}
                onChange={(e) => {
                  setArrival(e.target.value);
                  if (e.target.value >= departure)
                    setDeparture(e.target.value ? addDays(e.target.value, 1) : '');
                }}
              />
            </span>
          </label>
          <label className="search-field">
            <CalendarDays />
            <span>
              Check-out
              <input
                aria-label="Check-out"
                type="date"
                min={arrival ? addDays(arrival, 1) : today()}
                required={!!arrival}
                value={departure}
                onChange={(e) => setDeparture(e.target.value)}
              />
            </span>
          </label>
          <label className="search-field">
            <UsersRound />
            <span>
              Guests
              <select value={guests} onChange={(e) => setGuests(e.target.value)}>
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1} guest{i ? 's' : ''}
                  </option>
                ))}
              </select>
            </span>
          </label>
          <Button>
            <Search size={18} />
            Search
          </Button>
        </form>
      </div>
      <section className="container collection" ref={collection}>
        {showCollection && (
          <>
            <div className="section-heading">
              <div>
                <div className="kicker">
                  <i /> CURATED STAYS
                </div>
                <h2>The hotel collection</h2>
              </div>
              <button
                className={'filter btn btn-outline ' + (filters ? 'selected' : '')}
                onClick={() => setFilters(!filters)}
                aria-expanded={filters}
              >
                <SlidersHorizontal size={16} />
                Filters
              </button>
            </div>
            <div className="collection-tools">
              <div className="chips">
                {styles.map(({ name, Icon }) => (
                  <button
                    aria-pressed={category === name}
                    className={category === name ? 'chip selected' : 'chip'}
                    key={name}
                    onClick={() => setCategory(name)}
                  >
                    <Icon size={15} />
                    {name}
                  </button>
                ))}
              </div>
              <label className="sort">
                Sort by{' '}
                <select
                  aria-label="Sort hotels"
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                >
                  <option value="featured">Featured</option>
                  <option value="price">Lowest price</option>
                  <option value="rating">Top rated</option>
                </select>
                <ChevronDown size={14} />
              </label>
            </div>
            {filters && (
              <div className="filter-box">
                <label>
                  Nightly budget
                  <select value={price} onChange={(e) => setPrice(e.target.value)}>
                    <option value="">Any price</option>
                    <option value="1500000">Up to Rp 1.500.000</option>
                    <option value="2000000">Up to Rp 2.000.000</option>
                    <option value="2500000">Up to Rp 2.500.000</option>
                  </select>
                </label>
              </div>
            )}
            {criteria && !loading && (
              <div className="results-info">
                {hotels.length} curated stays match your search{' '}
                <button onClick={clearSearch}>Clear search</button>
              </div>
            )}
            {!destination && (
              <div className="directory-prompt">
                <MapPin size={17} />
                <Link href={'/directory?' + detailQuery}>
                  Browse all mapped hotels in Indonesia
                </Link>
                <span>Check partner availability</span>
              </div>
            )}
            {loading ? (
              <Skeleton />
            ) : error ? (
              <div className="empty" role="alert">
                {error}
                <Button onClick={() => setRetry(retry + 1)}>Try again</Button>
              </div>
            ) : hotels.length ? (
              <div className="cards">
                {hotels.map((h) => (
                  <HotelCard key={h.id} hotel={h} query={'?' + detailQuery} />
                ))}
              </div>
            ) : (
              <div className="empty">
                <LocateFixed />
                <h2>No matching stays</h2>
                <p>Try another destination, budget or date range.</p>
              </div>
            )}
          </>
        )}
        {destination && (
          <Directory
            key={criteria}
            initialQuery={destination}
            onClear={clearSearch}
            initialGuests={adults}
            initialDates={
              detailQuery.has('checkIn') && adults <= 9
                ? {
                    checkIn: detailQuery.get('checkIn')!,
                    checkOut: detailQuery.get('checkOut')!,
                    guests: adults,
                    demo: false,
                  }
                : null
            }
          />
        )}
      </section>
    </main>
  );
}
