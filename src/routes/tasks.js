const express = require('express');
const Joi = require('joi');
const prisma = require('../db');
const { ApiError, asyncHandler } = require('../errors');
const { validate, parseId, pagination, paginate, meta } = require('../middleware/validate');
const { authenticate, isAdmin } = require('../middleware/auth');
const { getAccessibleProject } = require('./projects');

const router = express.Router();
router.use(authenticate);

const STATUSES = ['TODO', 'IN_PROGRESS', 'DONE'];
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'];

const createSchema = Joi.object({
  title: Joi.string().trim().min(2).max(150).required(),
  description: Joi.string().allow('', null).max(2000),
  status: Joi.string().valid(...STATUSES),
  priority: Joi.string().valid(...PRIORITIES),
  dueDate: Joi.date().iso().allow(null),
  projectId: Joi.number().integer().min(1).required(),
});
const updateSchema = Joi.object({
  title: Joi.string().trim().min(2).max(150),
  description: Joi.string().allow('', null).max(2000),
  status: Joi.string().valid(...STATUSES),
  priority: Joi.string().valid(...PRIORITIES),
  dueDate: Joi.date().iso().allow(null),
}).min(1);
const listSchema = Joi.object({
  ...pagination,
  projectId: Joi.number().integer().min(1),
  status: Joi.string().valid(...STATUSES),
  priority: Joi.string().valid(...PRIORITIES),
  search: Joi.string().trim().max(100),
  sortBy: Joi.string().valid('createdAt', 'dueDate', 'priority', 'title').default('createdAt'),
  order: Joi.string().valid('asc', 'desc').default('desc'),
});

// Задача доступна, если проект принадлежит пользователю (или он ADMIN)
async function getAccessibleTask(id, user) {
  const task = await prisma.task.findUnique({ where: { id }, include: { project: true } });
  if (!task) throw new ApiError(404, 'Задача не найдена');
  if (task.project.ownerId !== user.id && !isAdmin(user)) {
    throw new ApiError(403, 'Эта задача принадлежит чужому проекту');
  }
  return task;
}

const strip = ({ project, ...task }) => task;

router.get('/', validate(listSchema, 'query'), asyncHandler(async (req, res) => {
  const q = req.query;
  const where = {};
  if (!isAdmin(req.user)) where.project = { ownerId: req.user.id };
  if (q.projectId) where.projectId = q.projectId;
  if (q.status) where.status = q.status;
  if (q.priority) where.priority = q.priority;
  if (q.search) where.title = { contains: q.search };

  const [data, total] = await Promise.all([
    prisma.task.findMany({ where, ...paginate(q), orderBy: { [q.sortBy]: q.order } }),
    prisma.task.count({ where }),
  ]);
  res.json({ data, meta: meta(q, total) });
}));

router.post('/', validate(createSchema), asyncHandler(async (req, res) => {
  await getAccessibleProject(req.body.projectId, req.user);
  const task = await prisma.task.create({ data: req.body });
  res.status(201).json(task);
}));

router.get('/:id', parseId, asyncHandler(async (req, res) => {
  res.json(strip(await getAccessibleTask(req.params.id, req.user)));
}));

router.put('/:id', parseId, validate(updateSchema), asyncHandler(async (req, res) => {
  await getAccessibleTask(req.params.id, req.user);
  const task = await prisma.task.update({ where: { id: req.params.id }, data: req.body });
  res.json(task);
}));

router.delete('/:id', parseId, asyncHandler(async (req, res) => {
  await getAccessibleTask(req.params.id, req.user);
  await prisma.task.delete({ where: { id: req.params.id } });
  res.status(204).end();
}));

module.exports = router;
