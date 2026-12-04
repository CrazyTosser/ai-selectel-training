# Resources & Roguelike Progression

## Intent
Добавить ресурсы на карте и roguelike-прокачку (XP/level/статы) с серверной авторитетностью, HUD и модалкой выбора апгрейда. Без боевой системы (пули/урон/смерть не реализуются).

## Goals
- 200 жёлтых ресурсов на карте; подбор даёт XP; на месте съеденного появляется новый.
- Серверная прогрессия: level/xp + статы игрока; левелап выдаёт 3 случайных апгрейда с редкостью.
- Клиент: ресурсы на canvas, HUD (Level/HP/XP), модалка Level Up с редкостями ui-design.
- Визуал строго по `ui-design`.

## Non-goals
- Нет боя/пуль/смерти/респауна/чат-сервера.
- Не менять размер игрока (`size`) — заменён на `pickupRange`.

## Decisions (confirmed)
- Скоуп без боевой системы: ок.
- `size` → `pickupRange`.
- Таблица бонусов/редкостей: ок (стартовые).

## Data / Constants (shared)
- `RESOURCE_COUNT=200`, `RESOURCE_RADIUS=8`, `XP_MIN=5`, `XP_MAX=14`.
- `XP_PER_LEVEL = level * 50`.
- Rarity roll per choice: common 60%, uncommon 30%, rare 10%.
- Event: `UPGRADE_PICK` `{ choiceId }` (client->server).
- STATE includes `resources: [{id,x,y,radius}]` and player progression fields.

## Player state (server defaults)
`level=1, xp=0, xpToNext=50, hp=100, maxHp=100, damage=10, regen=0, armor=0, attackRange=120, attackSpeed=1, loot=1, crit=0.05, pickupRange=0, speed=PLAYER_SPEED`.
`pendingUpgrade`: `null | { choices: [{id, stat, rarity, value}] }` (queue by one; next after pick).

## Stats / bonuses
Stats pool: speed, maxHp, damage, regen, armor, attackRange, attackSpeed, loot, crit, pickupRange.

| Stat | common | uncommon | rare |
|---|---:|---:|---:|
| speed | +0.15 | +0.3 | +0.5 |
| maxHp (+heal same amount) | +10 | +20 | +35 |
| damage | +2 | +4 | +7 |
| regen (hp/sec) | +0.3 | +0.7 | +1.2 |
| armor | +1 | +2 | +4 |
| attackRange | +10 | +20 | +35 |
| attackSpeed | +0.05 | +0.1 | +0.18 |
| loot | +0.05 | +0.1 | +0.2 |
| crit | +0.02 | +0.04 | +0.07 |
| pickupRange | +8 | +16 | +28 |

## Server behavior
- Spawn `RESOURCE_COUNT` resources at random map positions.
- Each tick: move with `player.speed`; regen `hp = min(maxHp, hp + regen * dt)`; detect resource pickup when distance(player, resource) < `PLAYER_RADIUS + RESOURCE_RADIUS + player.pickupRange`.
- Pickup: grant `round(random(XP_MIN..XP_MAX) * loot)` XP, replace resource with new random one.
- Level-up: while `xp >= level*50` level++, xp-=threshold; create pendingUpgrade (3 choices) if none exists; if already pending, keep queue (set flag/count) and show next after pick.
- `UPGRADE_PICK`: validate pending choice id; apply stat bonus; if queued level-ups remain create next pendingUpgrade else clear.

## Client behavior
- Render resources from state (yellow `#f9e2af`).
- HUD panel (ui-design `.hud-panel`): Level, HP/maxHP, XP/xpToNext and XP bar (`#89b4fa` fill on dark track).
- Level-up modal: driven by `state.self.pendingUpgrade` (not key `L`); show 3 buttons styled by rarity (common/uncommon/rare per ui-design). On click emit `UPGRADE_PICK`.
- Remove demo `L` trigger / replace with real state-driven modal.

## Files
- Modify: `shared/src/constants.js`, `shared/src/protocol.js`
- Modify: `server/src/room.js`, `server/src/server.js`
- Modify: `client/src/net.js`, `client/src/main.js`, `client/src/ui.js`, `client/src/render.js`, `client/index.html`
- Tests: `server/test/*.test.js` (add/adjust), client tests unaffected.

## Risks
- Need to keep socket protocol backward-safe for fields (additive).
- Level-up queue must not deadlock input/movement.
