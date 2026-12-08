# VSEM PRAC · Clutch

Один игрок, десять плентов и выбор между 1v3, 1v4 и 1v5. За T ты сам ставишь C4 и защищаешь её. За CT один из соперников устанавливает бомбу, а ты начинаешь ретейк с M4 и набором для обезвреживания. Устранение последнего T оставляет таймер в игре. [Подписаться в Steam Workshop](https://steamcommunity.com/sharedfiles/filedetails/?id=3852752438)

![Обложка VSEM PRAC Clutch](media/cover.jpg)

## Как играть

1. Подпишись на карту и открой её через **Играть → Карты мастерской** в CS2. Начальная карта — Mirage.
2. Нажми зелёную **ИГРАТЬ / PLAY**, чтобы сразу начать на Mirage A против троих. На самой кнопке указаны карта и плент. Для другой расстановки перед стартом нажимай на плент, роль и состав. За T удерживай основную атаку до установки C4. За CT дождись закладки и обезвредь C4 клавишей использования.
3. После раунда **Повтор / Replay** возвращает те же позиции. **Играть** начинает новый раунд с выбранными параметрами. Чтобы снова открыть панель, удерживай **Использовать + Перезарядить** (по умолчанию E + R) или напиши `!clutch` в чате.

Быстрые команды чата — `!hold b 4`, `!retake a 5`, `!retry` и `!new`. В каждом раунде игрок с самого начала один на своей стороне. При смене роли предыдущие боты покидают сервер до перехода игрока в другую команду.

## Смена карты

Все десять плентов входят в одну подписку. Открой **Другие карты / Maps**, нажми название нужной карты и выполни показанную команду в консоли CS2. На новой карте раунд начнётся с выбранными параметрами. Пока открыт список, зелёная **Играть** по-прежнему запускает раунд на карте, указанной на кнопке. Консоль включается в настройках игры.

| Карта | Команда |
|---|---|
| Mirage | `map de_mirage customgamemode=3852752438` |
| Dust II | `map de_dust2 customgamemode=3852752438` |
| Anubis | `map de_anubis customgamemode=3852752438` |
| Ancient | `map de_ancient customgamemode=3852752438` |
| Inferno | `map de_inferno customgamemode=3852752438` |

## Поведение соперников

После установки боты получают текущие координаты игрока. При смене укрытия меняется и цель навигации. Они начинают движение с разных позиций и вступают в бой с небольшим интервалом. Перед выходом бот поворачивается к игроку. Первый выстрел рассчитан на 0,4–0,6 секунды непрерывного визуального контакта. При потере видимости отсчёт начинается заново. В последние девять секунд CT могут переключиться на C4.

Для части расстановок используются группы позиций, наблюдавшиеся после установки в демо IEM Rio 2026. Сценарий подбирает близкие доступные точки и достраивает группу до выбранного числа противников. Перемещения и попадания во время раунда рассчитывает CS2. [Разбор тренажёров и источники матчей](docs/research.md)

В протоколе игрового прогона записаны составы команд до установки и в момент начала боя, фактический плент C4, время первых выстрелов, исходы удержания и ретейка и проверка повтора. [Протокол CS2](docs/playtest.json)

## English

Subscribe and open **Play → Workshop Maps → VSEM PRAC · Clutch**. Click the green **ИГРАТЬ / PLAY** button to start on Mirage A against three opponents. You can change the site, role and odds first. As T, plant and hold. As CT, let an enemy plant, retake the site and finish the defuse. The bots track your position and pursue you through the map. Their opening shot is tuned for 400–600 ms of visual contact. **Use + Reload** opens the menu. Choose **Replay** for the same positions or **Play** for a fresh round. For another map, open **Другие карты / Maps**, choose a destination and enter the displayed command in the CS2 console.

## Сборка

Готовый ZIP с VPK и исходниками доступен в [GitHub Releases](https://github.com/vsemvamdam/vsem-prac-clutch/releases/latest). Распакуй его в один каталог. Для запуска без подписки выполни в консоли CS2 `map de_mirage customgamemode="D:/Maps/Clutch/vsem_clutch.vpk"`, подставив свой путь. Для другой площадки замени `de_mirage` в той же команде.

Нужны Windows, установленная CS2 с Workshop Tools и Python 3.11+. Из каталога исходников запусти:

```powershell
python build.py --sdk "D:/Steam/steamapps/common/Counter-Strike Global Offensive" --out out --local
```

Для локальной проверки укажи полный путь с прямыми слешами, например `map de_mirage customgamemode="D:/Maps/out/vsem_clutch.vpk"`. Индекс и файл `vsem_clutch_000.vpk` должны лежать рядом. Сборка без `--local` подставляет ID публикации из `data/release.json`. Чтобы удалить версию Workshop, отпишись от карты.

Стандартные уровни загружаются из установленной CS2. Координаты исходных позиций соперников основаны на проекте OpenPrefirePrac (lengran и участники). Уведомление MIT включено в пакет. Для разработки использован Codex, для логотипа серии — ImageGen. На обложке и в галерее использованы кадры CS2. [Лицензия OpenPrefirePrac](licenses/OpenPrefirePrac.txt)
