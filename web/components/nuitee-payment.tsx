'use client';
import { useState, useRef } from 'react';
import Script from 'next/script';
import Link from 'next/link';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { api } from '@/lib/api';

declare global {
  interface Window {
    LiteAPIPayment: new (config: {
      publicKey: 'sandbox' | 'live';
      secretKey: string;
      targetElement: string;
      returnUrl: string;
    }) => { handlePayment: () => void | Promise<void> };
  }
}
export function NuiteePayment({
  id,
  paymentSession,
  sandbox,
  policy,
  name,
  amount,
}: {
  id: string;
  paymentSession: string;
  sandbox: boolean;
  policy: string;
  name: string;
  amount: string;
}) {
  const started = useRef(false);
  const [error, setError] = useState(false);
  async function open() {
    if (started.current) return;
    started.current = true;
    try {
      const sdk = new window.LiteAPIPayment({
        publicKey: sandbox ? 'sandbox' : 'live',
        secretKey: paymentSession,
        targetElement: '#nuitee-payment',
        returnUrl: location.origin + '/nuitee-return?order=' + encodeURIComponent(id),
      });
      await sdk.handlePayment();
    } catch {
      setError(true);
    }
  }
  return (
    <div className="stack">
      <strong>{sandbox ? 'Nuitée test payment · Use only test data' : 'Nuitée payment'}</strong>
      <h2 id="order-heading">{name}</h2>
      <strong>{amount} total</strong>
      <p style={{ whiteSpace: 'pre-line' }}>{policy}</p>
      <p>
        After payment authorization, finish the reservation in My trips. Only a confirmed order
        secures your room.
      </p>
      <div id="nuitee-payment" />
      <Script
        src="https://payment-wrapper.liteapi.travel/dist/liteAPIPayment.js?v=a1"
        onReady={() => {
          void open();
        }}
        onError={() => setError(true)}
      />
      {error && (
        <p role="alert">Payment form unavailable. Check your order in My trips before retrying.</p>
      )}
      <Link className="text-link" href="/trips">
        Manage unfinished checkout in My trips
      </Link>
    </div>
  );
}

export function CheckoutActions({ id, reload }: { id: string; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  async function action(kind: 'complete' | 'abandon') {
    if (busy) return;
    if (
      kind === 'abandon' &&
      !window.confirm(
        'Close this unbooked checkout? Only continue if you have not authorized payment.',
      )
    )
      return;
    setBusy(true);
    try {
      await api('/directory/orders/' + id + '/' + kind, 'POST');
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      <p>
        Already authorized payment with Nuitée? Finish booking to request confirmation. Otherwise
        close this checkout before searching again.
      </p>
      <div>
        <Button disabled={busy} onClick={() => action('complete')}>
          {busy ? 'Checking…' : 'Finish booking'}
        </Button>{' '}
        <Button disabled={busy} variant="outline" onClick={() => action('abandon')}>
          Close unpaid checkout
        </Button>
      </div>
    </div>
  );
}
