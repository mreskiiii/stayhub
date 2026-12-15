'use client';
import { useState, useEffect } from 'react';
import { MapPinned, MapPin, ExternalLink, Search, Hotel as HotelIcon } from 'lucide-react';
import { api, displayDate } from '@/lib/api';
import { Button } from './ui/button';
type Place = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  address: string;
  nearby?: string;
};
type Results = { updated: string; total: number; page: number; pageSize: number; items: Place[] };
export function Directory({ initialQuery = '' }: { initialQuery?: string }) {
  const [term, setTerm] = useState(initialQuery),
    [q, setQ] = useState(initialQuery),
    [page, setPage] = useState(1),
    [data, setData] = useState<Results | null>(null),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    setData(null);
    api<Results>('/directory?' + new URLSearchParams({ q, page: String(page) }))
      .then((result) => {
        if (active) setData(result);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [page, q, retry]);
  const pages = data ? Math.ceil(data.total / data.pageSize) : 0;
  function changePage(next: number) {
    setPage(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  return (
    <main className="container page directory">
      <div className="kicker">
        <MapPinned size={17} />
        INDONESIA
      </div>
      <h1>Hotel directory</h1>
      <p>
        Explore locations on OpenStreetMap. For rates and availability,{' '}
        <a className="text-link" href="/">
          search bookable stays
        </a>
        .
      </p>
      <form
        className="directory-search"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setQ(term.trim());
        }}
      >
        <input
          aria-label="Search the hotel directory"
          placeholder="Hotel, city or nearby town"
          value={term}
          maxLength={120}
          onChange={(e) => setTerm(e.target.value)}
        />
        <Button>
          <Search size={17} />
          Search
        </Button>
      </form>
      {error ? (
        <div className="empty" role="alert">
          {error}
          <Button onClick={() => setRetry(retry + 1)}>Retry</Button>
        </div>
      ) : !data ? (
        <div className="skeleton" role="status" aria-label="Loading directory" />
      ) : (
        <>
          <div className="directory-meta">
            <strong aria-live="polite">
              {data.total.toLocaleString('en-US')} hotel listings{q ? ' for “' + q + '”' : ''}
            </strong>
            {q && (
              <button
                className="text-link"
                onClick={() => {
                  setTerm('');
                  setQ('');
                  setPage(1);
                }}
              >
                Clear search
              </button>
            )}
            <small>
              Updated {displayDate(data.updated)} ·{' '}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noopener noreferrer"
              >
                © OpenStreetMap contributors
              </a>
            </small>
          </div>
          {data.total === 0 ? (
            <div className="empty">Try another hotel name or a nearby town.</div>
          ) : (
            <div className="directory-list">
              {data.items.map((place) => (
                <article key={place.id}>
                  <div className="directory-symbol">
                    <HotelIcon size={22} />
                  </div>
                  <div>
                    <h2>{place.name}</h2>
                    <p>
                      {[place.address, place.nearby ? 'Near ' + place.nearby : null]
                        .filter(Boolean)
                        .join(' · ') || 'Indonesia'}
                    </p>
                    <small>
                      <MapPin size={13} />
                      {place.lat.toFixed(5)}, {place.lon.toFixed(5)}
                    </small>
                  </div>
                  <a
                    className="text-link"
                    target="_blank"
                    rel="noopener noreferrer"
                    href={'https://www.openstreetmap.org/' + place.id}
                  >
                    View map <ExternalLink size={14} />
                  </a>
                </article>
              ))}
            </div>
          )}
          {pages > 1 && (
            <div className="directory-pages">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => changePage(page - 1)}
              >
                Previous
              </Button>
              <span>
                {page} / {pages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= pages}
                onClick={() => changePage(page + 1)}
              >
                Next
              </Button>
            </div>
          )}
          <p className="directory-license">
            Nearby towns are estimated from map coordinates. Listings may be incomplete or
            duplicated.{' '}
            <a href="/api/directory/download" download>
              Download data
            </a>{' '}
            · <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</a>
          </p>
        </>
      )}
    </main>
  );
}
