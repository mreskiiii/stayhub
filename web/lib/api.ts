export type User = {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'CUSTOMER';
  active: boolean;
};
export type Room = {
  id: string;
  name: string;
  capacity: number;
  nightlyRate: number;
  active: boolean;
  hotelId: string;
};
export type Review = {
  stars: number;
  comment: string;
  createdAt: string;
  booking: { user: { name: string } };
};
export type Hotel = {
  id: string;
  name: string;
  city: string;
  region: string;
  category: string;
  images: string[];
  amenities: string[];
  description: string;
  price: number;
  rating: number | null;
  reviewCount: number;
  rooms: Room[];
  reviews?: Review[];
  active: boolean;
};
export type Payment = {
  status: string;
  provider: string;
  paidAt: string | null;
  bookingId: string;
  refundReference?: string;
};
export type Booking = {
  id: string;
  room: Room & { hotel: Hotel };
  checkIn: string;
  checkOut: string;
  expiresAt: string;
  guests: number;
  total: number;
  nightlyRate: number;
  status: string;
  payment: Payment;
  review: Review | null;
  user?: User;
};
export const money = (v: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(v);
export const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
export const addDays = (s: string, n: number) =>
  new Date(Date.parse(s) + n * 86400000).toISOString().slice(0, 10);
export const displayDate = (s: string) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(s));
export async function api<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const response = await fetch('/api' + path, {
    method,
    headers: { ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    cache: 'no-store',
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw Error(data.error || 'Unable to reach StayHub');
  }
  return response.status === 204 ? (undefined as T) : response.json();
}
