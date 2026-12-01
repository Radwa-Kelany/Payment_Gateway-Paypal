import type { Prisma, PaymentMode, PaymentStatus } from '@prisma/client';
import { prisma } from './prisma';

export const paymentRepo = {
  create(data: {
    paypalOrderId: string;
    mode: PaymentMode;
    productId: string;
    amount: string;
    currency: string;
  }) {
    return prisma.payment.create({ data });
  },

  findByOrderId(paypalOrderId: string) {
    return prisma.payment.findUnique({ where: { paypalOrderId } });
  },

  findByAuthorizationId(authorizationId: string) {
    return prisma.payment.findUnique({ where: { authorizationId } });
  },

  findByCaptureId(captureId: string) {
    return prisma.payment.findUnique({ where: { captureId } });
  },

  list() {
    return prisma.payment.findMany({ orderBy: { createdAt: 'desc' }, take: 200 });
  },

  // Move to `to` ONLY if the current status is one of `from`.
  // Returns false if someone else (e.g. the webhook) already moved it.
  async transition(
    paypalOrderId: string,
    from: PaymentStatus[],
    to: PaymentStatus,
    extra: Prisma.PaymentUpdateManyMutationInput = {}
  ): Promise<boolean> {
    const result = await prisma.payment.updateMany({
      where: { paypalOrderId, status: { in: from } },
      data: { status: to, ...extra },
    });
    return result.count === 1;
  },

  update(paypalOrderId: string, data: Prisma.PaymentUpdateInput) {
    return prisma.payment.update({ where: { paypalOrderId }, data });
  },
};