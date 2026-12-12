# SBPersonalAccountClient

Официальный личный кабинет и витрина покупателя для платформы [**SaviorBill**](https://github.com/UNVISLATE/SaviorBill). Позволяет клиентам просматривать каталог цифровых товаров, оформлять и оплачивать заказы, активировать промокоды, пополнять баланс и управлять выданными подписками, ключами и услугами.

---

## Интерфейс

| Каталог товаров | Страница товара и тарифов |
| :---: | :---: |
| ![Каталог товаров в личном кабинете](./docs/assets/client-catalog.png) | ![Карточка услуги с галереей и выбором тарифа](./docs/assets/client-product.png) |

| Профиль и баланс | Выданная услуга и QR-подписка (`sbuiSDK`) |
| :---: | :---: |
| ![Профиль пользователя и сессии](./docs/assets/client-profile.png) | ![Модальное окно Server-Driven UI с QR-кодом](./docs/assets/client-qr-modal.png) |

---

## Стек и ключевые особенности

- **Frontend:** React 19 · TypeScript · Vite · SCSS / Tailwind utilities · TanStack Query · React Router 7 · Motion · Lenis
- **Server-Driven UI (`vendor/sbuiSDK`):** динамический рендеринг карточек, форм, инструкций, бейджей и брендированных QR-кодов (`QRCode`, `SchemaRenderer`) на основе JSON-манифестов, приходящих от бэкенда SaviorBill и Lua-скриптов без пересборки клиента.
- **Гибкое ценообразование на витрине:** поддержка товаров типов `fixed`, `tiered` (тарифы), `custom` (произвольная сумма с детализацией наценки) и `configurable` (интерактивный конструктор ресурсов с моментальным пересчётом цены), а также режима оплаты `full_bonus_only` (100% бонусами).
- **Динамическое брендирование и SEO:** название, мета-теги, favicon, логотип, цветовая схема и ссылки подтягиваются с сервера SaviorBill по API; runtime-эндпоинты передаются при старте контейнера через `env-config.js`.
- **Авторизация, приватность и безопасность:** вход/регистрация, OAuth/OIDC с поддержкой 2FA-челленджа, отключение 2FA по TOTP/резервному коду или опциональный сброс по подтверждённой почте, управление активными сессиями, история платежей, реферальная программа, глобальный `ErrorBoundary` и настраиваемый раздел GDPR (выгрузка JSON и анонимизация аккаунта).

---

## Развёртывание в Docker

Готовые образы публикуются в GitHub Container Registry при выпуске релизов:

```bash
docker pull ghcr.io/unvislate/sbpersonalaccountclient:latest
```

При установке SaviorBill через официальный скрипт `deploy/setup.sh` достаточно выбрать пункт `1 — Личный Кабинет`: скрипт автоматически добавит сервис в compose-стек и настроит проксирование к API биллинга.

### Переменные окружения контейнера (`runtime`)

Контейнер `nginx` при запуске генерирует `/usr/share/nginx/html/env-config.js` скриптом `docker-entrypoint.d/40-env-config.sh`:

| Переменная | Назначение | По умолчанию |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Базовый URL API SaviorBill | `/api/v1` |
| `VITE_MEDIA_BASE_URL` | Базовый URL медиа-сервера | `/api/media` |
| `VITE_AUTH_BASE_URL` | Опциональный URL сервиса авторизации | *(пусто)* |
| `VITE_APP_NAME` | Переопределение названия витрины (поверх брендинга API) | *(из брендинга)* |

---

## Языки интерфейса

Переводы для `react-i18next` хранятся в `locales/<язык>/<раздел>.json`. В компонентах используйте `const { t: tr } = useTranslation()` и вызовы вида `tr("common:copy")`. Для подстановок используется синтаксис `%{name}`. Проверка каталогов запускается командой `npm run i18n:check`.

Параметры сборки Vite и Docker (`--build-arg`) задают список языков `VITE_SUPPORTED_LOCALES=zh-CN,en,ru`, язык по умолчанию `VITE_DEFAULT_LOCALE` (первый в списке), определение языка браузера `VITE_AUTO_DETECT_LOCALE=true` и часовой пояс `VITE_DEFAULT_TIMEZONE=Asia/Shanghai`. Даты показываются в часовом поясе устройства посетителя (как на странице подписки Remnawave и в клиентах); часовой пояс сайта из API, а затем `VITE_DEFAULT_TIMEZONE` используются, только если браузер его не сообщает.

Выбор сохраняется в `sb.locale` и cookie `sb_locale`. После входа используется язык аккаунта, а изменения сохраняются через `PATCH /api/v1/user/me`. Запросы передают язык в `X-SB-Locale`. Для сохранения предпочтений и переводов каталога нужна миграция SaviorBill `0012_localization` и версия SDK из сабмодуля.

## Локальная разработка

Репозиторий использует сабмодуль `vendor/sbuiSDK`. Клонируйте с `--recurse-submodules`:

```bash
git clone --recurse-submodules https://github.com/UNVISLATE/SBPersonalAccountClient.git
cd SBPersonalAccountClient
npm ci
npm run dev
```

По умолчанию Vite-прокси направляет запросы `/api` и `/media` на локальный стек SaviorBill (порт `5174` -> API на `8000` / медиа на `8001` — при необходимости настройте `.env.local` или `vite.config.ts`).

Проверка перед коммитом:

```bash
npm run typecheck
npm run lint
npm run build
```

---

## Лицензия

Проект распространяется под лицензией **Apache License 2.0** — см. [`LICENSE`](./LICENSE).

Copyright © 2026 [UNVISLATE](https://github.com/UNVISLATE)
