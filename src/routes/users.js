const express = require('express');
const Joi = require('joi');
const prisma = require('../db');
const { ApiError, asyncHandler } = require('../errors');
const { validate, parseId, pagination, paginate, meta } = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();
// Весь раздел — только для ADMIN
router.use(authenticate, requireRole('ADMIN'));

const select = { id: true, email: true, name: true, role: true, createdAt: true };

const listSchema = Joi.object({
  ...pagination,
  role: Joi.string().valid('USER', 'ADMIN'),
  search: Joi.string().trim().max(100),
});
const roleSchema = Joi.object({ role: Joi.string().valid('USER', 'ADMIN').required() });

router.get('/', validate(listSchema, 'query'), asyncHandler(async (req, res) => {
  const q = req.query;
  const where = {};
  if (q.role) where.role = q.role;
  if (q.search) where.OR = [{ email: { contains: q.search } }, { name: { contains: q.search } }];
  const [data, total] = await Promise.all([
    prisma.user.findMany({ where, select, ...paginate(q), orderBy: { id: 'asc' } }),
    prisma.user.count({ where }),
  ]);
  res.json({ data, meta: meta(q, total) });
}));

router.patch('/:id/role', parseId, validate(roleSchema), asyncHandler(async (req, res) => {
  const exists = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!exists) throw new ApiError(404, 'Пользователь не найден');
  const user = await prisma.user.update({
    where: { id: req.params.id },
    data: { role: req.body.role },
    select,
  });
  res.json(user);
}));

router.delete('/:id', parseId, asyncHandler(async (req, res) => {
  if (req.params.id === req.user.id) throw new ApiError(400, 'Нельзя удалить самого себя');
  const exists = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!exists) throw new ApiError(404, 'Пользователь не найден');
  await prisma.user.delete({ where: { id: req.params.id } });
  res.status(204).end();
}));

module.exports = router;
