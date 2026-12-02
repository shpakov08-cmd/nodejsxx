const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema) => ({ content: { 'application/json': { schema } } });
const ok = (description, schema) => (schema ? { description, ...json(schema) } : { description });
const error = (description) => ({ description, ...json(ref('Error')) });

const secured = [{ bearerAuth: [] }];
const idParam = { name: 'id', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } };
const pageParams = [
  { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 }, description: 'Номер страницы' },
  { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 10 }, description: 'Размер страницы' },
];
const order = { name: 'order', in: 'query', schema: { type: 'string', enum: ['asc', 'desc'], default: 'desc' } };
const authErrors = { 401: error('Нет или недействителен access-токен') };

const paged = (item) => ({
  type: 'object',
  properties: { data: { type: 'array', items: ref(item) }, meta: ref('PageMeta') },
});

module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'TaskFlow API',
    version: '1.0.0',
    description: 'Backend для управления проектами и задачами. Роли: USER и ADMIN. Авторизация — Bearer access-токен.',
  },
  servers: [{ url: '/' }],
  tags: [
    { name: 'Auth', description: 'Регистрация, логин, токены' },
    { name: 'Projects', description: 'Проекты (CRUD, только владелец или ADMIN)' },
    { name: 'Tasks', description: 'Задачи проектов (CRUD, фильтры, пагинация)' },
    { name: 'Users', description: 'Управление пользователями (только ADMIN)' },
  ],
  paths: {
    '/api/auth/register': {
      post: {
        tags: ['Auth'], summary: 'Регистрация (роль USER)',
        requestBody: { required: true, ...json(ref('RegisterInput')) },
        responses: { 201: ok('Пользователь создан', ref('User')), 400: error('Ошибка валидации'), 409: error('Email уже занят') },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'], summary: 'Логин, выдаёт access и refresh токены',
        requestBody: { required: true, ...json(ref('LoginInput')) },
        responses: { 200: ok('Успешный вход', ref('AuthResponse')), 400: error('Ошибка валидации'), 401: error('Неверный email или пароль') },
      },
    },
    '/api/auth/refresh': {
      post: {
        tags: ['Auth'], summary: 'Обновить пару токенов (refresh-токен одноразовый)',
        requestBody: { required: true, ...json(ref('RefreshInput')) },
        responses: { 200: ok('Новая пара токенов', ref('Tokens')), 400: error('Ошибка валидации'), 401: error('Refresh-токен недействителен') },
      },
    },
    '/api/auth/logout': {
      post: {
        tags: ['Auth'], summary: 'Выход (отзыв refresh-токена)',
        requestBody: { required: true, ...json(ref('RefreshInput')) },
        responses: { 204: ok('Токен отозван'), 400: error('Ошибка валидации') },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Auth'], summary: 'Текущий пользователь', security: secured,
        responses: { 200: ok('Профиль', ref('User')), ...authErrors },
      },
    },

    '/api/projects': {
      get: {
        tags: ['Projects'], summary: 'Список проектов (USER — свои, ADMIN — все)', security: secured,
        parameters: [
          ...pageParams,
          { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Поиск по названию' },
          { name: 'ownerId', in: 'query', schema: { type: 'integer' }, description: 'Фильтр по владельцу (только ADMIN)' },
          { name: 'sortBy', in: 'query', schema: { type: 'string', enum: ['createdAt', 'title'], default: 'createdAt' } },
          order,
        ],
        responses: { 200: ok('Страница проектов', paged('Project')), 400: error('Ошибка валидации'), ...authErrors },
      },
      post: {
        tags: ['Projects'], summary: 'Создать проект (владелец — текущий пользователь)', security: secured,
        requestBody: { required: true, ...json(ref('ProjectInput')) },
        responses: { 201: ok('Проект создан', ref('Project')), 400: error('Ошибка валидации'), ...authErrors },
      },
    },
    '/api/projects/{id}': {
      get: {
        tags: ['Projects'], summary: 'Получить проект', security: secured, parameters: [idParam],
        responses: { 200: ok('Проект', ref('Project')), 400: error('Некорректный id'), ...authErrors, 403: error('Не владелец'), 404: error('Не найден') },
      },
      put: {
        tags: ['Projects'], summary: 'Обновить проект', security: secured, parameters: [idParam],
        requestBody: { required: true, ...json(ref('ProjectUpdate')) },
        responses: { 200: ok('Проект обновлён', ref('Project')), 400: error('Ошибка валидации'), ...authErrors, 403: error('Не владелец'), 404: error('Не найден') },
      },
      delete: {
        tags: ['Projects'], summary: 'Удалить проект вместе с задачами', security: secured, parameters: [idParam],
        responses: { 204: ok('Удалён'), 400: error('Некорректный id'), ...authErrors, 403: error('Не владелец'), 404: error('Не найден') },
      },
    },

    '/api/tasks': {
      get: {
        tags: ['Tasks'], summary: 'Список задач (USER — из своих проектов, ADMIN — все)', security: secured,
        parameters: [
          ...pageParams,
          { name: 'projectId', in: 'query', schema: { type: 'integer' } },
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['TODO', 'IN_PROGRESS', 'DONE'] } },
          { name: 'priority', in: 'query', schema: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] } },
          { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Поиск по названию' },
          { name: 'sortBy', in: 'query', schema: { type: 'string', enum: ['createdAt', 'dueDate', 'priority', 'title'], default: 'createdAt' } },
          order,
        ],
        responses: { 200: ok('Страница задач', paged('Task')), 400: error('Ошибка валидации'), ...authErrors },
      },
      post: {
        tags: ['Tasks'], summary: 'Создать задачу в своём проекте', security: secured,
        requestBody: { required: true, ...json(ref('TaskInput')) },
        responses: { 201: ok('Задача создана', ref('Task')), 400: error('Ошибка валидации'), ...authErrors, 403: error('Чужой проект'), 404: error('Проект не найден') },
      },
    },
    '/api/tasks/{id}': {
      get: {
        tags: ['Tasks'], summary: 'Получить задачу', security: secured, parameters: [idParam],
        responses: { 200: ok('Задача', ref('Task')), 400: error('Некорректный id'), ...authErrors, 403: error('Чужая задача'), 404: error('Не найдена') },
      },
      put: {
        tags: ['Tasks'], summary: 'Обновить задачу', security: secured, parameters: [idParam],
        requestBody: { required: true, ...json(ref('TaskUpdate')) },
        responses: { 200: ok('Задача обновлена', ref('Task')), 400: error('Ошибка валидации'), ...authErrors, 403: error('Чужая задача'), 404: error('Не найдена') },
      },
      delete: {
        tags: ['Tasks'], summary: 'Удалить задачу', security: secured, parameters: [idParam],
        responses: { 204: ok('Удалена'), 400: error('Некорректный id'), ...authErrors, 403: error('Чужая задача'), 404: error('Не найдена') },
      },
    },

    '/api/users': {
      get: {
        tags: ['Users'], summary: 'Список пользователей (ADMIN)', security: secured,
        parameters: [
          ...pageParams,
          { name: 'role', in: 'query', schema: { type: 'string', enum: ['USER', 'ADMIN'] } },
          { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Поиск по email или имени' },
        ],
        responses: { 200: ok('Страница пользователей', paged('User')), 400: error('Ошибка валидации'), ...authErrors, 403: error('Нужна роль ADMIN') },
      },
    },
    '/api/users/{id}/role': {
      patch: {
        tags: ['Users'], summary: 'Сменить роль пользователя (ADMIN)', security: secured, parameters: [idParam],
        requestBody: { required: true, ...json(ref('RoleInput')) },
        responses: { 200: ok('Роль изменена', ref('User')), 400: error('Ошибка валидации'), ...authErrors, 403: error('Нужна роль ADMIN'), 404: error('Не найден') },
      },
    },
    '/api/users/{id}': {
      delete: {
        tags: ['Users'], summary: 'Удалить пользователя (ADMIN)', security: secured, parameters: [idParam],
        responses: { 204: ok('Удалён'), 400: error('Нельзя удалить себя'), ...authErrors, 403: error('Нужна роль ADMIN'), 404: error('Не найден') },
      },
    },
  },
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Error: {
        type: 'object',
        properties: { error: { type: 'string' }, details: { type: 'array', items: { type: 'string' } } },
        example: { error: 'Ошибка валидации', details: ['"title" is required'] },
      },
      PageMeta: {
        type: 'object',
        properties: { page: { type: 'integer' }, limit: { type: 'integer' }, total: { type: 'integer' }, totalPages: { type: 'integer' } },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'integer' }, email: { type: 'string', format: 'email' }, name: { type: 'string' },
          role: { type: 'string', enum: ['USER', 'ADMIN'] }, createdAt: { type: 'string', format: 'date-time' },
        },
      },
      RegisterInput: {
        type: 'object', required: ['email', 'name', 'password'],
        properties: { email: { type: 'string', format: 'email' }, name: { type: 'string', minLength: 2 }, password: { type: 'string', minLength: 6 } },
        example: { email: 'anna@example.com', name: 'Anna', password: 'secret123' },
      },
      LoginInput: {
        type: 'object', required: ['email', 'password'],
        properties: { email: { type: 'string', format: 'email' }, password: { type: 'string' } },
        example: { email: 'anna@example.com', password: 'secret123' },
      },
      RefreshInput: {
        type: 'object', required: ['refreshToken'], properties: { refreshToken: { type: 'string' } },
      },
      Tokens: {
        type: 'object', properties: { accessToken: { type: 'string' }, refreshToken: { type: 'string' } },
      },
      AuthResponse: {
        type: 'object',
        properties: { accessToken: { type: 'string' }, refreshToken: { type: 'string' }, user: ref('User') },
      },
      RoleInput: {
        type: 'object', required: ['role'], properties: { role: { type: 'string', enum: ['USER', 'ADMIN'] } },
      },
      Project: {
        type: 'object',
        properties: {
          id: { type: 'integer' }, title: { type: 'string' }, description: { type: 'string', nullable: true },
          ownerId: { type: 'integer' }, createdAt: { type: 'string', format: 'date-time' }, updatedAt: { type: 'string', format: 'date-time' },
          _count: { type: 'object', properties: { tasks: { type: 'integer' } } },
        },
      },
      ProjectInput: {
        type: 'object', required: ['title'],
        properties: { title: { type: 'string', minLength: 2, maxLength: 100 }, description: { type: 'string', nullable: true } },
        example: { title: 'Сайт компании', description: 'Редизайн' },
      },
      ProjectUpdate: {
        type: 'object', minProperties: 1,
        properties: { title: { type: 'string' }, description: { type: 'string', nullable: true } },
      },
      Task: {
        type: 'object',
        properties: {
          id: { type: 'integer' }, title: { type: 'string' }, description: { type: 'string', nullable: true },
          status: { type: 'string', enum: ['TODO', 'IN_PROGRESS', 'DONE'] },
          priority: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] },
          dueDate: { type: 'string', format: 'date-time', nullable: true },
          projectId: { type: 'integer' }, createdAt: { type: 'string', format: 'date-time' }, updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      TaskInput: {
        type: 'object', required: ['title', 'projectId'],
        properties: {
          title: { type: 'string', minLength: 2 }, description: { type: 'string', nullable: true },
          status: { type: 'string', enum: ['TODO', 'IN_PROGRESS', 'DONE'] },
          priority: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] },
          dueDate: { type: 'string', format: 'date-time', nullable: true }, projectId: { type: 'integer' },
        },
        example: { title: 'Сделать макет', priority: 'HIGH', projectId: 1 },
      },
      TaskUpdate: {
        type: 'object', minProperties: 1,
        properties: {
          title: { type: 'string' }, description: { type: 'string', nullable: true },
          status: { type: 'string', enum: ['TODO', 'IN_PROGRESS', 'DONE'] },
          priority: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] },
          dueDate: { type: 'string', format: 'date-time', nullable: true },
        },
      },
    },
  },
};
