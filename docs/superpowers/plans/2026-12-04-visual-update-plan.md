# Visual Update Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Обновить визуал игры до соответствия `ui-design` (палитра Catppuccin Mocha) и добавить HUD-оболочки: лидерборд, чат, окно level-up.

**Architecture:** Чистый клиентский рефакторинг: `render.js` отвечает только за canvas (мир) и использует палитру из ui-design; DOM-HUD вынесен в `client/src/ui.js` и управляется из `main.js`. Сервер/протокол/shared не меняются; отсутствующие игровые поля обрабатываются дефолтами.

**Tech Stack:** Plain JS (ES modules), HTML/CSS, HTML5 Canvas, Vite, node --test.

**Spec:** `docs/superpowers/specs/2026-12-04-visual-update-design.md`

## Global Constraints

- Цвета/раскладка только из `.opencode/skills/ui-design/SKILL.md` (Catppuccin Mocha).
- Свой игрок `#a6e3a1`, чужие `#f38ba8`; синий `#89b4fa` только UI-акцент (кнопки/XP), не для врагов/пуль.
- Пули наследуют цвет владельца (свои `#a6e3a1`, чужие `#f38ba8`); ресурсы `#f9e2af`.
- HP-бар под своим шариком: ширина `2 * PLAYER_RADIUS`, высота `4px`, фон `#1e1e2e`, заливка интерполяция `#a6e3a1` → `#f38ba8`, при `hp/maxHp <= 0.3` — красный.
- Не менять `server/` и `shared/` и сетевой протокол.
- Без новых зависимостей.

## Review Focus

- Чужой игрок не должен стать синим нигде в canvas (регресс старого `PLAYER_COLOR = '#89b4fa'`).
- HUD не должен ломать игру при пустом/частичном `state` (до join, нет полей hp/level/resources/bullets).
- Level-up overlay по `L` должен открываться/закрываться и не перехватывать ввод, когда открыт чатовый input (проверять `event.target`).
- Лидерборд: своя строка зелёная, список ограничен 5, не падает на отсутствующем `level`.
- Rare-кнопка level-up имеет свечение `box-shadow: 0 0 12px rgba(249, 226, 175, 0.35)`.

---

### Task 1: Привести canvas-рендер к ui-design

**Files:**
- Modify: `client/src/render.js`

**Interfaces:**
- Consumes: `state = { players: [{id,name,x,y,hp?,maxHp?,level?}], resources?: [{x,y,radius?}], bullets?: [{x,y,ownerId,radius?}] }`, `selfId`.
- Produces: `createRenderer(canvas)` с тем же API `{ render(state, selfId), getCamera() }`.

- [ ] **Step 1: Зафиксировать текущую точку и прочитать render.js**

Run: `sed -n '1,260p' client/src/render.js`
Expected: видно старые константы (`PLAYER_COLOR = '#89b4fa'`).

- [ ] **Step 2: Переписать палитру/отрисовку в `render.js`**

Сделать константы по спеку:
```js
const BACKGROUND_COLOR = '#11111b'
const GRID_COLOR = '#1e1e2e'
const SELF_COLOR = '#a6e3a1'
const OTHER_COLOR = '#f38ba8'
const RESOURCE_COLOR = '#f9e2af'
const NAME_COLOR = '#cdd6f4'
const HP_BG = '#1e1e2e'
const HP_FULL = '#a6e3a1'
const HP_LOW = '#f38ba8'
```
Реализовать:
- `drawGrid(view)` — как сейчас, цвета из констант.
- `drawPlayer(player, selfId)` — круг цветом self/other; имя `#cdd6f4` 14px sans-serif над кругом.
- `drawHpBar(screenX, screenY, hp, maxHp, width)` — только для своего игрока. Если `maxHp` не число или <=0, считать `hp=1, maxHp=1` (полный бар по умолчанию). Фон `HP_BG`, заливка: `ratio = clamp(hp/maxHp,0,1)`; если `ratio <= 0.3` то `HP_LOW`, иначе линейная интерполяция `HP_LOW -> HP_FULL` по ratio. Рисовать под шариком: `y = screenY + PLAYER_RADIUS + 6`.
- `drawResources(resources)` / `drawBullets(bullets, selfId)` — защитно (`Array.isArray`), рисовать круги (ресурс радиус `resource.radius ?? 8`, пуля `bullet.radius ?? 4`), цвет пули по владельцу (`ownerId === selfId ? SELF_COLOR : OTHER_COLOR`).
- В `render`: после сетки рисовать resources, bullets, players; HP-бар вызывать только когда `player.id === selfId`.

Сигнатуры/поведение сохранить: `createRenderer(canvas) -> { render, getCamera }`.

- [ ] **Step 3: Проверка синтаксиса/линта файла**

Run: `npx eslint client/src/render.js`
Expected: PASS (без ошибок).

- [ ] **Step 4: Коммит**

```bash
git add client/src/render.js
git commit -m "feat(client): align canvas rendering with ui-design palette"
```

### Task 2: Добавить HUD-разметку и стили по ui-design

**Files:**
- Modify: `client/index.html`

**Interfaces:**
- Produces: DOM-узлы для `client/src/ui.js`:
  - `#leaderboard` (`.hud-panel`) содержит `#leaderboard-list`
  - `#chat` (`.hud-panel`) содержит `#chat-messages`, `#chat-form`, `#chat-input`
  - `#levelup-overlay` (скрыт по умолчанию) содержит `#levelup-panel` и `#levelup-choices`
- Стили по рецептам ui-design (`.hud-panel`, `.levelup-btn`, `.levelup-btn.rare`).

- [ ] **Step 1: Добавить HUD-разметку в `client/index.html`**

Внутри `<body>`, поверх canvas (после canvas, до/после overlay не ломая join):
- Лидерборд:
```html
<div id="leaderboard" class="hud-panel" style="position:fixed; top:16px; left:50%; transform:translateX(-50%); width:240px; display:none;">
  <div style="font-weight:700; margin-bottom:8px; text-align:center;">Лидеры</div>
  <ol id="leaderboard-list" style="margin:0; padding-left:20px; display:flex; flex-direction:column; gap:4px;"></ol>
</div>
```
- Чат (снизу слева):
```html
<div id="chat" class="hud-panel" style="position:fixed; left:16px; bottom:16px; width:320px; display:none;">
  <div id="chat-messages" style="height:140px; overflow-y:auto; display:flex; flex-direction:column; gap:4px; margin-bottom:8px;"></div>
  <form id="chat-form" style="display:flex; gap:8px;">
    <input id="chat-input" maxlength="120" autocomplete="off" placeholder="Сообщение..." />
    <button id="chat-send" type="submit">Отпр.</button>
  </form>
</div>
```
- Level-up overlay:
```html
<div id="levelup-overlay" style="position:fixed; inset:0; display:none; align-items:center; justify-content:center; background:rgba(17,17,27,0.6);">
  <div id="levelup-panel" style="background:#1e1e2e; border:1px solid #45475a; border-radius:12px; padding:20px; min-width:320px; color:#cdd6f4; font:14px sans-serif;">
    <div style="font-size:18px; margin-bottom:12px; text-align:center;">Новый уровень</div>
    <div id="levelup-choices" style="display:flex; flex-direction:column; gap:12px;"></div>
  </div>
</div>
```

- [ ] **Step 2: Добавить стили (в `<style>` в head) по рецептам ui-design**

Добавить точные рецепты:
```css
.hud-panel {
  background: rgba(17, 17, 27, 0.75);
  border: 1px solid rgba(69, 71, 90, 0.6);
  border-radius: 12px;
  padding: 12px 16px;
  color: #cdd6f4;
  font: 14px sans-serif;
}
.hud-panel input {
  flex: 1; min-width: 0; padding: 8px 10px; border: 1px solid #45475a;
  border-radius: 8px; background: #181825; color: #cdd6f4; font: 14px sans-serif;
}
.hud-panel button {
  padding: 8px 10px; border: none; border-radius: 8px; background: #89b4fa;
  color: #11111b; font: 14px sans-serif; cursor: pointer;
}
.levelup-btn {
  background: #181825;
  border: 2px solid #9399b2;
  color: #cdd6f4;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 16px;
  cursor: pointer;
  text-align: left;
}
.levelup-btn:hover { background: #45475a; }
.levelup-btn.uncommon { border-color: #89b4fa; color: #89b4fa; }
.levelup-btn.rare { border-color: #f9e2af; color: #f9e2af; box-shadow: 0 0 12px rgba(249, 226, 175, 0.35); }
```
Также привести join-overlay/форму к тем же токенам (оставить существующую структуру, убедиться что цвета совпадают со спеком).

- [ ] **Step 3: Проверка форматирования/линта**

Run: `npx prettier --check client/index.html && npx eslint .`
Expected: PASS (или только форматируемые файлы — тогда поправить prettier).

- [ ] **Step 4: Коммит**

```bash
git add client/index.html
git commit -m "feat(client): add HUD markup and ui-design styles"
```

### Task 3: Реализовать HUD-логику и подключить в main

**Files:**
- Create: `client/src/ui.js`
- Modify: `client/src/main.js`

**Interfaces:**
- Produces (`ui.js`):
  - `createUI({ onSendChat }) -> { showGameHud(), update(state, selfId), toggleLevelUp(), isLevelUpOpen(), isChatFocused() }`
  - `showGameHud()` показывает leaderboard+chat.
  - `update(state, selfId)` перерисовывает топ-5 (имя + уровень если есть), сортировка: `(b.level ?? 0) - (a.level ?? 0) || a.name.localeCompare(b.name)`, обрезка до 5. Своя строка цвет `#a6e3a1`.
  - `toggleLevelUp()` открывает/закрывает оверлей; при открытии рендерит 3 фиксированные демо-кнопки (common/uncommon/rare) с текстами вида `+Speed (common)`, `+Damage (uncommon)`, `+Crit (rare)`; клик по любой закрывает.
  - `isChatFocused()` возвращает `document.activeElement === chatInput`.
- Consumes (`main.js`): вызывает `ui.update(latestState, selfId)` в цикле/при state, `ui.showGameHud()` после join, слушает `keydown` для `L` (игнор если `ui.isChatFocused()` или levelup input focus).

- [ ] **Step 1: Создать `client/src/ui.js`**

Реализовать `createUI` (без зависимостей). Внутри:
- кешировать DOM через `document.querySelector`.
- `renderLeaderboard(players, selfId)`: очистить `#leaderboard-list`, взять top-5, для каждого `<li>`: текст `${p.name}${p.level != null ? ' — ' + p.level : ''}`, цвет self/other (`#a6e3a1`/`#cdd6f4`).
- `addChatMessage({ self, text })`: добавить `<div>` в `#chat-messages`, цвет self?`#a6e3a1`:`#cdd6f4`, `textContent = text`, проскроллить вниз.
- На submit формы: `preventDefault()`, взять trimmed текст, если пусто — ничего; иначе `addChatMessage({ self: true, text })`, вызвать `onSendChat?.(text)`, очистить input.
- `openLevelUp()/closeLevelUp()/toggleLevelUp()`: управляют `display` оверлея (`flex`/`none`), при открытии строят 3 кнопки:
  - `{ label: '+Скорость', rarity: 'common' }`
  - `{ label: '+Урон', rarity: 'uncommon' }`
  - `{ label: '+Крит', rarity: 'rare' }`
  класс `levelup-btn ${rarity}` (common без доп. класса цвета кроме базового), текст кнопки = `${label} (${rarity})`.

- [ ] **Step 2: Подключить UI в `client/src/main.js`**

Изменения:
- импорт `createUI` из `./ui.js`.
- создать `const ui = createUI({ onSendChat: () => {} })`.
- в `net.onState`: `latestState = state; ui.update(state, selfId)`.
- после успешного join (когда overlay скрыт): `ui.showGameHud(); ui.update(latestState, selfId)`.
- в `loop`: оставить `renderer.render(latestState, selfId)`; (leaderboard обновляется на state — достаточно).
- добавить `window.addEventListener('keydown', (e) => { if (e.code === 'KeyL' && !ui.isChatFocused()) ui.toggleLevelUp() })`.

Не менять сетевую логику (`net.connect/sendMove`).

- [ ] **Step 3: Линт и существующие тесты**

Run: `npm run lint && npm test`
Expected: PASS. (Если тестов нет/они проходят — ок; ошибок линта быть не должно.)

- [ ] **Step 4: Ручная smoke-проверка через сборку**

Run: `npm run build`
Expected: PASS (Vite build успешен).

- [ ] **Step 5: Коммит**

```bash
git add client/src/ui.js client/src/main.js
git commit -m "feat(client): add leaderboard chat and level-up HUD"
```

### Task 4: Финальная проверка соответствия ui-design

**Files:**
- Verify: `client/index.html`, `client/src/render.js`, `client/src/ui.js`

- [ ] **Step 1: Сверить ключевые нарушения из спека**

Run:
```bash
cd /root/game && grep -n "#89b4fa" client/src/render.js || echo "OK: no blue in render"
cd /root/game && grep -n "f38ba8" client/src/render.js
cd /root/game && grep -n "hud-panel\|levelup-btn\|leaderboard\|chat" client/index.html | head -n 20
```
Expected: в render нет `#89b4fa`; есть `#f38ba8`; HUD-классы на месте.

- [ ] **Step 2: Прогнать проверку целиком**

Run: `npm run lint && npm test && npm run build`
Expected: все PASS.

- [ ] **Step 3: Зафиксировать итог (если есть незакоммиченные изменения)**

Run: `git status --short`
Expected: чисто (все закоммичено). Если остался мусор — не коммитить лишнее.
