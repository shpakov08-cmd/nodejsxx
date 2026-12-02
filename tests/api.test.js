const request = require('supertest');
const bcrypt = require('bcryptjs');
const app = require('../src/app');
const prisma = require('../src/db');

const password = 'secret123';
const userA = { email: 'a@test.com', name: 'Alice', password };
const userB = { email: 'b@test.com', name: 'Bob', password };
const admin = { email: 'admin@test.com', name: 'Admin', password };

let tokenA;
let tokenB;
let tokenAdmin;
let refreshA;
let projectId;
let taskId;

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const login = async (u) => {
  const res = await request(app).post('/api/auth/login').send({ email: u.email, password: u.password });
  return res.body;
};

beforeAll(async () => {
  await prisma.task.deleteMany();
  await prisma.project.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.user.deleteMany();
  await prisma.user.create({
    data: { ...admin, password: await bcrypt.hash(password, 10), role: 'ADMIN' },
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Auth', () => {
  test('регистрация создаёт пользователя с ролью USER без пароля в ответе', async () => {
    const res = await request(app).post('/api/auth/register').send(userA);
    expect(res.status).toBe(201);
    expect(res.body.email).toBe(userA.email);
    expect(res.body.role).toBe('USER');
    expect(res.body.password).toBeUndefined();
    await request(app).post('/api/auth/register').send(userB);
  });

  test('повторная регистрация с тем же email → 409', async () => {
    const res = await request(app).post('/api/auth/register').send(userA);
    expect(res.status).toBe(409);
  });

  test('регистрация с невалидными данными → 400', async () => {
    const res = await request(app).post('/api/auth/register').send({ email: 'bad', name: 'x', password: '1' });
    expect(res.status).toBe(400);
    expect(res.body.details.length).toBeGreaterThan(0);
  });

  test('логин возвращает access и refresh токены', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: userA.email, password });
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeDefined();
    expect(res.body.refreshToken).toBeDefined();
    tokenA = res.body.accessToken;
    refreshA = res.body.refreshToken;
    tokenB = (await login(userB)).accessToken;
    tokenAdmin = (await login(admin)).accessToken;
  });

  test('логин с неверным паролем → 401', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: userA.email, password: 'wrong' });
    expect(res.status).toBe(401);
  });

  test('refresh выдаёт новую пару, старый refresh-токен больше не работает', async () => {
    const res = await request(app).post('/api/auth/refresh').send({ refreshToken: refreshA });
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeDefined();
    expect(res.body.refreshToken).not.toBe(refreshA);
    const again = await request(app).post('/api/auth/refresh').send({ refreshToken: refreshA });
    expect(again.status).toBe(401);
  });

  test('GET /api/auth/me без токена → 401, с токеном → профиль', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    const res = await request(app).get('/api/auth/me').set(auth(tokenA));
    expect(res.status).toBe(200);
    expect(res.body.email).toBe(userA.email);
  });
});

describe('Projects CRUD и владелец', () => {
  test('создание проекта требует авторизации', async () => {
    const res = await request(app).post('/api/projects').send({ title: 'Test' });
    expect(res.status).toBe(401);
  });

  test('создание проекта (201), владелец — автор', async () => {
    const res = await request(app).post('/api/projects').set(auth(tokenA)).send({ title: 'Project Alpha', description: 'first' });
    expect(res.status).toBe(201);
    expect(res.body.title).toBe('Project Alpha');
    projectId = res.body.id;
    await request(app).post('/api/projects').set(auth(tokenA)).send({ title: 'Project Beta' });
    await request(app).post('/api/projects').set(auth(tokenB)).send({ title: 'Bob Project' });
  });

  test('невалидное тело при создании → 400', async () => {
    const res = await request(app).post('/api/projects').set(auth(tokenA)).send({ title: 'x' });
    expect(res.status).toBe(400);
  });

  test('список: пользователь видит только свои проекты, работает пагинация', async () => {
    const res = await request(app).get('/api/projects?page=1&limit=1').set(auth(tokenA));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.meta).toMatchObject({ page: 1, limit: 1, total: 2, totalPages: 2 });
  });

  test('список: фильтр search', async () => {
    const res = await request(app).get('/api/projects?search=Beta').set(auth(tokenA));
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].title).toBe('Project Beta');
  });

  test('владелец обновляет проект (200)', async () => {
    const res = await request(app).put(`/api/projects/${projectId}`).set(auth(tokenA)).send({ title: 'Alpha Renamed' });
    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Alpha Renamed');
  });

  test('чужой пользователь не может читать, менять и удалять проект → 403', async () => {
    const get = await request(app).get(`/api/projects/${projectId}`).set(auth(tokenB));
    const put = await request(app).put(`/api/projects/${projectId}`).set(auth(tokenB)).send({ title: 'Hacked' });
    const del = await request(app).delete(`/api/projects/${projectId}`).set(auth(tokenB));
    expect([get.status, put.status, del.status]).toEqual([403, 403, 403]);
  });

  test('несуществующий проект → 404, некорректный id → 400', async () => {
    expect((await request(app).get('/api/projects/99999').set(auth(tokenA))).status).toBe(404);
    expect((await request(app).get('/api/projects/abc').set(auth(tokenA))).status).toBe(400);
  });
});

describe('Tasks CRUD, фильтрация, права', () => {
  test('создание задач в своём проекте', async () => {
    const res = await request(app).post('/api/tasks').set(auth(tokenA))
      .send({ title: 'Task one', priority: 'HIGH', projectId });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('TODO');
    taskId = res.body.id;
    await request(app).post('/api/tasks').set(auth(tokenA)).send({ title: 'Task two', status: 'DONE', projectId });
    await request(app).post('/api/tasks').set(auth(tokenA)).send({ title: 'Task three', status: 'DONE', projectId });
  });

  test('нельзя создать задачу в чужом проекте → 403', async () => {
    const res = await request(app).post('/api/tasks').set(auth(tokenB)).send({ title: 'Intruder', projectId });
    expect(res.status).toBe(403);
  });

  test('фильтрация по status и пагинация', async () => {
    const res = await request(app).get(`/api/tasks?projectId=${projectId}&status=DONE&limit=1`).set(auth(tokenA));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].status).toBe('DONE');
    expect(res.body.meta.total).toBe(2);
    expect(res.body.meta.totalPages).toBe(2);
  });

  test('фильтрация по priority', async () => {
    const res = await request(app).get('/api/tasks?priority=HIGH').set(auth(tokenA));
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].id).toBe(taskId);
  });

  test('другой пользователь не видит чужие задачи в списке и не может их менять', async () => {
    const list = await request(app).get('/api/tasks').set(auth(tokenB));
    expect(list.body.data).toHaveLength(0);
    const put = await request(app).put(`/api/tasks/${taskId}`).set(auth(tokenB)).send({ status: 'DONE' });
    expect(put.status).toBe(403);
  });

  test('владелец обновляет задачу', async () => {
    const res = await request(app).put(`/api/tasks/${taskId}`).set(auth(tokenA)).send({ status: 'IN_PROGRESS' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('IN_PROGRESS');
  });

  test('невалидный status → 400', async () => {
    const res = await request(app).put(`/api/tasks/${taskId}`).set(auth(tokenA)).send({ status: 'WRONG' });
    expect(res.status).toBe(400);
  });

  test('владелец удаляет задачу (204), затем 404', async () => {
    expect((await request(app).delete(`/api/tasks/${taskId}`).set(auth(tokenA))).status).toBe(204);
    expect((await request(app).get(`/api/tasks/${taskId}`).set(auth(tokenA))).status).toBe(404);
  });
});

describe('Роли', () => {
  test('USER не имеет доступа к /api/users → 403', async () => {
    const res = await request(app).get('/api/users').set(auth(tokenA));
    expect(res.status).toBe(403);
  });

  test('ADMIN получает список пользователей с пагинацией и фильтром по роли', async () => {
    const res = await request(app).get('/api/users?role=USER&limit=1').set(auth(tokenAdmin));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.meta.total).toBe(2);
    expect(res.body.data[0].password).toBeUndefined();
  });

  test('ADMIN видит все проекты и может менять чужой проект', async () => {
    const list = await request(app).get('/api/projects').set(auth(tokenAdmin));
    expect(list.body.meta.total).toBe(3);
    const put = await request(app).put(`/api/projects/${projectId}`).set(auth(tokenAdmin)).send({ description: 'by admin' });
    expect(put.status).toBe(200);
  });

  test('ADMIN меняет роль пользователя', async () => {
    const users = await request(app).get('/api/users?search=b@test.com').set(auth(tokenAdmin));
    const id = users.body.data[0].id;
    const res = await request(app).patch(`/api/users/${id}/role`).set(auth(tokenAdmin)).send({ role: 'ADMIN' });
    expect(res.status).toBe(200);
    expect(res.body.role).toBe('ADMIN');
  });

  test('владелец удаляет проект (204)', async () => {
    const res = await request(app).delete(`/api/projects/${projectId}`).set(auth(tokenA));
    expect(res.status).toBe(204);
  });
});
