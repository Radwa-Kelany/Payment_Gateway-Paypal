import { createOrder } from '../paypal/orders.service';
import { formatPayPalError } from '../paypal/client';

(async () => {
  try {
    const auto = await createOrder({
      intent: 'CAPTURE',
      amount: '1.00',
      currency: 'USD',
      referenceId: 'ORDER-AUTO-1',
      description: 'Automatic capture test',
    });

    const manual = await createOrder({
      intent: 'AUTHORIZE',
      amount: '1.00',
      currency: 'USD',
      referenceId: 'ORDER-MANUAL-1',
      description: 'Manual capture test',
    });

    for (const [label, order] of [['AUTO', auto], ['MANUAL', manual]] as const) {
      const approveUrl = order.links.find(
        (l) => l.rel === 'payer-action' || l.rel === 'approve'
      )?.href;

      console.log(`\n--- ${label} ---`);
      console.log('id:     ', order.id);
      console.log('intent: ', order.intent);
      console.log('status: ', order.status);
      console.log('approve:', approveUrl);
    }
  } catch (err) {
    console.error('Failed:', formatPayPalError(err));
  }
})();