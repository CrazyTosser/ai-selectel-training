# Project: Multiplayer websocket game
Отвечай и спрашивай на русском
## Architecture
Monorepo with npm workspaces:
- ./shared/ (@game/shared) — constants and protocol used by both client and server
- ./server/ (@game/server) — Express + socket.io backend
- ./client/ (@game/client) — Vite + HTML5 Canvas frontend
 
## Game Rules
See GAME.md
 
## Key Files
- shared/src/constants.js — game constants (MAP_WIDTH, MAP_HEIGHT)
- shared/src/protocol.js — socket.io event names (JOIN, LEAVE)
- server/src/room.js — игроки, движение, снапшот состояния
- server/src/server.js — Express + socket.io + тик 60 Гц
- server/src/index.js — бутстрап сервера (запуск game server)
- client/src/net.js — обёртка socket.io-клиента
- client/src/render.js — отрисовка карты и игроков на canvas
- client/src/input.js — перевод курсора в мировую цель и отправка MOVE
- client/src/main.js — entry point
 
## Conventions
- Plain JS, ES modules, no TypeScript
- ESLint + Prettier configured
- Single quotes, no semicolons, 2-space indent
- Interface RU
 
## Commands
- npm run dev — start dev servers (PM2)
- npm run stop — stop dev servers
- npm run build — build client for production
- npm run lint — check code quality
- npm run format — auto-format code
 
## Dev Workflow
- npm run dev — запустить сервер + клиент
- npm run stop — остановить все
- Логи: pm2 logs — показать логи всех процессов, pm2 logs game-server — только сервер
- При изменении файлов в server/src или shared/src сервер перезапускается автоматически (watch mode)
 
## Superpowers
- Не используй visual companions
- Не используй git worktrees
- Всегда используй subagents режим для параллельных задач
- Workflow по этапам brainstorming → writing-plans → subagents → реализация → debugging → verification

## Superpowers
(будет добавлено после настройки навыков)