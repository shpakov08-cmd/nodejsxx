const jwt = require('jsonwebtoken');
const config = require('../config');
const prisma = require('../db');
const { ApiError, asyncHandler } = require('../errors');

const authenticate = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const [type, token] = header.split(' ');
  if (type !== 'Bearer' || !token) throw new ApiError(401, 'Требуется авторизация');

  let payload;
  try {
    payload = jwt.verify(token, config.accessSecret);
  } catch (e) {
    throw new ApiError(401, 'Недействительный или просроченный токен');
  }
  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user) throw new ApiError(401, 'Пользователь не найден');
  req.user = user;
  next();
});

const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return next(new ApiError(403, 'Недостаточно прав'));
  }
  next();
};

const isAdmin = (user) => user.role === 'ADMIN';

module.exports = { authenticate, requireRole, isAdmin };
