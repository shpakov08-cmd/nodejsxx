const express = require('express');
const Joi = require('joi');
const prisma = require('../db');
const { ApiError, asyncHandler } = require('../errors');
const { validate, parseId, pagination, paginate, meta } = require('../middleware/validate');
const { authenticate, isAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

const createSchema = Joi.object({
  title: Joi.string().trim().min(2).max(100).required(),
  description: Joi.string().allow('', null).max(1000),
});
const updateSchema = Joi.object({
  title: Joi.string().trim().min(2).max(100),
  description: Joi.string().allow('', null).max(1000),
}).min(1);
const listSchema = Joi.object({
  ...pagination,
  search: Joi.string().trim().max(100),
  ownerId: Joi.number().integer().min(1), // только для ADMIN
  sortBy: Joi.string().valid('createdAt', 'title').default('createdAt'),
  order: Joi.string().valid('asc', 'desc').default('desc'),
});

// Проверка владельца: владелец проекта или ADMIN
async function getAccessibleProject(id, user) {
  const project = await prisma.project.findUnique({ where: { id } });
  if (!project) throw new ApiError(404, 'Проект не найден');
  if (project.ownerId !== user.id && !isAdmin(user)) {
    throw new ApiError(403, 'Вы не владелец этого проекта');
  }
  return project;
}

router.get('/', validate(listSchema, 'query'), asyncHandler(async (req, res) => {
  const q = req.query;
  const where = {};
  if (isAdmin(req.user)) {
    if (q.ownerId) where.ownerId = q.ownerId;
  } else {
    where.ownerId = req.user.id;
  }
  if (q.search) where.title = { contains: q.search };

  const [data, total] = await Promise.all([
    prisma.project.findMany({
      where,
      ...paginate(q),
      orderBy: { [q.sortBy]: q.order },
      include: { _count: { select: { tasks: true } } },
    }),
    prisma.project.count({ where }),
  ]);
  res.json({ data, meta: meta(q, total) });
}));

router.post('/', validate(createSchema), asyncHandler(async (req, res) => {
  const project = await prisma.project.create({
    data: { ...req.body, ownerId: req.user.id },
  });
  res.status(201).json(project);
}));

router.get('/:id', parseId, asyncHandler(async (req, res) => {
  await getAccessibleProject(req.params.id, req.user);
  const project = await prisma.project.findUnique({
    where: { id: req.params.id },
    include: { _count: { select: { tasks: true } } },
  });
  res.json(project);
}));

router.put('/:id', parseId, validate(updateSchema), asyncHandler(async (req, res) => {
  await getAccessibleProject(req.params.id, req.user);
  const project = await prisma.project.update({ where: { id: req.params.id }, data: req.body });
  res.json(project);
}));

router.delete('/:id', parseId, asyncHandler(async (req, res) => {
  await getAccessibleProject(req.params.id, req.user);
  await prisma.project.delete({ where: { id: req.params.id } });
  res.status(204).end();
}));

module.exports = router;
module.exports.getAccessibleProject = getAccessibleProject;
