import { Problem, requireValue, origin } from './config.js';
import { matchHotel, resolveHotels } from './matching.js';

const key = process.env.NUITEE_API_KEY?.trim();
if (key && !/^(?:sand|sandbox|prod)_\S+$/.test(key))
  throw Error('Check NUITEE_API_KEY configuration.');
export const nuiteeSource = !key ? null : key.startsWith('prod_') ? 'nuitee-live' : 'nuitee-test';
const canBook =
  process.env.NUITEE_BOOKING_ENABLED === 'true' &&
  (nuiteeSource === 'nuitee-test' || origin.startsWith('https://'));

async function request(path, body) {
  const host = path.startsWith('/rates/') ? 'book' : 'api';
  let res;
  try {
    res = await fetch('https://' + host + '.liteapi.travel/v3.0' + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'X-API-Key': key, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(host === 'book' ? 25000 : 12000),
    });
  } catch {
    throw new Problem(503, 'Nuitée did not respond. Please try again later.');
  }
  if (path === '/rates/prebook' && [400, 404, 409, 422].includes(res.status))
    throw new Problem(409, 'Offer unavailable. Check availability again.');
  requireValue(res.ok, 503, 'Nuitée is currently unavailable.');
  const payload = await res.json().catch(() => null);
  requireValue(payload?.data && !payload.error, 502, 'Incomplete response from Nuitée.');
  return payload.data;
}

// Only cache identity, never price or availability. Use the free hotel list endpoint.
const tiles = new Map();
async function resolvePlace(place) {
  const params = new URLSearchParams({
    countryCode: 'ID',
    latitude: place.lat.toFixed(2),
    longitude: place.lon.toFixed(2),
    radius: '1500',
    limit: '500',
  }).toString();
  let tile = tiles.get(params);
  if (!tile || tile.until <= Date.now()) {
    tile = {
      until: Date.now() + 3600000,
      rows: request('/data/hotels?' + params)
        .then((rows) => {
          requireValue(Array.isArray(rows) && rows.length < 500, 502, 'Hotel list incomplete.');
          return rows.map((h) => ({
            hotelId: h.id,
            name: h.name,
            geoCode: h.location ?? { latitude: h.latitude, longitude: h.longitude },
          }));
        })
        .catch((e) => {
          tiles.delete(params);
          throw e;
        }),
    };
    if (tiles.size >= 512) tiles.delete(tiles.keys().next().value);
    tiles.set(params, tile);
  }
  return matchHotel(place, await tile.rows, /^[A-Za-z0-9_-]{1,80}$/);
}

function parseRate(offer, guests) {
  if (offer?.rates?.length !== 1) return null;
  const rate = offer.rates[0],
    price = rate?.retailRate?.total?.[0];
  if (
    !rate?.name ||
    price?.currency !== 'IDR' ||
    !(Number(price.amount) > 0) ||
    !/^\d{1,14}(\.\d{1,4})?$/.test(String(price.amount)) ||
    (rate.adultCount != null && Number(rate.adultCount) !== guests)
  )
    return null;
  const cancellation = rate.cancellationPolicies;
  const penalties = (cancellation?.cancelPolicyInfos || []).map((c) =>
    [c.cancelTime, c.timezone, c.amount, c.currency, c.type].filter((v) => v != null).join(' '),
  );
  const tag = cancellation?.refundableTag;
  const rules =
    tag === 'NRFN' || tag === 'NRF'
      ? 'Non-refundable'
      : tag === 'RFN'
        ? 'Refundable subject to cancellation terms'
        : 'Cancellation terms unavailable';
  const extras = (rate.retailRate.taxesAndFees || []).filter((t) => t.included !== true);
  const policy = [
    rules,
    ...penalties,
    ...extras.map((t) =>
      ['Excluded fee', t.description, t.amount, t.currency].filter(Boolean).join(' '),
    ),
  ].join(' · ');
  return {
    room: [rate.name, rate.boardName].filter(Boolean).join(' · '),
    policy,
    total: String(Number(price.amount)),
    currency: 'IDR',
    paymentType: 'NUITEE_SDK',
    offerId: offer.offerId,
    bookable: Boolean(
      canBook &&
      offer.offerId &&
      !extras.length &&
      (tag === 'NRFN' || tag === 'NRF' || (tag === 'RFN' && penalties.length)),
    ),
  };
}

export async function searchNuitee(places, dates) {
  const { results, ids } = await resolveHotels(places, resolvePlace);
  if (!ids.size) return results;
  const groups = await request('/hotels/rates', {
    hotelIds: [...ids.keys()],
    checkin: dates.checkIn,
    checkout: dates.checkOut,
    currency: 'IDR',
    guestNationality: 'ID',
    occupancies: [{ adults: dates.guests }],
    maxRatesPerHotel: 3,
    timeout: 8,
  });
  requireValue(Array.isArray(groups), 502, 'Incomplete rate list.');
  for (const [hotelId, list] of ids) {
    const group = groups.find((g) => g.hotelId === hotelId);
    const rates = (group?.roomTypes || [])
      .map((o) => parseRate(o, dates.guests))
      .filter(Boolean)
      .sort((a, b) => Number(a.total) - Number(b.total))
      .slice(0, 3);
    for (const place of list)
      results[place.id] = { hotelId, state: rates.length ? 'available' : 'no-offer', rates };
  }
  return results;
}

export async function prepareCheckout(quote) {
  requireValue(canBook && quote.paymentType === 'NUITEE_SDK', 409, 'Booking is unavailable.');
  const data = await request('/rates/prebook', { offerId: quote.offerId, usePaymentSdk: true });
  const rate = data.roomTypes?.length === 1 && parseRate(data.roomTypes[0], quote.guests);
  requireValue(
    rate &&
      rate.room === quote.room &&
      rate.policy === quote.policy &&
      rate.total === quote.total &&
      data.currency === quote.currency &&
      Number(data.price) === Number(quote.total) &&
      data.hotelId === quote.hotelId &&
      data.checkin === quote.checkIn &&
      data.checkout === quote.checkOut &&
      (!data.offerId || data.offerId === quote.offerId),
    409,
    'The room, price or terms changed. Check availability again.',
  );
  const { prebookId, transactionId, secretKey } = data;
  requireValue(prebookId && transactionId && secretKey, 502, 'Payment session unavailable.');
  return { prebookId, transactionId, secretKey, terms: data.termsAndConditions || '' };
}

export async function completeCheckout(record, email) {
  const { prebookId, transactionId, firstName, lastName } = record.checkout;
  const holder = { firstName, lastName, email };
  const result = await request('/rates/book', {
    prebookId,
    clientReference: record.id,
    holder,
    guests: [{ ...holder, occupancyNumber: 1 }],
    payment: { method: 'TRANSACTION_ID', transactionId },
  });
  requireValue(result.bookingId, 502, 'Booking status unavailable.');
  const status =
    result.status === 'CONFIRMED'
      ? 'CONFIRMED'
      : ['PENDING', 'PENDING_CONFIRMATION'].includes(result.status)
        ? 'PENDING'
        : 'REVIEW';
  return { orderId: result.bookingId, status, confirmation: result.hotelConfirmationCode || null };
}
