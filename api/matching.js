const normalized = (name) =>
  name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]/g, '');
export function matchHotel(place, hotels, validId = /^[A-Z0-9]{8}$/) {
  const name = normalized(place.name);
  if (name.length < 4) return null;
  const candidates = hotels.filter((h) => {
    if (
      !h.geoCode ||
      typeof h.hotelId !== 'string' ||
      !validId.test(h.hotelId) ||
      normalized(h.name || '') !== name
    )
      return false;
    const dLat = place.lat - h.geoCode.latitude,
      dLon = (place.lon - h.geoCode.longitude) * Math.cos((place.lat * Math.PI) / 180);
    return 111200 * Math.hypot(dLat, dLon) <= 250;
  });
  return candidates.length === 1 ? candidates[0].hotelId : null;
}

export async function resolveHotels(places, resolvePlace) {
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
  return { results, ids };
}
