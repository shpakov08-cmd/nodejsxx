const bcrypt = require('bcryptjs');
const prisma = require('./db');
const config = require('./config');

module.exports = async function seedAdmin() {
  if (!config.adminEmail || !config.adminPassword) return;
  const existing = await prisma.user.findUnique({ where: { email: config.adminEmail } });
  if (existing) {
    if (existing.role !== 'ADMIN') {
      await prisma.user.update({ where: { id: existing.id }, data: { role: 'ADMIN' } });
    }
    return;
  }
  await prisma.user.create({
    data: {
      email: config.adminEmail,
      name: 'Admin',
      password: await bcrypt.hash(config.adminPassword, 10),
      role: 'ADMIN',
    },
  });
  console.log(`Admin created: ${config.adminEmail}`);
};
