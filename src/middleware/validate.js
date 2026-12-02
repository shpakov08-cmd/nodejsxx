const Joi = require('joi');
const { ApiError } = require('../errors');

const validate = (schema, source = 'body') => (req, res, next) => {
  const { error, value } = schema.validate(req[source], { abortEarly: false, stripUnknown: true });
  if (error) {
    return next(new ApiError(400, 'Ошибка валидации', error.details.map((d) => d.message)));
  }
  req[source] = value;
  next();
};

const parseId = (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return next(new ApiError(400, 'Некорректный id'));
  req.params.id = id;
  next();
};

const pagination = {
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
};

const paginate = (query) => ({ skip: (query.page - 1) * query.limit, take: query.limit });

const meta = (query, total) => ({
  page: query.page,
  limit: query.limit,
  total,
  totalPages: Math.ceil(total / query.limit),
});

module.exports = { validate, parseId, pagination, paginate, meta };
