import { Directory } from '@/components/directory';
export default async function DirectoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { q, page, checkIn, checkOut, guests, demo, sort } = await searchParams;
  const validDate = (value: string | undefined) =>
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value));
  const initialDates =
    checkIn &&
    checkOut &&
    validDate(checkIn) &&
    validDate(checkOut) &&
    Number(guests) >= 1 &&
    Number(guests) <= 9
      ? { checkIn, checkOut, guests: Number(guests), demo: demo === 'true' }
      : null;
  return (
    <Directory
      initialQuery={typeof q === 'string' ? q.slice(0, 120) : ''}
      initialPage={Number.isInteger(Number(page)) && Number(page) > 0 ? Number(page) : 1}
      initialDates={initialDates}
      initialSort={sort === 'name' ? 'name' : 'price'}
      initialGuests={Number(guests) || 1}
    />
  );
}
