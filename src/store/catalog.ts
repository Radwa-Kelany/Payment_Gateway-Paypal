// Prices live on the SERVER. The browser only sends a productId.
export const catalog: Record<string, { amount: string; currency: string; name: string }> = {
  'book-1': { amount: '1.00', currency: 'USD', name: 'Node.js Book' },
  'course-1': { amount: '2.00', currency: 'USD', name: 'TypeScript Course' },
};