# La Moto

Мотобарахолка для байкеров Украины и Европы. Frontend на React + Tailwind с mock-данными.

## Структура репозитория

- `frontend/` — веб-приложение, мини-игра, ассеты и тесты.
- `backend/` — каталог для будущего серверного приложения.
- `docs/` — общая документация проекта.

## Стек

- Vite + React 18 + TypeScript
- Tailwind CSS v4
- React Router v7
- Leaflet (карта)
- CSS-анимации

## Команды

Запускайте команды из корня репозитория. npm workspaces использует общий `package-lock.json`. Готовый фронтенд собирается в `frontend/dist/`.

```bash
npm ci
npm run dev          # http://localhost:5173
npm run build
npm run test:game    # тесты мини-игры
npm run preview
npm run lint         # ESLint
npm run lint:fix     # ESLint с автофиксом
npm run format       # Prettier — форматировать
npm run format:check # Prettier — проверить
npm run check        # lint + format:check
```

При коммите автоматически запускается **lint-staged** (ESLint + Prettier для изменённых файлов).

Рекомендуемые расширения VS Code: ESLint, Prettier (см. `.vscode/extensions.json`).

## Разделы

- **Главная** — hero, категории, premium-объявления
- **Объявления** — мотоциклы, запчасти, экипировка
- **Форум** — категории, темы, ответы
- **Карта** — байкеры онлайн/офлайн
- **События** — предстоящие и прошедшие
- **Энциклопедия** — каталог моделей
- **Профиль** — mock-авторизация

## Документация

- [ТЗ](AGENTS.md)
- [План разработки](docs/DEVELOPMENT_PLAN.md)
