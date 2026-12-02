# TaskFlow API

Backend для управления проектами и задачами. Пользователь регистрируется, создаёт проекты и ведёт в них задачи; администратор видит и управляет всем.

**Стек:** Node.js, Express, Prisma 7 (SQLite + better-sqlite3 adapter), JWT (access + refresh), Joi, Swagger UI, Jest + Supertest, Docker Compose.

## Модели и связи

```
User 1──* Project 1──* Task
User 1──* RefreshToken
```

- **User** — email, name, password (bcrypt), role (`USER` | `ADMIN`)
- **Project** — title, description, ownerId → User
- **Task** — title, description, status (`TODO|IN_PROGRESS|DONE`), priority (`LOW|MEDIUM|HIGH`), dueDate, projectId → Project
- **RefreshToken** — хранение выданных refresh-токенов (ротация и logout)

## Права доступа

| Роль | Возможности |
|------|-------------|
| USER | CRUD только своих проектов и задач (проверка владельца, иначе 403) |
| ADMIN | видит и меняет все проекты и задачи; управляет пользователями (`/api/users`) |

Администратор создаётся при старте сервера из `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

## Запуск локально

```bash
npm install  
cp .env.example .env
npx prisma db push
npm start
```

Сервер: http://localhost:3000, Swagger: http://localhost:3000/api/docs

## Запуск через Docker Compose

```bash
docker compose up --build
```

API на http://localhost:3000, документация `/api/docs`. БД хранится в volume `db_data`.
Администратор по умолчанию: `admin@example.com` / `admin12345` (меняется через переменные окружения).

## Тесты

```bash
npm test
```

`pretest` создаёт отдельную БД `test.db` в корне проекта, затем Jest + Supertest прогоняют сценарии: регистрация, логин, refresh, CRUD с авторизацией, фильтры, пагинация, роли и проверка владельца.

## Деплой (Render / Railway)

- Build: `npm install` (Node 20.19+)
- Start: `npx prisma db push && node src/server.js`
- Переменные: `DATABASE_URL=file:./prod.db`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`
- Либо деплой по Dockerfile (на Railway подключите Volume в `/data` и `DATABASE_URL=file:/data/app.db`)

## Эндпоинты

Пагинация везде: `?page=1&limit=10` → `{ data: [...], meta: { page, limit, total, totalPages } }`.

### Auth
| Метод | Путь | Описание |
|-------|------|----------|
| POST | /api/auth/register | регистрация |
| POST | /api/auth/login | логин, access + refresh токены |
| POST | /api/auth/refresh | новая пара токенов |
| POST | /api/auth/logout | отзыв refresh-токена |
| GET | /api/auth/me | текущий пользователь |

### Projects (Bearer)
| Метод | Путь | Описание |
|-------|------|----------|
| GET | /api/projects | список; фильтры `search`, `ownerId` (ADMIN), `sortBy`, `order`, `page`, `limit` |
| POST | /api/projects | создать |
| GET | /api/projects/:id | получить |
| PUT | /api/projects/:id | обновить |
| DELETE | /api/projects/:id | удалить (вместе с задачами) |

### Tasks (Bearer)
| Метод | Путь | Описание |
|-------|------|----------|
| GET | /api/tasks | список; фильтры `projectId`, `status`, `priority`, `search`, `sortBy`, `order`, `page`, `limit` |
| POST | /api/tasks | создать |
| GET | /api/tasks/:id | получить |
| PUT | /api/tasks/:id | обновить |
| DELETE | /api/tasks/:id | удалить |

### Users (только ADMIN)
| Метод | Путь | Описание |
|-------|------|----------|
| GET | /api/users | список; фильтры `role`, `search`, `page`, `limit` |
| PATCH | /api/users/:id/role | сменить роль |
| DELETE | /api/users/:id | удалить пользователя |

Служебное: `GET /health`, `GET /api/docs` (Swagger UI).
