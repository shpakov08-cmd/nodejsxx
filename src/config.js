require('dotenv').config();

module.exports = {
  port: process.env.PORT || 3000,
  accessSecret: process.env.JWT_ACCESS_SECRET || 'dev_access_secret_change_me',
  refreshSecret: process.env.JWT_REFRESH_SECRET || 'dev_refresh_secret_change_me',
  accessTtl: process.env.ACCESS_TOKEN_TTL || '15m',
  refreshTtl: process.env.REFRESH_TOKEN_TTL || '7d',
  refreshTtlMs: 7 * 24 * 60 * 60 * 1000,
  adminEmail: process.env.ADMIN_EMAIL,
  adminPassword: process.env.ADMIN_PASSWORD,
};
