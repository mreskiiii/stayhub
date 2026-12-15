'use client';
import { useState, useEffect, useRef } from 'react';
import { MapPinned, MapPin, ExternalLink, Search, Hotel as HotelIcon } from 'lucide-react';
import { api, displayDate } from '@/lib/api';
import { Button } from './ui/button';
import { DateSearch, RoomRates, type Dates, type Group, type Source } from './directory-rates';
import './directory-rates.css';
import '@/app/directory/directory.css';
type Place = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  address: string;
  nearby?: string;
};
type Results = {
  updated: string;
  total: number;
  page: number;
  pageSize: number;
  items: Place[];
  source: Source;
  demoAllowed: boolean;
};
export function Directory({
  initialQuery = '',
  initialPage = 1,
  initialDates = null,
  initialGuests = 1,
  onClear,
}: {
  initialQuery?: string;
  initialPage?: number;
  initialDates?: Dates | null;
  initialGuests?: number;
  onClear?: () => void;
}) {
  const heading = useRef<HTMLDivElement>(null);
  const Wrapper = onClear ? 'section' : 'main';
  const [term, setTerm] = useState(initialQuery),
    [q, setQ] = useState(initialQuery),
    [page, setPage] = useState(initialPage),
    [data, setData] = useState<Results | null>(null),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0);
  const [selection, setDates] = useState<Dates | null>(initialDates);
  const dates =
    selection && (selection.demo ? data?.demoAllowed : data && data.source !== 'offline')
      ? selection
      : null;
  const [rates, setRates] = useState<Record<string, Group>>({});
  const [rateError, setRateError] = useState('');
  const returnQuery = new URLSearchParams({ q, page: String(page) });
  if (dates) for (const [key, value] of Object.entries(dates)) returnQuery.set(key, String(value));
  useEffect(() => {
    let active = true;
    setRates({});
    setRateError('');
    if (!data?.items.length || !dates) return;
    api<Record<string, Group>>('/directory/offers', 'POST', {
      ids: data.items.map((p) => p.id),
      ...dates,
    })
      .then((groups) => {
        if (active) setRates(groups);
      })
      .catch((e) => {
        if (active) setRateError(e.message);
      });
    return () => {
      active = false;
    };
  }, [data, dates]);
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
    heading.current?.scrollIntoView({ behavior: 'smooth' });
  }
  return (
    <Wrapper className={onClear ? 'directory inline-directory' : 'container page directory'}>
      <div className="kicker" ref={heading} style={{ scrollMarginTop: 100 }}>
        <MapPinned size={17} />
        INDONESIA
      </div>
      {onClear ? (
        <div className="section-heading">
          <h2>Hotels near {q}</h2>
          <button className="text-link" onClick={onClear}>
            Clear search
          </button>
        </div>
      ) : (
        <>
          <h1>Hotel directory</h1>
          <p>
            Find hotels on OpenStreetMap or{' '}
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
        </>
      )}
      {initialGuests > 9 && (
        <p>
          Partner offers cover one room for up to nine adults. Choose a smaller group to check
          rates.
        </p>
      )}
      {!!data?.items.length && (
        <DateSearch
          source={data.source}
          demoAllowed={data.demoAllowed}
          initial={selection}
          initialGuests={initialGuests}
          onSearch={(selection) => {
            setRates({});
            setDates(selection);
          }}
        />
      )}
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
            {q && !onClear && (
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
          {dates && (
            <div className="directory-stay">
              {dates.demo
                ? 'Simulation · '
                : data.source === 'test'
                  ? 'Amadeus test · '
                  : data.source === 'nuitee-test'
                    ? 'Nuitée test · '
                    : ''}
              {displayDate(dates.checkIn)} – {displayDate(dates.checkOut)} · {dates.guests} adult
              {dates.guests === 1 ? '' : 's'} · 1 room
            </div>
          )}
          {rateError && (
            <p role="alert" className="error">
              {rateError}
            </p>
          )}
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
                  {dates && !rateError && (
                    <RoomRates
                      key={place.id + returnQuery.toString()}
                      group={rates[place.id]}
                      source={data.source}
                      dates={dates}
                      name={place.name}
                      pageQuery={returnQuery.toString()}
                    />
                  )}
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
    </Wrapper>
  );
}
