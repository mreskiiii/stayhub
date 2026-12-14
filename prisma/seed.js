import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { DAY, today } from '../api/domain.js';
const db = new PrismaClient();
const places = [
  [
    '01-telaga',
    'Telaga House',
    'Ubud',
    'Bali',
    'Nature',
    'ubud',
    1850000,
    'A hillside hideaway among the rice terraces of Ubud. Wake to birdsong, take breakfast on a shaded veranda, then follow the footpath to the village.',
    ['Garden', 'Pool', 'Spa'],
  ],
  [
    '02-sagara',
    'Sagara Coast Retreat',
    'Uluwatu',
    'Bali',
    'Beachfront',
    'coast',
    2650000,
    'Salt air, limestone cliffs and a long infinity pool overlooking the Indian Ocean. Intimate suites pair handwoven textiles with cool stone floors.',
    ['Ocean view', 'Pool', 'Breakfast'],
  ],
  [
    '03-kedaton',
    'The Kedaton Residence',
    'Yogyakarta',
    'Java',
    'Heritage',
    'heritage',
    1350000,
    'A courtyard residence inspired by Javanese craft. Spend the morning exploring the old city and return for tea beneath carved teak eaves.',
    ['Courtyard', 'Restaurant', 'Breakfast'],
  ],
  [
    '04-aru',
    'Aru Island Lodge',
    'Labuan Bajo',
    'Flores',
    'Beachfront',
    'island',
    2450000,
    'A small island lodge for slow mornings on the water and sunset boat trips across the Flores Sea.',
    ['Beach access', 'Snorkelling', 'Breakfast'],
  ],
  [
    '05-taman',
    'Taman Sari Villas',
    'Bandung',
    'West Java',
    'Nature',
    'garden',
    1550000,
    'Private villas in a cool highland garden close to tea estates and forest walking trails.',
    ['Garden', 'Spa', 'Breakfast'],
  ],
  [
    '06-senara',
    'Senara City House',
    'Menteng',
    'Jakarta',
    'City',
    'pool',
    1750000,
    'A quiet rooftop pool and an Indonesian tasting menu above the tree-lined streets of Menteng.',
    ['Pool', 'Restaurant', 'Gym'],
  ],
];
async function main() {
  const pw = process.env.DEMO_PASSWORD;
  if (!pw || pw.length < 10) throw Error('Set DEMO_PASSWORD or run npm run setup:env');
  const passwordHash = await bcrypt.hash(pw, 12);
  for (const [email, name, role] of [
    ['admin@stayhub.test', 'Ayu Santoso', 'ADMIN'],
    ['guest@stayhub.test', 'Raka Putra', 'CUSTOMER'],
  ]) {
    await db.user.upsert({
      where: { email },
      update: {},
      create: { email, name, role, passwordHash },
    });
  }
  const fixtureHash = await bcrypt.hash(randomBytes(32).toString('hex'), 10);
  for (const [
    index,
    [id, name, city, region, category, photo, price, description, amenities],
  ] of places.entries()) {
    const data = {
      name,
      city,
      region,
      category,
      description,
      amenities: [...amenities, 'Wi-Fi'],
      images: [photo, 'suite', photo === 'pool' ? 'coast' : 'pool'].map(
        (i) => '/images/' + i + '.jpg',
      ),
    };
    await db.hotel.upsert({ where: { id }, update: {}, create: { id, ...data } });
    for (const [n, title] of ['Terrace suite', 'Garden residence'].entries()) {
      const rid = id + '-' + n;
      await db.room.upsert({
        where: { id: rid },
        update: {},
        create: {
          id: rid,
          hotelId: id,
          name: title,
          capacity: n ? 4 : 2,
          nightlyRate: price + n * 650000,
        },
      });
    }
    const email = 'traveler' + index + '@example.invalid';
    const user = await db.user.upsert({
      where: { email },
      update: {},
      create: {
        name: ['Nadia', 'Dewi', 'Intan', 'Bima', 'Sari', 'Aditya'][index],
        email,
        passwordHash: fixtureHash,
        active: false,
      },
    });
    const checkOut = new Date(Date.parse(today()) - (index + 2) * DAY),
      checkIn = new Date(+checkOut - 2 * DAY);
    const bid = 'sample-' + id;
    await db.booking.upsert({
      where: { id: bid },
      update: {},
      create: {
        id: bid,
        userId: user.id,
        roomId: id + '-0',
        checkIn,
        checkOut,
        guests: 2,
        nightlyRate: price,
        total: price * 2,
        status: 'CONFIRMED',
        expiresAt: checkIn,
        createdAt: checkIn,
        requestKey: bid,
        payment: { create: { provider: 'mock', status: 'PAID', paidAt: checkIn } },
        review: {
          create: {
            stars: index === 4 ? 4 : 5,
            comment: [
              'We loved the quiet terrace at breakfast.',
              'Beautiful ocean views from the pool.',
              'Thoughtful details and a lovely courtyard.',
              'The sunset over the bay was unforgettable.',
              'A peaceful base for the tea gardens.',
              'A welcome retreat after a day in the city.',
            ][index],
          },
        },
        nights: {
          createMany: { data: [checkIn, new Date(+checkIn + DAY)].map((day) => ({ day })) },
        },
      },
    });
  }
  console.log(
    'Seed ready: six Indonesian properties, twelve bookable rooms and two demo accounts.',
  );
}
try {
  await main();
} finally {
  await db.$disconnect();
}
