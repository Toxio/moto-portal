import type { Prisma } from '@prisma/client';

export function recordStaffAction(
  db: Pick<Prisma.TransactionClient, 'staffAuditLog'>,
  action: {
    actorId: string;
    action: 'list' | 'show' | 'search' | 'edit' | 'new' | 'delete';
    resource: import('./edit.js').ResourceId;
    recordId?: string;
  },
) {
  return db.staffAuditLog.create({ data: action, select: { id: true } });
}
