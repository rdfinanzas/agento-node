import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function checkUsers() {
  await prisma.$connect();
  const users = await prisma.user.findMany({ select: { email: true, name: true } });
  console.log('Users:', JSON.stringify(users, null, 2));
  await prisma.$disconnect();
}

checkUsers();
