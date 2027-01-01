# Плагин GigaChat для OpenCode

[![Лицензия: MIT](https://img.shields.io/badge/Лицензия-MIT-yellow.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/Язык-TypeScript-blue.svg)](https://www.typescriptlang.org/)
[![Совместимость с OpenCode V2](https://img.shields.io/badge/OpenCode-V2-green.svg)](https://github.com/anomalyco/opencode)
[![СБЕР GigaChat](https://img.shields.io/badge/СБЕР-GigaChat-00C853.svg)](https://developers.sber.ru/docs/ru/gigachat/overview)

[English](README.en.md)

Плагин подключает GigaChat / GigaCode к [OpenCode](https://github.com/anomalyco/opencode) (API плагинов V2).
Он преобразует запросы и ответы между форматами OpenAI и GigaChat API v1.

Плагин запускает локальный OpenAI-совместимый прокси на `127.0.0.1:17893`, преобразует запросы в GigaChat API v1, получает OAuth-токен и проверяет TLS-сертификаты при запросах к Сберу.

> Плагин предназначен для OpenCode V2. Оригинальная версия `v1.0.2` не загружается в OpenCode 2.x.

## Возможности

- Работа с инструментами OpenCode V2, включая MCP через Code Mode: плагин подсказывает модели искать инструменты по namespace и проверять сигнатуры, валидирует имена и аргументы вызовов. Проверено на `grafana-mcp`.
- Ограничение одновременных запросов к GigaChat: `1` для личного аккаунта и `10` для B2B/CORP. Очередь снижает количество ошибок `429`, а настройка `settings.maxConcurrentRequests` позволяет задать лимит явно.
- Локальный OpenAI-совместимый прокси на `127.0.0.1:17893`, авторизованный через хук `http.request` OpenCode V2. Прямые запросы без токена получают `401`.
- Нативный формат конфигурации OpenCode V2 (`providers`/`settings`, `opencode.jsonc`) с поддержкой прежних `provider`/`options`.
- OAuth-токен с кэшированием и обновлением, встроенные сертификаты Минцифры, загрузка изображений через `/files`, преобразование потоковых ответов и вызовов инструментов.
- Повторные попытки при `429` с учётом `Retry-After` и отменой запроса клиентом.

## Установка и сборка

Для установки нужны OpenCode V2 и готовый файл `gigachat-plugin.js`.
Файл содержит код плагина и его зависимости. Сборка и `npm install` не нужны.

### Установка плагина

1. Закройте OpenCode.
2. Скачайте `gigachat-plugin.js` из [последнего релиза](https://github.com/SanYattsu/opencode-gigachat-plugin/releases/latest).
3. Откройте терминал в папке со скачанным файлом.
4. Создайте папку плагинов:

   ```bash
   mkdir -p "$HOME/.config/opencode/plugins"
   ```

5. Скопируйте файл:

   ```bash
   cp gigachat-plugin.js "$HOME/.config/opencode/plugins/gigachat-plugin.js"
   ```

Установленный плагин находится в `~/.config/opencode/plugins/gigachat-plugin.js`.
OpenCode загружает его при запуске.
Архивы `Source code`, которые показывает GitHub, нужны только для разработки.

### Настройка конфигурации

1. Откройте `~/.config/opencode/opencode.json`. Если файла нет, создайте его.
2. Добавьте провайдера `GigaChat (Sberbank)` в раздел `providers`. Плагин также читает глобальный `opencode.jsonc` и выбирает его, если существуют оба файла.

Рабочий конфиг:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "providers": {
    "GigaChat (Sberbank)": {
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": {
        "baseURL": "http://127.0.0.1:17893/v1",
        "verifySSL": true,
        "maxConcurrentRequests": 1
      },
      "models": {
        "GigaChat-3-Lightning": {
          "name": "GigaChat 3 Lightning",
          "limit": { "output": 8192 },
          "capabilities": { "tools": true, "input": ["text"], "output": ["text"] }
        },
        "GigaChat-3-Pro": {
          "name": "GigaChat 3 Pro",
          "limit": { "output": 8192 },
          "capabilities": { "tools": true, "input": ["text"], "output": ["text"] }
        },
        "GigaChat-3-Ultra": {
          "name": "GigaChat 3 Ultra",
          "limit": { "output": 8192 },
          "capabilities": { "tools": true, "input": ["text"], "output": ["text"] },
          "variants": [
            { "id": "low", "body": { "reasoning_effort": "low" } },
            { "id": "medium", "body": { "reasoning_effort": "medium" } },
            { "id": "high", "body": { "reasoning_effort": "high" } }
          ]
        }
      }
    }
  }
}
```

Если в файле уже есть настройки, сохраните их. Добавьте только запись провайдера.

`http://127.0.0.1:17893/v1` — локальный прокси, который запускает плагин.
Прокси отправляет запросы в `https://api.giga.chat/v1`, поэтому `baseURL` должен указывать на локальный адрес.
Хук `http.request` в OpenCode V2 автоматически авторизует запросы к прокси. Прямые запросы без авторизации получают ответ 401. Прокси принимает `POST /v1/chat/completions`, `POST /v1/files` и `GET /v1/models` с ограничением размера запроса 32 МиБ.
Не указывайте `credentials` и `scope` в `settings`: ключ добавляется через `/connect` и хранится в OpenCode.
Если эти поля уже есть в конфиге, удалите их.
`maxConcurrentRequests` задаёт максимум одновременных запросов к GigaChat: `1` для личного аккаунта, `10` для B2B/CORP.

Полный список моделей и параметры провайдера: [конфигурация](docs/CONFIGURATION.md).

Идентификаторы моделей зависят от доступных вашему аккаунту моделей из `GET /v1/models`.
В конфиге выше указаны `GigaChat-3-Lightning`, `GigaChat-3-Pro` и `GigaChat-3-Ultra` — актуальные модели, доступные личным аккаунтам.
Актуальные модели, лимиты контекста и стоимость смотрите в [Sber Developers Studio](https://developers.sber.ru/studio) и в `GET /v1/models`.
Плагин заменяет `GigaChat-2-Lite` на `GigaChat-2`; прежний идентификатор `GigaChat` доступен не всем аккаунтам.
Значение `limit.output` также используется как запасной `max_tokens`, если OpenCode не передал его в запросе.

### Ключ и подключение

1. Возьмите ключ авторизации в [Sber Developers Studio](https://developers.sber.ru/studio) и скопируйте значение `Authorization Key` как есть. Временный `access_token` не подходит.
2. Запустите OpenCode.
3. Выполните `/connect` и выберите `GigaChat (Sberbank)` (Sber).
4. Вставьте ключ.
5. Откройте новый чат: уже открытые чаты не получают авторизацию и могут работать без ключа.

Scope по умолчанию — `GIGACHAT_API_PERS` (физическое лицо). Для B2B и корпоративного API используется `GIGACHAT_API_B2B` и `GIGACHAT_API_CORP`; при необходимости scope задаётся через `GIGACHAT_SCOPE`.
Плагин проверяет OAuth при первом запросе к модели.

### Запуск и проверка

1. Откройте терминал в папке своего проекта.
2. Запустите OpenCode с моделью GigaChat:

   ```bash
   opencode run --model "GigaChat (Sberbank)/GigaChat-3-Lightning" "Ответь одним словом: работает"
   ```

3. Проверьте инструмент запросом: «Покажи файлы текущего проекта».

Для вывода журнала добавьте `--print-logs`.
Если запрос завершился ошибкой, откройте [руководство по ошибкам](docs/TROUBLESHOOTING.md).

### Обновление

1. Закройте OpenCode.
2. Скачайте `gigachat-plugin.js` из [последнего релиза](https://github.com/SanYattsu/opencode-gigachat-plugin/releases/latest).
3. Замените файл `~/.config/opencode/plugins/gigachat-plugin.js` скачанным файлом.
4. Запустите OpenCode.

Ключ и конфиг хранятся отдельно от файла плагина.

## Разработка

Исходники в `src/` разделены на модули.
Готовый файл генерируется без минификации и содержит пути исходных модулей.
Для сборки из исходников нужен Node.js 18 или новее.

### Сборка из исходников

1. Клонируйте репозиторий:

   ```bash
   git clone https://github.com/SanYattsu/opencode-gigachat-plugin.git
   ```

2. Откройте папку репозитория:

   ```bash
   cd opencode-gigachat-plugin
   ```

3. Установите зависимости:

   ```bash
   npm ci
   ```

4. Соберите плагин:

   ```bash
   npm run build:release
   ```

5. Проверьте код и готовый файл:

   ```bash
   npm test
   npm run test:release
   ```

| Результат | Назначение |
| --- | --- |
| `dist/gigachat-plugin.js` | Готовый файл для установки |
| `dist/index.js` | Входной файл для разработки; требует остальные модули `dist/` и npm-зависимости |

Сборка и обновление заменяют изменения в готовых файлах.

## Ограничения и примечания

- Плагин использует один аккаунт. Ключ сохраняется в OpenCode через `/connect` или задаётся через `GIGACHAT_CREDENTIALS`.
- Если до истечения OAuth-токена осталось меньше 5 минут, следующий запрос обновляет токен. Срок возвращает сервер; обычно токен действует 30 минут.
- Одновременные запросы используют один запрос обновления токена.
- В MCP/Code Mode плагин даёт модели инструкции и проверяет вызовы инструментов, но итоговый выбор инструмента и аргументов остаётся за моделью.
- При размере отдельной текстовой части сообщения больше 400 КБ плагин выводит предупреждение. Он не уменьшает эту часть автоматически.

Идентификаторы моделей зависят от аккаунта; используйте список из `GET /v1/models`.
Проверка на личном аккаунте вернула `GigaChat-2`, `GigaChat-2-Pro`, `GigaChat-2-Max`, `GigaChat-3-Lightning`, `GigaChat-3-Pro` и `GigaChat-3-Ultra`.
Плагин заменяет `GigaChat-2-Lite` на `GigaChat-2`.

Лимиты ответа и поддержку изображений задавайте по [примеру конфигурации](docs/CONFIGURATION.md).

## Сертификаты

Проверка TLS включена по умолчанию.
Плагин читает CA-бандл по заданному пути. Если файла нет, он использует встроенные сертификаты Минцифры.
Сертификаты Russian Trusted Root CA и Sub CA можно скачать на странице [https://www.gosuslugi.ru/landing/crt](https://www.gosuslugi.ru/landing/crt).

Если нужен другой бандл, задайте абсолютный путь в `settings.caBundle` или `GIGACHAT_CA_BUNDLE_FILE`.
Для корпоративного прокси включите его CA-сертификат в бандл вместе с сертификатами Минцифры.

Бандл Минцифры также можно подготовить командами:

```bash
mkdir -p "$HOME/.config/opencode/certs"
curl --fail --show-error --location -o "$HOME/.config/opencode/certs/root.crt" https://gu-st.ru/content/lending/russian_trusted_root_ca_pem.crt
curl --fail --show-error --location -o "$HOME/.config/opencode/certs/sub.crt" https://gu-st.ru/content/lending/russian_trusted_sub_ca_pem.crt
cat "$HOME/.config/opencode/certs/root.crt" "$HOME/.config/opencode/certs/sub.crt" > "$HOME/.config/opencode/certs/russian_trusted_root_ca.pem"
rm "$HOME/.config/opencode/certs/root.crt" "$HOME/.config/opencode/certs/sub.crt"
```

Этот путь используется по умолчанию.
`verifySSL: false` отключает проверку TLS. Используйте это значение только для временной диагностики, затем верните `true`.

Если `verifySSL` не задан в конфиге, проверку можно временно отключить через `GIGACHAT_VERIFY_SSL=false`.

## Переменные окружения

Настройки провайдера и ключ из хранилища OpenCode имеют приоритет над переменными окружения.

| Переменная | Значение по умолчанию | Назначение |
| --- | --- | --- |
| `GIGACHAT_CREDENTIALS` | Нет | Ключ `Base64(Client_ID:Client_Secret)` |
| `GIGACHAT_SCOPE` | `GIGACHAT_API_PERS` | Scope ключа из переменной окружения |
| `GIGACHAT_CA_BUNDLE_FILE` | `~/.config/opencode/certs/russian_trusted_root_ca.pem` | Путь к CA-бандлу |
| `GIGACHAT_VERIFY_SSL` | `true` | Проверка TLS; `false` только для диагностики |
| `GIGACHAT_MAX_CONCURRENT_REQUESTS` | `1` для PERS, `10` для B2B/CORP | Максимум одновременных запросов к GigaChat |

## Документация

- [Конфигурация](docs/CONFIGURATION.md): параметры провайдера, модели, ключи, сертификаты и рассуждения.
- [Ошибки](docs/TROUBLESHOOTING.md): причины и действия для проверки.
- [Архитектура](docs/ARCHITECTURE.md): модули, запросы, инструменты и сборка.

## Лицензия и статус проекта

Лицензия: [MIT](LICENSE).

Репозиторий развивает плагин GigaChat для OpenCode V2: локальный прокси, поддержку MCP/Code Mode, ограничение одновременных запросов и актуальную конфигурацию.
Проект основан на оригинальном плагине OpenCode GigaChat и развивается независимо.
При преобразовании запросов и вызовов функций использованы подходы из [ai-forever/gigachat](https://github.com/ai-forever/gigachat).
Проект независим от Сбербанка и команды GigaChat.
«GigaChat», «GigaCode» и «Сбер» зарегистрированы как товарные знаки ПАО Сбербанк.
