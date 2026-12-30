# Конфигурация плагина GigaChat

Начните с [установки в README](../README.md#установка-и-сборка).
После установки OpenCode загружает плагин из папки `plugins`.

## Файл конфигурации

Глобальный файл: `~/.config/opencode/opencode.json`.
OpenCode также поддерживает конфиг в папке проекта.

1. Откройте конфиг.
2. Добавьте запись `GigaChat (Sberbank)` в раздел `provider`.
3. Сохраните остальные настройки файла.

Рабочий пример для OpenCode V2 с актуальными моделями GigaChat-3:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "GigaChat (Sberbank)": {
      "npm": "@ai-sdk/openai-compatible",
      "options": {
        "baseURL": "http://127.0.0.1:17893/v1",
        "verifySSL": true,
        "credentials": "YOUR_BASE64_CLIENT_ID_CLIENT_SECRET",
        "scope": "GIGACHAT_API_PERS"
      },
      "models": {
        "GigaChat-3-Lightning": {
          "name": "GigaChat 3 Lightning",
          "limit": { "context": 128000, "output": 8192 },
          "modalities": { "input": ["text"], "output": ["text"] }
        },
        "GigaChat-3-Pro": {
          "name": "GigaChat 3 Pro",
          "limit": { "context": 128000, "output": 8192 },
          "modalities": { "input": ["text"], "output": ["text"] }
        },
        "GigaChat-3-Ultra": {
          "name": "GigaChat 3 Ultra",
          "limit": { "context": 128000, "output": 8192 },
          "modalities": { "input": ["text"], "output": ["text"] },
          "variants": {
            "low": { "reasoning_effort": "low" },
            "medium": { "reasoning_effort": "medium" },
            "high": { "reasoning_effort": "high" }
          }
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

Параметры находятся в `provider["GigaChat (Sberbank)"].options`.

| Параметр | Назначение |
| --- | --- |
| `baseURL` | Адрес локального прокси плагина: `http://127.0.0.1:17893/v1` |
| `credentials` | Необязательный ключ `Base64(Client_ID:Client_Secret)` |
| `scope` | Scope аккаунта: `GIGACHAT_API_PERS`, `GIGACHAT_API_B2B` или `GIGACHAT_API_CORP` |
| `verifySSL` | Проверка TLS; по умолчанию `true` |
| `caBundle` | Абсолютный путь к своему PEM-файлу с CA-сертификатами |

`GIGACHAT_API_PERS` используется для личных аккаунтов.
`GIGACHAT_API_B2B` используется для B2B-аккаунтов.
`GIGACHAT_API_CORP` используется для корпоративного API.
Выберите scope, который указан для вашего ключа в кабинете Сбера.

Плагин запускает локальный OpenAI-совместимый прокси на `http://127.0.0.1:17893/v1` и отправляет запросы в `https://api.giga.chat/v1`.
Прокси сохраняет путь и параметры URL, включая `/chat/completions`, `/files` и `/models`.
Поле `baseURL` должно указывать на локальный прокси, иначе запросы OpenCode не попадут в плагин.

## Ключ в конфиге

1. Получите ключ авторизации в кабинете Sber Developers: [https://developers.sber.ru/studio](https://developers.sber.ru/studio).
2. Скопируйте значение поля `Authorization Key` как есть в `options.credentials`.
3. Укажите соответствующий `options.scope`.

Если у вас отдельно Client ID и Client Secret, выполните в клонированном репозитории:

```bash
npm run encode-creds
```

Команда выведет строку `Base64(Client_ID:Client_Secret)`.

Ключ, уже сохранённый в хранилище OpenCode для `GigaChat (Sberbank)`, подхватывается автоматически.
Поля `credentials` и `scope` в этом случае можно не задавать.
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
