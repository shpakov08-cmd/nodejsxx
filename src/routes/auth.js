const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Joi = require('joi');
const config = require('../config');
const prisma = require('../db');
const { ApiError, asyncHandler } = require('../errors');
const { validate } = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

const registerSchema = Joi.object({
  email: Joi.string().email().required(),
  name: Joi.string().trim().min(2).max(50).required(),
  password: Joi.string().min(6).max(100).required(),
});
const loginSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().required(),
});
const tokenSchema = Joi.object({ refreshToken: Joi.string().required() });

const publicUser = ({ password, ...rest }) => rest;

async function issueTokens(user) {
  const accessToken = jwt.sign({ sub: user.id, role: user.role }, config.accessSecret, {
    expiresIn: config.accessTtl,
  });
  const refreshToken = jwt.sign({ sub: user.id, jti: crypto.randomUUID() }, config.refreshSecret, {
    expiresIn: config.refreshTtl,
  });
  await prisma.refreshToken.create({
    data: {
      token: refreshToken,
      userId: user.id,
      expiresAt: new Date(Date.now() + config.refreshTtlMs),
    },
  });
  return { accessToken, refreshToken };
}

router.post('/register', validate(registerSchema), asyncHandler(async (req, res) => {
  const { email, name, password } = req.body;
  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) throw new ApiError(409, 'Пользователь с таким email уже существует');
  const user = await prisma.user.create({
    data: { email, name, password: await bcrypt.hash(password, 10), role: 'USER' },
  });
  res.status(201).json(publicUser(user));
}));

router.post('/login', validate(loginSchema), asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await bcrypt.compare(password, user.password))) {
    throw new ApiError(401, 'Неверный email или пароль');
  }
  const tokens = await issueTokens(user);
  res.json({ ...tokens, user: publicUser(user) });
}));

// Обновление пары токенов (старый refresh-токен одноразовый)
router.post('/refresh', validate(tokenSchema), asyncHandler(async (req, res) => {
  const { refreshToken } = req.body;
  let payload;
  try {
    payload = jwt.verify(refreshToken, config.refreshSecret);
  } catch (e) {
    throw new ApiError(401, 'Недействительный refresh-токен');
  }
  const stored = await prisma.refreshToken.findUnique({ where: { token: refreshToken } });
  if (!stored || stored.expiresAt < new Date()) {
    throw new ApiError(401, 'Refresh-токен отозван или просрочен');
  }
  await prisma.refreshToken.delete({ where: { id: stored.id } });
  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user) throw new ApiError(401, 'Пользователь не найден');
  res.json(await issueTokens(user));
}));

router.post('/logout', validate(tokenSchema), asyncHandler(async (req, res) => {
  await prisma.refreshToken.deleteMany({ where: { token: req.body.refreshToken } });
  res.status(204).end();
}));

router.get('/me', authenticate, (req, res) => {
  res.json(publicUser(req.user));
});

module.exports = router;
