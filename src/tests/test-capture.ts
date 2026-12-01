import { captureOrder } from '../paypal/capture.service';
import { formatPayPalError } from '../paypal/client';

const orderId = process.argv[2];

if (!orderId) {
  console.error('Usage: npm run test:capture -- <orderId>');
  process.exit(1);
}

(async () => {
  try {
    const result = await captureOrder(orderId);
    const capture = result.purchase_units?.[0]?.payments?.captures?.[0];

    console.log('Order status:  ', result.status);
    console.log('Capture id:    ', capture?.id);
    console.log('Capture status:', capture?.status);
    console.log('Amount:        ', capture?.amount.value, capture?.amount.currency_code);
  } catch (err) {
    console.error('Failed:', formatPayPalError(err));
  }
})();