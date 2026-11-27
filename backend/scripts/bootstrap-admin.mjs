import { PrismaClient } from '@prisma/client';

// Run with the target database's credentials after the owner has signed in once.
const [userId, ...extra] = process.argv.slice(2);
if (!userId?.trim() || extra.length) {
  console.error('Укажите ID владельца из его профиля: npm run admin:bootstrap -w backend -- <ID>');
  process.exit(1);
}

const db = new PrismaClient();
try {
  const result = await db.$transaction(async (tx) => {
    // Serialize the first grant with all concurrent user creation and role changes.
    await tx.$executeRaw`LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE`;
    const canSignIn = {
      OR: [{ identities: { some: {} } }, { passwordCredential: { isNot: null } }],
    };
    const user = await tx.user.findFirst({
      where: { id: userId, ...canSignIn },
      select: { role: true },
    });
    if (!user) throw new Error('Профиль с этим ID и способом входа не найден.');
    if (user.role === 'admin') return 'Этот профиль уже имеет роль admin.';
    if (await tx.user.count({ where: { role: 'admin', ...canSignIn } })) {
      throw new Error(
        'Первый администратор уже назначен. Используйте раздел «Пользователи» панели.',
      );
    }
    await tx.user.update({ where: { id: userId }, data: { role: 'admin' } });
    await tx.staffAuditLog.create({
      data: { actorId: 'bootstrap-cli', action: 'bootstrap', resource: 'User', recordId: userId },
    });
    return 'Роль admin назначена. Обновите профиль и откройте /admin.';
  });
  console.log(result);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Не удалось назначить администратора.');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
