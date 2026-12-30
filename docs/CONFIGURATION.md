# Конфигурация плагина GigaChat

Начните с [установки в README](../README.md#установка-и-сборка).
После установки OpenCode загружает плагин из папки `plugins`.

## Файл конфигурации

Глобальный файл: `~/.config/opencode/opencode.json`.
Если существует `~/.config/opencode/opencode.jsonc`, плагин читает его вместо `opencode.json`. Параметры общего прокси задаются в глобальном конфиге.

1. Откройте конфиг.
2. Добавьте запись `GigaChat (Sberbank)` в раздел `providers`.
3. Сохраните остальные настройки файла.

Рабочий пример для OpenCode V2 с актуальными моделями GigaChat-3:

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

Файл `~/.config/opencode/plugins/gigachat-plugin.js` загружается автоматически.
Добавлять его npm-пакет в массив `plugins` не требуется.

Идентификаторы моделей зависят от аккаунта: список возвращает `GET /v1/models` на `https://api.giga.chat/v1`.
На личном аккаунте доступны `GigaChat-2`, `GigaChat-2-Pro`, `GigaChat-2-Max`, `GigaChat-3-Lightning`, `GigaChat-3-Pro` и `GigaChat-3-Ultra`.
Плагин заменяет `GigaChat-2-Lite` на `GigaChat-2`.
Значения `limit` в примере можно скорректировать под тариф; `limit.output` используется и как запасное значение `max_tokens`, если OpenCode не передал его в запросе.

## Параметры провайдера

Параметры находятся в `providers["GigaChat (Sberbank)"].settings`. Плагин также читает прежний формат `provider["GigaChat (Sberbank)"].options`.

| Параметр | Назначение |
| --- | --- |
| `baseURL` | Адрес локального прокси плагина: `http://127.0.0.1:17893/v1` |
| `verifySSL` | Проверка TLS; по умолчанию `true` |
| `caBundle` | Абсолютный путь к своему PEM-файлу с CA-сертификатами |
| `maxConcurrentRequests` | Максимум одновременных запросов: по умолчанию `1` для PERS, `10` для B2B/CORP |

Ключ добавляется через `/connect` и хранится в OpenCode. Не указывайте `credentials` и `scope` в `settings`.

`GIGACHAT_API_PERS` используется для личных аккаунтов.
`GIGACHAT_API_B2B` используется для B2B-аккаунтов.
`GIGACHAT_API_CORP` используется для корпоративного API.
Scope по умолчанию — `GIGACHAT_API_PERS`; для B2B и корпоративного API задайте `GIGACHAT_SCOPE`.
Для аккаунтов B2B и CORP лимит одновременных запросов — 10. При необходимости его можно явно задать в `settings.maxConcurrentRequests`; переменная окружения `GIGACHAT_MAX_CONCURRENT_REQUESTS` используется как запасной вариант.

Плагин запускает локальный OpenAI-совместимый прокси на `http://127.0.0.1:17893/v1` и отправляет запросы в `https://api.giga.chat/v1`.
Хук `http.request` в OpenCode V2 автоматически передаёт временный токен прокси. Прокси принимает только `POST /v1/chat/completions`, `POST /v1/files` и `GET /v1/models`. Лимит тела запроса — 32 МиБ.
Поле `baseURL` должно указывать на локальный прокси, иначе запросы OpenCode не попадут в плагин.

## Ключ через `/connect`

1. Получите ключ авторизации в кабинете Sber Developers: [https://developers.sber.ru/studio](https://developers.sber.ru/studio).
2. Скопируйте значение поля `Authorization Key` как есть.
3. Запустите OpenCode и выполните `/connect`.
4. Выберите `GigaChat (Sberbank)` (Sber).
5. Вставьте ключ.
6. Откройте новый чат: уже открытые чаты не получают авторизацию.

Ключ сохраняется в хранилище OpenCode и подхватывается плагином автоматически.
Плагин проверяет OAuth при первом запросе к модели.

## Ключ в переменных окружения

Если вы используете этот способ, задайте ключ и scope в терминале:

```bash
export GIGACHAT_CREDENTIALS="YOUR_BASE64_CREDENTIALS_HERE"
export GIGACHAT_SCOPE="GIGACHAT_API_PERS"
```

Без `GIGACHAT_SCOPE` плагин использует `GIGACHAT_API_PERS`.
Настройки провайдера и сохранённый ключ OpenCode имеют приоритет над переменными окружения.

## Сертификаты

Плагин содержит сертификаты Минцифры. При обычной установке скачивать их отдельно не требуется.
Сертификаты Russian Trusted Root CA и Sub CA можно скачать на странице [https://www.gosuslugi.ru/landing/crt](https://www.gosuslugi.ru/landing/crt).

Если нужен внешний бандл, сохраните сертификаты в PEM-файле и укажите абсолютный путь в `caBundle` или `GIGACHAT_CA_BUNDLE_FILE`.
Для пути по умолчанию объедините корневой и выпускающий сертификаты:

```bash
cat root.crt sub.crt > ~/.config/opencode/certs/russian_trusted_root_ca.pem
```

Папка `~/.config/opencode/certs/` должна существовать перед записью файла.
Команды создания папки и загрузки сертификатов приведены в [README](../README.md#сертификаты).

| Настройка | Назначение |
| --- | --- |
| `GIGACHAT_CA_BUNDLE_FILE` | Путь к своему PEM-бандлу |
| `GIGACHAT_VERIFY_SSL` | Проверка TLS; значение `false` отключает её |
| `GIGACHAT_MAX_CONCURRENT_REQUESTS` | Максимум одновременных запросов: `1` для PERS, `10` для B2B/CORP |

Явные параметры `caBundle` и `verifySSL` в конфиге имеют приоритет над переменными окружения.
Отключение TLS влияет на OAuth, запросы API и загрузку файлов.
Используйте `false` только для временной диагностики. После проверки верните `true`.

## Параметры рассуждений

Плагин преобразует OpenAI-параметры `reasoning_effort` и `thinking` в системные инструкции GigaChat:

| Параметр запроса | Действие плагина |
| --- | --- |
| `reasoning_effort: "high"` | Добавляет инструкцию подробного анализа |
| `reasoning_effort: "medium"` | Добавляет инструкцию пошагового рассуждения |
| `reasoning_effort: "low"` | Не добавляет инструкцию рассуждения |
| `thinking.budget_tokens > 1024` | Выбирает подробный анализ |
| `thinking.budget_tokens <= 1024` | Выбирает пошаговое рассуждение |

Если в ответе GigaChat есть `reasoning_content`, плагин сохраняет его в `choices[0].message.reasoning_content` или в `choices[0].delta.reasoning_content` для SSE.
Наличие поля зависит от модели и ответа API.
Варианты `low`, `medium`, `high` в конфиге модели передают нужный `reasoning_effort`.
