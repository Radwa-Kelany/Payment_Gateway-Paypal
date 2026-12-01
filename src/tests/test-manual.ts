import { authorizeOrder } from '../paypal/authorize.service';
import {
  captureAuthorization,
  voidAuthorization,
  getAuthorization,
} from '../paypal/manualCapture.service';
import { formatPayPalError } from '../paypal/client';

const [action, id, amount] = process.argv.slice(2);

const usage = `Usage:
  npm run test:manual -- authorize <orderId>
  npm run test:manual -- capture   <authorizationId> [amount]
  npm run test:manual -- void      <authorizationId>
  npm run test:manual -- status    <authorizationId>`;

if (!action || !id) {
  console.error(usage);
  process.exit(1);
}

(async () => {
  try {
    switch (action) {
      case 'authorize': {
        const result = await authorizeOrder(id);
        const auth = result.purchase_units?.[0]?.payments?.authorizations?.[0];
        console.log('Order status:        ', result.status);
        console.log('Authorization id:    ', auth?.id);
        console.log('Authorization status:', auth?.status);
        console.log('Amount:              ', auth?.amount.value, auth?.amount.currency_code);
        console.log('Expires:             ', auth?.expiration_time);
        break;
      }
      case 'capture': {
        // no amount = full capture; with amount = partial, final
        const result = await captureAuthorization({
          authorizationId: id,
          amount,
          finalCapture: true,
        });
        console.log('Capture id:    ', result.id);
        console.log('Capture status:', result.status);
        console.log('Amount:        ', result.amount?.value, result.amount?.currency_code);
        break;
      }
      case 'void': {
        const result = await voidAuthorization(id);
        console.log('Authorization status:', result.status);
        break;
      }
      case 'status': {
        const result = await getAuthorization(id);
        console.log('Authorization status:', result.status);
        console.log('Amount:              ', result.amount.value, result.amount.currency);
        break;
      }
      default:
        console.error(usage);
    }
  } catch (err) {
    console.error('Failed:', formatPayPalError(err));
  }
})();


