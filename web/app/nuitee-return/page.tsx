'use client';
import { useEffect } from 'react';
export default function PaymentReturn() {
  useEffect(() => {
    const order = new URLSearchParams(location.search).get('order');
    // Discard any payment processor parameters. A redirect never establishes payment.
    location.replace('/trips' + (order && /^[a-z0-9]+$/i.test(order) ? '#order-' + order : ''));
  }, []);
  return (
    <main className="container page">
      <p>Returning to My trips to finish booking…</p>
    </main>
  );
}
