(async function () {
  const mode = document.body.dataset.mode; // 'auto' or 'manual'
  const messageEl = document.getElementById('message');
  const productEl = document.getElementById('product');

  if (mode !== 'auto' && mode !== 'manual') {
    console.error('Missing or invalid data-mode on <body>');
    return;
  }

  // ---------- helpers ----------
  function show(text, isError) {
    messageEl.textContent = text;
    messageEl.style.color = isError ? '#b00020' : '#0a7a2f';
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const TEST_DELAY_MS = 10000; // set to 0 to turn the delay off
  // POST to our own server, never throws on HTTP errors
  async function api(path, body) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  }

  function loadSdk(clientId, currency, intent) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src =
        'https://www.paypal.com/sdk/js' +
        `?client-id=${encodeURIComponent(clientId)}` +
        `&currency=${encodeURIComponent(currency)}` +
        `&intent=${intent}`;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Failed to load PayPal SDK'));
      document.head.appendChild(s);
    });
  }

  // ---------- startup ----------
  try {
    const cfgRes = await fetch('/api/config');
    if (!cfgRes.ok) throw new Error(`/api/config failed (${cfgRes.status})`);
    const cfg = await cfgRes.json();

    // the SDK intent MUST match the server intent
    await loadSdk(
      cfg.clientId,
      cfg.currency,
      mode === 'auto' ? 'capture' : 'authorize',
    );
  } catch (err) {
    console.error(err);
    show('Could not load PayPal. Check the console.', true);
    return;
  }

  // ---------- PayPal buttons ----------
  paypal
    .Buttons({
      // 1) buyer clicked the button: ask OUR server to create the order
      createOrder: async () => {
        try {
          show('Creating order...');
          const r = await api(`/api/payments/${mode}/create`, {
            productId: productEl.value,
          });
          if (!r.ok) {
            show(r.data.error || 'Could not create order', true);
            throw new Error('create failed');
          }
          return r.data.id; // only the id, the SDK builds the popup URL itself
        } catch (err) {
          if (err.message !== 'create failed') {
            show('Network error, please try again.', true);
          }
          throw err;
        }
      },

      // 2) buyer approved in the popup: ask OUR server to capture / authorize
      onApprove: async (data, actions) => {
        const step = mode === 'auto' ? 'capture' : 'authorize';

        try {
          show('Processing payment...');

          await sleep(TEST_DELAY_MS);
          const r = await api(`/api/payments/${mode}/${data.orderID}/${step}`);
          // payment method refused: reopen the popup on the SAME order
          if (r.status === 422 && r.data.error === 'INSTRUMENT_DECLINED') {
            show('Payment method declined, please choose another one.', true);
            return actions.restart();
          }

          // 202 = PayPal accepted it but the final result is still pending
          if (r.status === 202) {
            show('Payment is pending. You will be notified when it completes.');
            return;
          }

          if (!r.ok) {
            show(r.data.error || 'Payment failed', true);
            return;
          }

          if (mode === 'auto') {
            show(`Paid. Capture id: ${r.data.captureId}`);
          } else {
            show(
              `Authorized (funds held). Authorization id: ${r.data.authorizationId}`,
            );
          }
        } catch (err) {
          console.error(err);
          show(
            'Network error. Do not pay again; check your order status first.',
            true,
          );
        }
      },

      onCancel: () => show('Payment cancelled.', true),

      onError: (err) => {
        console.error(err);
        show('Something went wrong with PayPal.', true);
      },
    })
    .render('#paypal-button');
})();
