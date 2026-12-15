import { createHash } from 'node:crypto';
import { z } from 'zod';
import { Problem, requireValue, mode } from './config.js';
import { DAY } from './domain.js';

const environment = z.enum(['test', 'production']).parse(process.env.AMADEUS_ENV || 'test');
const host =
  environment === 'production'
    ? 'https://travel.api.amadeus.com'
    : 'https://test.travel.api.amadeus.com';
const {
  AMADEUS_CLIENT_ID: clientId,
  AMADEUS_CLIENT_SECRET: clientSecret,
  AMADEUS_AGENT_EMAIL: agentEmail,
} = process.env;
export const source = clientId && clientSecret ? environment : 'offline';
export const demoAllowed =
  source === 'offline' && mode === 'mock' && environment === 'test' && !clientId && !clientSecret;
const canBook =
  process.env.AMADEUS_BOOKING_ENABLED === 'true' &&
  z.string().email().safeParse(agentEmail).success;
let token,
  expires = 0,
  authRequest;
async function send(path, options) {
  try {
    return await fetch(host + path, {
      ...options,
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new Problem(503, 'Amadeus did not respond. Please try again later.');
  }
}
async function authenticate() {
  const response = await send('/v1/security/oauth2/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });
  const data = await response.json().catch(() => null);
  requireValue(response.ok && data?.access_token, 503, 'Amadeus authentication unavailable');
  token = data.access_token;
  expires = Date.now() + Math.max(0, Number(data.expires_in || 0) - 45) * 1000;
  return token;
}
async function accessToken() {
  requireValue(source !== 'offline', 503, 'Amadeus Enterprise access is not configured.');
  if (token && expires > Date.now()) return token;
  authRequest ??= authenticate().finally(() => {
    authRequest = undefined;
  });
  return authRequest;
}
async function request(path, body, refresh = true) {
  const response = await send(path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + (await accessToken()),
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 401) {
    expires = 0;
    if (!body && refresh) return request(path, undefined, false);
  }
  if (!body && response.status === 404) return null;
  if (body && [400, 403, 422].includes(response.status))
    throw new Problem(
      422,
      'The provider declined the reservation. Check the guest details and search again.',
    );
  requireValue(response.ok, 503, 'Amadeus is temporarily unavailable.');
  const result = await response.json().catch(() => null);
  requireValue(result?.data, 502, 'Amadeus returned an incomplete response.');
  return result.data;
}
const normalized = (name) =>
  name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]/g, '');
export function matchHotel(place, hotels) {
  const name = normalized(place.name);
  if (name.length < 4) return null;
  const candidates = hotels.filter((h) => {
    if (!h.geoCode || !/^[A-Z0-9]{8}$/.test(h.hotelId) || normalized(h.name || '') !== name)
      return false;
    const dLat = place.lat - h.geoCode.latitude,
      dLon = (place.lon - h.geoCode.longitude) * Math.cos((place.lat * Math.PI) / 180);
    return 111200 * Math.hypot(dLat, dLon) <= 250;
  });
  return candidates.length === 1 ? candidates[0].hotelId : null;
}
// Neighbouring listings share one radius lookup. Only verified IDs enter Hotel Search.
const tiles = new Map();
async function resolvePlace(place) {
  const latitude = place.lat.toFixed(2),
    longitude = place.lon.toFixed(2);
  const key = latitude + ',' + longitude;
  let tile = tiles.get(key);
  if (!tile || tile.until < Date.now()) {
    const path =
      '/v1/reference-data/locations/hotels/by-geocode?' +
      new URLSearchParams({
        latitude,
        longitude,
        radius: '2',
        radiusUnit: 'KM',
        hotelSource: 'ALL',
      });
    tile = {
      until: Date.now() + 3600000,
      rows: request(path).catch((e) => {
        tiles.delete(key);
        throw e;
      }),
    };
    if (tiles.size >= 512) tiles.delete(tiles.keys().next().value);
    tiles.set(key, tile);
  }
  return matchHotel(place, (await tile.rows) ?? []);
}
function parseOffer(row, stay) {
  if (
    !row?.id ||
    row.checkInDate !== stay.checkIn ||
    row.checkOutDate !== stay.checkOut ||
    Number(row.guests?.adults) !== stay.guests ||
    Number(row.roomQuantity ?? 1) !== 1
  )
    return null;
  const price = row.price;
  if (
    !/^[A-Z]{3}$/.test(price?.currency) ||
    !/^\d{1,14}(\.\d{1,4})?$/.test(price?.total) ||
    Number(price.total) <= 0
  )
    return null;
  const policy = row.policies || {};
  const guarantee = policy.paymentType;
  const noGuarantee =
    guarantee === 'NONE' && !policy.guarantee && !policy.deposit && !policy.prepay;
  const rules = policy.cancellations
    ?.map((c) =>
      [
        c.description?.text,
        c.deadline,
        c.amount && c.amount + ' ' + price.currency,
        c.percentage && c.percentage + '%',
      ]
        .filter(Boolean)
        .join(' · '),
    )
    .filter(Boolean)
    .join(' / ');
  return {
    offerId: row.id,
    room: row.room?.description?.text || row.room?.type || 'Standard room',
    currency: price.currency,
    total: String(price.total),
    policy: rules || 'Cancellation terms are set by the hotel.',
    paymentType: guarantee || 'UNSPECIFIED',
    bookable: canBook && noGuarantee,
  };
}
function offers(group, stay) {
  if (!group?.available) return [];
  return (group.offers || []).map((row) => parseOffer(row, stay)).filter(Boolean);
}
export async function searchAmadeus(places, stay) {
  const results = {},
    ids = new Map();
  let position = 0;
  async function worker() {
    while (position < places.length) {
      const place = places[position++];
      try {
        const id = await resolvePlace(place);
        if (!id) {
          results[place.id] = { state: 'unmatched' };
          continue;
        }
        if (!ids.has(id)) ids.set(id, []);
        ids.get(id).push(place);
      } catch {
        results[place.id] = { state: 'error' };
      }
    }
  }
  await Promise.all(Array.from({ length: 3 }, worker));
  const hotelIds = [...ids.keys()];
  for (let i = 0; i < hotelIds.length; i += 20) {
    const batch = hotelIds.slice(i, i + 20);
    const query = new URLSearchParams({
      hotelIds: batch.join(','),
      checkInDate: stay.checkIn,
      checkOutDate: stay.checkOut,
      adults: String(stay.guests),
      roomQuantity: '1',
      currency: 'IDR',
      bestRateOnly: 'false',
      lang: 'EN',
    });
    try {
      const groups = (await request('/v3/shopping/hotel-offers?' + query)) || [];
      for (const id of batch) {
        const group = groups.find((row) => row.hotel?.hotelId === id);
        const rates = offers(group, stay);
        for (const place of ids.get(id))
          results[place.id] = {
            state: rates.length ? 'available' : 'no-offer',
            hotelId: id,
            rates,
          };
      }
    } catch {
      for (const id of batch)
        for (const place of ids.get(id)) results[place.id] = { state: 'error' };
    }
  }
  return results;
}
export function demoRate(place, stay) {
  const seed = createHash('sha256')
    .update([place.id, stay.checkIn, stay.checkOut, stay.guests].join('|'))
    .digest('hex');
  const nights = (Date.parse(stay.checkOut) - Date.parse(stay.checkIn)) / DAY;
  return {
    state: 'available',
    hotelId: place.id,
    rates: [
      {
        offerId: seed,
        room: 'Example room',
        total: String((450000 + (parseInt(seed.slice(0, 4), 16) % 30) * 50000) * nights),
        currency: 'IDR',
        policy: 'Simulation only. No hotel will receive this booking.',
        paymentType: 'DEMO',
        bookable: true,
      },
    ],
  };
}
export async function recheck(quote) {
  const group = await request(
    '/v3/shopping/hotel-offers/' + encodeURIComponent(quote.offerId) + '?lang=EN',
  );
  const current = offers(group, quote).find((rate) => rate.offerId === quote.offerId);
  requireValue(
    group?.hotel?.hotelId === quote.hotelId &&
      current?.bookable &&
      current.currency === quote.currency &&
      Number(current.total) === Number(quote.total) &&
      current.room === quote.room &&
      current.policy === quote.policy &&
      current.paymentType === quote.paymentType,
    409,
    'Availability, price or terms changed. Search again before booking.',
  );
}
export async function submitOrder(quote, guest, email) {
  const payload = {
    type: 'hotel-order',
    guests: [{ tid: 1, ...guest, email }],
    travelAgent: { contact: { email: agentEmail } },
    payment: { method: 'TRAVEL_AGENT_ID' },
    roomAssociations: [{ guestReferences: [{ guestReference: '1' }], hotelOfferId: quote.offerId }],
  };
  // Only pay-at-property offers explicitly returned without a guarantee reach this call.
  const order = await request('/v2/booking/hotel-orders', { data: payload });
  const booking = order.hotelBookings?.[0];
  const confirmation =
    booking?.hotelProviderInformation?.[0]?.confirmationNumber ||
    booking?.hotelProviderInformation?.confirmationNumber ||
    booking?.confirmationNumber;
  requireValue(order.id && booking, 502, 'Provider confirmation pending review.');
  const status = booking.bookingStatus || booking.status;
  if (status === 'DENIED') return { orderId: order.id, status: 'DECLINED', stayKey: null };
  return {
    orderId: order.id,
    confirmation: confirmation || null,
    status: status === 'CONFIRMED' ? 'CONFIRMED' : 'PENDING',
  };
}
