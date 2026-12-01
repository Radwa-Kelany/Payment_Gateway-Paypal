import { refundCapture } from '../paypal/refunds.service';
import { formatPayPalError } from '../paypal/client';

const [captureId, amount] = process.argv.slice(2);

if (!captureId) {
  console.error('Usage: npm run test:refund -- <captureId> [amount]');
  process.exit(1);
}

(async () => {
  try {
    const result = await refundCapture({ captureId, amount, note: 'Test refund' });
    console.log('Refund id:    ', result.id);
    console.log('Refund status:', result.status);
    console.log('Amount:       ', result.amount?.value, result.amount?.currency_code);
  } catch (err) {
    console.error('Failed:', formatPayPalError(err));
  }
})();