const string = { type: 'string' },
  integer = { type: 'integer' },
  bool = { type: 'boolean' },
  date = { type: 'string', format: 'date' };
const object = (properties, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
});
const array = (items) => ({ type: 'array', items });
const ref = (name) => ({ $ref: '#/components/schemas/' + name });
const hotelFields = {
  name: string,
  city: string,
  region: string,
  description: string,
  category: { enum: ['Beachfront', 'Nature', 'Heritage', 'City'], type: 'string' },
  images: array(string),
  amenities: array(string),
  active: bool,
};
const roomFields = {
  hotelId: string,
  name: string,
  capacity: integer,
  nightlyRate: integer,
  active: bool,
};
const schemas = {
  User: object({
    id: string,
    name: string,
    email: string,
    role: { type: 'string', enum: ['CUSTOMER', 'ADMIN'] },
    active: bool,
  }),
  Room: object({ id: string, ...roomFields }),
  Hotel: object(
    {
      id: string,
      ...hotelFields,
      rooms: array(ref('Room')),
      price: integer,
      rating: { type: 'number', nullable: true },
      reviewCount: integer,
    },
    ['id', 'name', 'rooms'],
  ),
  Payment: object(
    {
      bookingId: string,
      provider: string,
      status: string,
      paidAt: { type: 'string', nullable: true },
      refundReference: { type: 'string', nullable: true },
    },
    ['bookingId', 'provider', 'status'],
  ),
  Booking: object({
    id: string,
    roomId: string,
    room: ref('Room'),
    checkIn: date,
    checkOut: date,
    guests: integer,
    total: integer,
    nightlyRate: integer,
    status: string,
    expiresAt: string,
    payment: ref('Payment'),
  }),
  Error: object({ error: string }),
};
const paths = {};
function endpoint(method, path, tag, summary, options = {}) {
  const { publicRoute, body, response, code = 200, query = {}, header, binary } = options;
  const params = [...path.matchAll(/\{(\w+)\}/g)].map((m) => ({
    in: 'path',
    name: m[1],
    required: true,
    schema: string,
  }));
  for (const [name, schema] of Object.entries(query)) params.push({ in: 'query', name, schema });
  if (header)
    params.push({
      in: 'header',
      name: header,
      required: true,
      schema: { type: 'string', format: 'uuid' },
    });
  const media = binary ? 'application/pdf' : 'application/json';
  (paths[path] ??= {})[method] = {
    tags: [tag],
    summary,
    security: publicRoute ? [] : [{ session: [] }],
    parameters: params,
    ...(body
      ? { requestBody: { required: true, content: { 'application/json': { schema: body } } } }
      : {}),
    responses: {
      [code]: {
        description: 'Success',
        ...(code === 204
          ? {}
          : {
              content: {
                [media]: {
                  schema: binary
                    ? { type: 'string', format: 'binary' }
                    : response || { type: 'object' },
                },
              },
            }),
      },
      default: {
        description: 'Validation, access or conflict error',
        content: { 'application/json': { schema: ref('Error') } },
      },
    },
  };
}
const auth = {
  email: { type: 'string', format: 'email' },
  password: { type: 'string', format: 'password' },
};
endpoint('get', '/health', 'System', 'Check database connectivity', { publicRoute: true });
endpoint(
  'post',
  '/directory/offers',
  'Directory reservations',
  'Match up to 24 directory listings and get stay totals',
  {
    publicRoute: true,
    body: object(
      {
        ids: { type: 'array', items: string, minItems: 1, maxItems: 24 },
        checkIn: date,
        checkOut: date,
        guests: { type: 'integer', minimum: 1, maximum: 9 },
        demo: bool,
      },
      ['ids', 'checkIn', 'checkOut', 'guests'],
    ),
    response: {
      type: 'object',
      additionalProperties: object(
        {
          state: { type: 'string', enum: ['available', 'unmatched', 'no-offer', 'error'] },
          rates: array(
            object(
              {
                room: string,
                currency: string,
                total: string,
                bookable: bool,
                policy: string,
                paymentType: string,
                quote: string,
              },
              ['room', 'currency', 'total', 'bookable'],
            ),
          ),
        },
        ['state'],
      ),
    },
  },
);
endpoint(
  'post',
  '/directory/orders',
  'Directory reservations',
  'Recheck an offer and submit one reservation',
  {
    header: 'Idempotency-Key',
    code: 201,
    body: object(
      {
        quote: string,
        guest: object(
          {
            title: { type: 'string', enum: ['MR', 'MS', 'MRS'] },
            firstName: string,
            lastName: string,
            phone: string,
            nationality: {
              type: 'string',
              enum: ['ID'],
              description: 'Nuitée requires ID. Amadeus requires phone and title.',
            },
          },
          ['firstName', 'lastName'],
        ),
      },
      ['quote'],
    ),
  },
);
endpoint(
  'get',
  '/directory/orders',
  'Directory reservations',
  'Read your directory bookings and provider references',
  { response: array({ type: 'object' }) },
);
endpoint(
  'post',
  '/directory/orders/{id}/cancel-demo',
  'Directory reservations',
  'Cancel a local simulation',
  {
    body: object({}),
    code: 204,
  },
);
endpoint(
  'post',
  '/directory/orders/{id}/complete',
  'Directory reservations',
  'Complete a Nuitée checkout using its stored payment reference',
  { body: object({}) },
);
endpoint(
  'post',
  '/directory/orders/{id}/abandon',
  'Directory reservations',
  'Close an unfinished Nuitée checkout',
  { body: object({}), code: 204 },
);
endpoint('get', '/directory', 'Catalogue', 'Browse Indonesian hotel listings from OpenStreetMap', {
  publicRoute: true,
  query: {
    q: string,
    page: integer,
    sort: {
      type: 'string',
      enum: ['name', 'demo-price'],
      description:
        'Demo price ordering requires checkIn, checkOut and guests in local simulation mode.',
    },
    checkIn: date,
    checkOut: date,
    guests: { type: 'integer', minimum: 1, maximum: 9 },
  },
  response: object({
    updated: string,
    source: {
      type: 'string',
      enum: ['offline', 'test', 'production', 'nuitee-test', 'nuitee-live'],
    },
    demoAllowed: bool,
    total: integer,
    pageSize: integer,
    page: integer,
    items: array(
      object(
        {
          id: string,
          name: string,
          lat: { type: 'number' },
          lon: { type: 'number' },
          address: string,
          nearby: string,
        },
        ['id', 'name', 'lat', 'lon'],
      ),
    ),
  }),
});
endpoint('post', '/auth/register', 'Account', 'Create a customer and start a session', {
  publicRoute: true,
  code: 201,
  body: object({ name: string, ...auth }),
  response: ref('User'),
});
endpoint('post', '/auth/login', 'Account', 'Start an eight-hour session', {
  publicRoute: true,
  body: object(auth),
  response: ref('User'),
});
endpoint('get', '/auth/me', 'Account', 'Read current profile', { response: ref('User') });
endpoint('get', '/bookings/{id}/voucher', 'Reservations', 'Read a confirmed booking for printing', {
  response: ref('Booking'),
});
endpoint('post', '/auth/forgot-password', 'Account', 'Request a one-time password reset link', {
  publicRoute: true,
  code: 202,
  body: object({ email: auth.email }),
});
endpoint(
  'post',
  '/auth/reset-password',
  'Account',
  'Set a new password and revoke previous sessions',
  { publicRoute: true, code: 204, body: object({ token: string, password: auth.password }) },
);
endpoint('post', '/auth/logout', 'Account', 'Clear session cookie', {
  code: 204,
  body: object({}),
});
endpoint('get', '/hotels', 'Catalogue', 'Search available hotels', {
  publicRoute: true,
  query: {
    q: string,
    category: string,
    sort: { type: 'string', enum: ['featured', 'price', 'rating'] },
    maxPrice: integer,
    guests: integer,
    checkIn: date,
    checkOut: date,
  },
  response: array(ref('Hotel')),
});
endpoint('get', '/hotels/{id}', 'Catalogue', 'Read hotel, rooms, gallery and guest reviews', {
  publicRoute: true,
  response: ref('Hotel'),
});
endpoint(
  'get',
  '/rooms/{id}/availability',
  'Catalogue',
  'Read unavailable dates in a 42-day window',
  {
    publicRoute: true,
    query: { from: date },
    response: object({ from: date, days: integer, unavailable: array(date) }),
  },
);
endpoint('get', '/wishlist', 'Wishlist', 'List saved hotels', { response: array(ref('Hotel')) });
endpoint('put', '/wishlist/{id}', 'Wishlist', 'Save a hotel', { code: 204, body: object({}) });
endpoint('delete', '/wishlist/{id}', 'Wishlist', 'Remove a saved hotel', { code: 204 });
endpoint('post', '/bookings', 'Reservations', 'Hold a room for 15 minutes', {
  header: 'Idempotency-Key',
  body: object({ roomId: string, checkIn: date, checkOut: date, guests: integer }),
  response: ref('Booking'),
  code: 201,
});
endpoint('get', '/bookings', 'Reservations', 'List your reservations', {
  response: array(ref('Booking')),
});
endpoint(
  'post',
  '/bookings/{id}/cancel',
  'Reservations',
  'Cancel a current or future reservation',
  { body: object({}), code: 204 },
);
endpoint('get', '/bookings/{id}/invoice', 'Reservations', 'Download a paid booking invoice', {
  binary: true,
});
endpoint('post', '/bookings/{id}/review', 'Reservations', 'Review a completed stay once', {
  code: 201,
  body: object({ stars: integer, comment: string }),
});
endpoint(
  'post',
  '/bookings/{id}/checkout',
  'Payments',
  'Create or reuse a hosted checkout session',
  { body: object({}), response: object({ provider: string, url: string }, ['provider']) },
);
endpoint('post', '/bookings/{id}/mock-pay', 'Payments', 'Settle a mock reservation', {
  body: object({}),
});
endpoint(
  'post',
  '/payments/webhook',
  'Payments',
  'Verify notification and fetch authoritative Midtrans status',
  {
    publicRoute: true,
    body: object({
      order_id: string,
      status_code: string,
      gross_amount: string,
      signature_key: string,
    }),
  },
);
endpoint('get', '/admin/reports', 'Admin', 'Read revenue and room-night occupancy by hotel', {
  query: { from: date, to: date },
  response: object({
    from: date,
    to: date,
    bookings: integer,
    revenue: integer,
    occupied: integer,
    capacity: integer,
    rows: array(
      object({
        name: string,
        revenue: integer,
        occupied: integer,
        capacity: integer,
        occupancy: { type: 'number' },
      }),
    ),
  }),
});
endpoint('get', '/admin/hotels', 'Admin', 'List inventory including archived rooms', {
  response: array(ref('Hotel')),
});
for (const [resource, fields] of [
  ['hotels', hotelFields],
  ['rooms', roomFields],
]) {
  endpoint('post', '/admin/' + resource, 'Admin', 'Create ' + resource.slice(0, -1), {
    code: 201,
    body: object(
      fields,
      Object.keys(fields).filter((k) => k !== 'active'),
    ),
  });
  endpoint(
    'patch',
    '/admin/' + resource + '/{id}',
    'Admin',
    'Update or archive ' + resource.slice(0, -1),
    { body: object(fields, []) },
  );
}
endpoint('get', '/admin/bookings', 'Admin', 'List all reservations', {
  response: array(ref('Booking')),
});
endpoint('get', '/admin/customers', 'Admin', 'List customers and booking counts', {
  response: array(
    object({
      id: string,
      name: string,
      email: string,
      active: bool,
      _count: object({ bookings: integer }),
    }),
  ),
});
endpoint('patch', '/admin/customers/{id}', 'Admin', 'Enable or disable a customer', {
  body: object({ active: bool }),
});
endpoint('get', '/admin/payments', 'Admin', 'Read payment ledger', {
  response: array(ref('Payment')),
});
endpoint('post', '/admin/payments/{id}/refund', 'Admin', 'Record an already completed refund', {
  body: object({ reference: string }),
  code: 204,
});
export const spec = {
  openapi: '3.0.3',
  info: {
    title: 'StayHub API',
    version: '1.0.0',
    description:
      'All prices are integer IDR. Stay dates are Jakarta calendar dates with exclusive checkout. Mutations accept application/json.',
  },
  servers: [{ url: '/api' }],
  components: {
    securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: 'stayhub_session' } },
    schemas,
  },
  paths,
};
