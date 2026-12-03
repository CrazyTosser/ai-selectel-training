# Monorepo Scaffold Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Поднять рабочий каркас npm-workspaces монорепы с пакетами `shared`, `server`, `client` и dev-запуском через PM2 на портах 3000 и 5173.

**Architecture:** Три workspace-пакета: `@game/shared` (константы и имена событий), `@game/server` (Express + socket.io на 3000), `@game/client` (Vite + canvas на 5173). Корневой PM2-конфиг держит оба процесса, корневые скрипты и ESLint/Prettier обслуживают весь репозиторий.

**Tech Stack:** Node v26.14.0, npm workspaces, plain JS (ESM), Express 5, socket.io 4, Vite 7, PM2 6, ESLint 9 (flat config), Prettier 3.

**Spec:** `docs/superpowers/specs/2026-12-03-monorepo-scaffold-design.md`

## Global Constraints

- Node `v26.14.0` из `.nvmrc`; plain JS, ES modules, без TypeScript.
- Стиль: single quotes, без точек с запятой, 2 пробела (Prettier).
- Интерфейс и сообщения — на русском.
- Порты: сервер `3000`, клиент `5173` (`strictPort: true`).
- Карта: `MAP_WIDTH = 4000`, `MAP_HEIGHT = 4000`.
- Имена пакетов: `@game/shared`, `@game/server`, `@game/client`.
- Без git-коммитов, пока пользователь отдельно не попросит.
- Без git worktrees и visual companions (требование `AGENTS.md`).

## Review Focus

- Порт 3000 или 5173 занят чужим процессом: запуск должен падать с внятной ошибкой (strictPort / EADDRINUSE), а не молча уезжать на другой порт.
- Корневой `"type": "module"` ломает PM2: конфиг обязан быть `ecosystem.config.cjs`.
- Vite не резолвит `@game/shared` через workspace-ссылку: production-сборка клиента обязана проходить.
- Сервер не стартует из-за неверного имени экспорта `@game/shared`: проверка `/health` ловит это.
- После `npm run stop` порты 3000 и 5173 освобождаются, PM2 не оставляет сирот.

---

### Task 1: Workspace skeleton, tooling и PM2 config

**Files:**
- Create: `package.json`
- Create: `shared/package.json`
- Create: `server/package.json`
- Create: `client/package.json`
- Create: `.gitignore`
- Create: `eslint.config.js`
- Create: `.prettierrc`
- Create: `.prettierignore`
- Create: `ecosystem.config.cjs`

**Interfaces:**
- Consumes: ничего.
- Produces: npm-скрипты `dev`, `stop`, `build`, `lint`, `format`; workspace-ссылки `@game/shared` в `server` и `client`; PM2-приложения `game-server` (PORT=3000) и `game-client` (Vite 5173).

- [ ] **Step 1: Создать корневой `package.json`**

```json
{
  "name": "game",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "workspaces": ["shared", "server", "client"],
  "scripts": {
    "dev": "pm2 start ecosystem.config.cjs",
    "stop": "pm2 delete ecosystem.config.cjs",
    "build": "npm run build -w @game/client",
    "lint": "eslint .",
    "format": "prettier --write ."
  },
  "devDependencies": {
    "@eslint/js": "^9.30.0",
    "eslint": "^9.30.0",
    "eslint-config-prettier": "^10.1.0",
    "globals": "^16.0.0",
    "pm2": "^6.0.8",
    "prettier": "^3.5.0"
  }
}
```

- [ ] **Step 2: Создать манифесты трёх пакетов**

`shared/package.json`:

```json
{
  "name": "@game/shared",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "./src/index.js",
  "exports": {
    ".": "./src/index.js",
    "./constants": "./src/constants.js",
    "./protocol": "./src/protocol.js"
  }
}
```

`server/package.json`:

```json
{
  "name": "@game/server",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "src/index.js",
  "scripts": {
    "dev": "node --watch src/index.js"
  },
  "dependencies": {
    "@game/shared": "*",
    "express": "^5.1.0",
    "socket.io": "^4.8.1"
  }
}
```

`client/package.json`:

```json
{
  "name": "@game/client",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "@game/shared": "*"
  },
  "devDependencies": {
    "vite": "^7.1.0"
  }
}
```

- [ ] **Step 3: Создать `.gitignore`**

```gitignore
node_modules/
dist/
.env
.env.*
*.log
.pm2/
.DS_Store
```

- [ ] **Step 4: Создать ESLint и Prettier конфиги**

`eslint.config.js`:

```js
import js from '@eslint/js'
import globals from 'globals'
import prettier from 'eslint-config-prettier'

export default [
  { ignores: ['**/node_modules/**', '**/dist/**', '.pm2/**'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.node }
    }
  },
  {
    files: ['**/*.cjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'commonjs',
      globals: { ...globals.node }
    }
  },
  {
    files: ['client/**/*.js'],
    languageOptions: {
      globals: { ...globals.browser }
    }
  },
  {
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }]
    }
  },
  prettier
]
```

`.prettierrc`:

```json
{
  "semi": false,
  "singleQuote": true,
  "tabWidth": 2
}
```

`.prettierignore`:

```
node_modules
dist
package-lock.json
.pm2
*.md
```

- [ ] **Step 5: Создать `ecosystem.config.cjs`**

```js
module.exports = {
  apps: [
    {
      name: 'game-server',
      cwd: './server',
      script: 'src/index.js',
      node_args: '--watch',
      env: { PORT: 3000, NODE_ENV: 'development' }
    },
    {
      name: 'game-client',
      cwd: './client',
      script: 'npm',
      args: 'run dev'
    }
  ]
}
```

- [ ] **Step 6: Выполнить `npm install`**

Run: `npm install`

Expected: установка без ошибок; в конце нет `ERR!`; создан `node_modules/@game/shared` как symlink на `shared/`.

- [ ] **Step 7: Проверить workspace-ссылки и бинарники**

Run: `npm ls --workspaces --depth=0`
Expected: в выводе `@game/shared@0.0.0`, `@game/server@0.0.0`, `@game/client@0.0.0`.

Run: `npx eslint --version && npx pm2 --version`
Expected: обе команды печатают версии и завершаются с кодом 0.

- [ ] **Step 8: Проверить, что PM2-конфиг грузится как CJS**

Run: `node -e "const c = require('./ecosystem.config.cjs'); console.log(c.apps.map((a) => a.name).join(','))"`
Expected: `game-server,game-client`

Коммит не делаем (см. Global Constraints).

---

### Task 2: Исходники `@game/shared`

**Files:**
- Create: `shared/src/constants.js`
- Create: `shared/src/protocol.js`
- Create: `shared/src/index.js`

**Interfaces:**
- Consumes: `shared/package.json` из Task 1.
- Produces: именованные экспорты `MAP_WIDTH`, `MAP_HEIGHT` (числа 4000) и `JOIN`, `LEAVE` (строки `'join'`, `'leave'`) из `@game/shared` и подпутей `@game/shared/constants`, `@game/shared/protocol`.

- [ ] **Step 1: Создать `shared/src/constants.js`**

```js
export const MAP_WIDTH = 4000
export const MAP_HEIGHT = 4000
```

- [ ] **Step 2: Создать `shared/src/protocol.js`**

```js
export const JOIN = 'join'
export const LEAVE = 'leave'
```

- [ ] **Step 3: Создать `shared/src/index.js`**

```js
export * from './constants.js'
export * from './protocol.js'

console.log('[shared] loaded')
```

- [ ] **Step 4: Проверить импорт через workspace-имя**

Run:

```bash
node --input-type=module -e "const m = await import('@game/shared'); console.log(m.MAP_WIDTH, m.MAP_HEIGHT, m.JOIN, m.LEAVE)"
```

Expected: строка `[shared] loaded`, затем `4000 4000 join leave`.

Коммит не делаем.

---

### Task 3: Сервер `@game/server` (можно выполнять параллельно с Task 4 после Task 2)

**Files:**
- Create: `server/src/index.js`

**Interfaces:**
- Consumes: `MAP_WIDTH`, `MAP_HEIGHT` из `@game/shared`; PM2-приложение `game-server` из Task 1.
- Produces: HTTP-сервер на `PORT` (по умолчанию 3000), `GET /health` → `{"status":"ok"}`, socket.io на том же порту с логом подключений.

- [ ] **Step 1: Создать `server/src/index.js`**

```js
import { createServer } from 'node:http'
import express from 'express'
import { Server } from 'socket.io'
import { MAP_HEIGHT, MAP_WIDTH } from '@game/shared'

const PORT = Number(process.env.PORT) || 3000

const app = express()
const httpServer = createServer(app)
const io = new Server(httpServer, {
  cors: { origin: 'http://localhost:5173' }
})

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' })
})

io.on('connection', (socket) => {
  console.log(`[server] socket connected: ${socket.id}`)
  socket.on('disconnect', () => {
    console.log(`[server] socket disconnected: ${socket.id}`)
  })
})

httpServer.listen(PORT, () => {
  console.log(
    `[server] listening on http://localhost:${PORT} (map ${MAP_WIDTH}x${MAP_HEIGHT})`
  )
})
```

- [ ] **Step 2: Проверить синтаксис**

Run: `node --check server/src/index.js`
Expected: код 0, без вывода.

- [ ] **Step 3: Запустить только сервер через PM2 и проверить `/health`**

Run: `npx pm2 start ecosystem.config.cjs --only game-server`
Run: `curl --retry 20 --retry-delay 1 --retry-connrefused -fsS http://localhost:3000/health`
Expected: `{"status":"ok"}`

- [ ] **Step 4: Проверить лог старта и убрать процесс**

Run: `npx pm2 logs game-server --nostream --lines 20`
Expected: среди строк есть `[server] listening on http://localhost:3000 (map 4000x4000)`.

Run: `npx pm2 delete game-server`
Expected: процесс `game-server` удалён.

Коммит не делаем.

---

### Task 4: Клиент `@game/client` (можно выполнять параллельно с Task 3 после Task 2)

**Files:**
- Create: `client/index.html`
- Create: `client/vite.config.js`
- Create: `client/src/main.js`

**Interfaces:**
- Consumes: `MAP_WIDTH`, `MAP_HEIGHT` из `@game/shared`; PM2-приложение `game-client` из Task 1.
- Produces: Vite dev-сервер на `5173` (`strictPort`), страница с `<canvas id="game">`, production-сборка в `client/dist`.

- [ ] **Step 1: Создать `client/index.html`**

```html
<!doctype html>
<html lang="ru">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Game</title>
    <style>
      html,
      body {
        margin: 0;
        height: 100%;
        overflow: hidden;
        background: #11111b;
      }
      canvas {
        display: block;
        width: 100%;
        height: 100%;
      }
    </style>
  </head>
  <body>
    <canvas id="game"></canvas>
    <script type="module" src="/src/main.js"></script>
  </body>
</html>
```

- [ ] **Step 2: Создать `client/vite.config.js`**

```js
import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    port: 5173,
    strictPort: true
  }
})
```

- [ ] **Step 3: Создать `client/src/main.js`**

```js
import { MAP_HEIGHT, MAP_WIDTH } from '@game/shared'

console.log(`[client] started (map ${MAP_WIDTH}x${MAP_HEIGHT})`)

const canvas = document.querySelector('#game')
const ctx = canvas.getContext('2d')

function draw() {
  canvas.width = window.innerWidth
  canvas.height = window.innerHeight
  ctx.fillStyle = '#1e1e2e'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#89b4fa'
  ctx.font = '20px sans-serif'
  ctx.fillText('Game scaffold', 24, 40)
}

window.addEventListener('resize', draw)
draw()
```

- [ ] **Step 4: Проверить production-сборку (в т.ч. резолв `@game/shared`)**

Run: `npm run build -w @game/client`
Expected: Vite завершает `built in ...`, создан `client/dist/index.html`.

- [ ] **Step 5: Запустить только клиент через PM2 и проверить HTML**

Run: `npx pm2 start ecosystem.config.cjs --only game-client`
Run: `curl --retry 20 --retry-delay 1 --retry-connrefused -fsS http://localhost:5173 | grep -c '<canvas id="game">'`
Expected: `1`

- [ ] **Step 6: Убрать процесс**

Run: `npx pm2 delete game-client`
Expected: процесс `game-client` удалён.

Коммит не делаем.

---

### Task 5: Интеграция, lint и документация

**Files:**
- Modify: `AGENTS.md` (раздел `## Dev Workflow`)

**Interfaces:**
- Consumes: все предыдущие задачи; скрипты `dev`, `stop`, `build`, `lint`.
- Produces: проверенный совместный запуск, чистый lint, актуальный `AGENTS.md`.

- [ ] **Step 1: Проверить lint и форматирование**

Run: `npm run lint`
Expected: код 0, без ошибок.

Run: `npx prettier --check .`
Expected: `All matched files use Prettier code style!`

- [ ] **Step 2: Запустить оба процесса через корневой скрипт**

Run: `npm run dev`
Run: `curl --retry 20 --retry-delay 1 --retry-connrefused -fsS http://localhost:3000/health`
Expected: `{"status":"ok"}`

Run: `curl --retry 20 --retry-delay 1 --retry-connrefused -fsS http://localhost:5173 | grep -c '<canvas id="game">'`
Expected: `1`

- [ ] **Step 3: Проверить, что оба процесса online**

Run: `npx pm2 status`
Expected: `game-server` и `game-client` в статусе `online`.

- [ ] **Step 4: Проверить освобождение портов после остановки**

Run: `npm run stop`
Run: `ss -ltn | grep -E ':(3000|5173)\b' || echo "ports free"`
Expected: `ports free`.

- [ ] **Step 5: Заполнить `AGENTS.md` реальными dev-командами**

Заменить содержимое раздела:

```markdown
## Dev Workflow
(будет добавлено после настройки PM2)
```

на:

```markdown
## Dev Workflow
- `npm run dev` — запустить сервер (3000) и клиент (5173) через PM2
- `npm run stop` — остановить и удалить оба PM2-процесса
- `npx pm2 status` / `npx pm2 logs` — статус и логи dev-процессов
- `npm run build` — production-сборка клиента в `client/dist`
- `npm run lint` / `npm run format` — проверка и автоформат
```

- [ ] **Step 6: Финальная проверка**

Run: `npm run lint && npm run build`
Expected: обе команды завершаются с кодом 0.

Коммит не делаем.
