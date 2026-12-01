import { getAccessToken, formatPayPalError } from '../paypal/client';

(async () => {
  try {
    const token = await getAccessToken();
    console.log('Success! Token starts with:', token.slice(0, 20) + '...');
  } catch (err) {
    console.error('Failed:', formatPayPalError(err));
  }
})();