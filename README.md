# Плагин GigaChat для OpenCode

[![Лицензия: MIT](https://img.shields.io/badge/Лицензия-MIT-yellow.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/Язык-TypeScript-blue.svg)](https://www.typescriptlang.org/)
[![Совместимость с OpenCode V2](https://img.shields.io/badge/OpenCode-V2-green.svg)](https://github.com/anomalyco/opencode)
[![СБЕР GigaChat](https://img.shields.io/badge/СБЕР-GigaChat-00C853.svg)](https://developers.sber.ru/docs/ru/gigachat/overview)

[English](README.en.md)

Плагин подключает GigaChat / GigaCode к [OpenCode](https://github.com/anomalyco/opencode) (API плагинов V2).
Он преобразует запросы и ответы между форматами OpenAI и GigaChat API v1.

Плагин запускает локальный OpenAI-совместимый прокси на `127.0.0.1:17893`, преобразует запросы в GigaChat API v1, получает OAuth-токен и проверяет TLS-сертификаты при запросах к Сберу.

> Это форк для OpenCode V2. Оригинальный плагин `v1.0.2` предназначен для OpenCode V1 и не загружается в OpenCode 2.x.

## Отличия форка

- Поддержка API плагинов OpenCode V2 (`id` + `setup(ctx)`) вместо хуков V1 и подмены `globalThis.fetch`.
- Локальный OpenAI-совместимый прокси на `127.0.0.1:17893`.
- Актуальные модели GigaChat 3 (`GigaChat-3-Lightning`, `GigaChat-3-Pro`, `GigaChat-3-Ultra`) в примерах конфигурации.
- Ключ авторизации берётся как `Authorization Key` из [Sber Developers Studio](https://developers.sber.ru/studio).
- Для `max_tokens` используется `limit.output` выбранной модели, если OpenCode не передал значение в запросе.
- Сертификаты можно скачать на [https://www.gosuslugi.ru/landing/crt](https://www.gosuslugi.ru/landing/crt).
- Удалены приватная статья автора и лишние Markdown-файлы.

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
2. Добавьте провайдера `GigaChat (Sberbank)` в раздел `provider`.

Рабочий конфиг:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "GigaChat (Sberbank)": {
      "npm": "@ai-sdk/openai-compatible",
      "options": {
        "baseURL": "http://127.0.0.1:17893/v1",
        "verifySSL": true,
        "credentials": "ВАШ_BASE64_CLIENT_ID_CLIENT_SECRET",
        "scope": "GIGACHAT_API_PERS"
      },
      "models": {
        "GigaChat-3-Lightning": {
          "name": "GigaChat 3 Lightning",
          "limit": { "context": 128000, "output": 8192 },
          "modalities": { "input": ["text"], "output": ["text"] }
        }
      }
    }
  }
}
```

Если в файле уже есть настройки, сохраните их. Добавьте только запись провайдера.

`http://127.0.0.1:17893/v1` — локальный прокси, который запускает плагин.
Прокси отправляет запросы в `https://api.giga.chat/v1`, поэтому `baseURL` должен указывать на локальный адрес.
Поля `credentials` и `scope` можно не задавать, если ключ уже сохранён в хранилище OpenCode или задан переменными окружения.

Полный список моделей и параметры провайдера: [конфигурация](docs/CONFIGURATION.md).

Идентификаторы моделей зависят от доступных вашему аккаунту моделей из `GET /v1/models`.
В конфиге выше используется `GigaChat-3-Lightning` — актуальная лёгкая модель, доступная личным аккаунтам.
Плагин заменяет `GigaChat-2-Lite` на `GigaChat-2`; прежний идентификатор `GigaChat` доступен не всем аккаунтам.
Значение `limit.output` также используется как запасной `max_tokens`, если OpenCode не передал его в запросе.

### Ключ и scope

Возьмите ключ авторизации в [Sber Developers Studio](https://developers.sber.ru/studio) и скопируйте значение `Authorization Key` как есть. Временный `access_token` не подходит.
Если у вас отдельно Client ID и Client Secret, выполните `npm run encode-creds` в клонированном репозитории.
Команда создаст строку `Base64(Client_ID:Client_Secret)`.

Укажите ключ в `provider["GigaChat (Sberbank)"].options.credentials`, а подходящий scope — в `options.scope`:

| Scope | Тип аккаунта |
| --- | --- |
| `GIGACHAT_API_PERS` | Физическое лицо |
| `GIGACHAT_API_B2B` | Бизнес |
| `GIGACHAT_API_CORP` | Корпоративный API |

Ключ, уже сохранённый в хранилище OpenCode для `GigaChat (Sberbank)`, подхватывается автоматически.
Также поддерживаются переменные окружения `GIGACHAT_CREDENTIALS` и `GIGACHAT_SCOPE`.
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

## Возможности и ограничения

- Плагин использует один аккаунт. Ключ можно задать в конфиге, использовать сохранённый ключ OpenCode или переменные окружения.
- Если до истечения OAuth-токена осталось меньше 5 минут, следующий запрос обновляет токен. Срок возвращает сервер; обычно токен действует 30 минут.
- Одновременные запросы используют один запрос обновления токена.
- Плагин преобразует `tools` в `functions` и передаёт один вызов функции из сообщения.
- Плагин загружает изображения Base64 через `/files`, затем передаёт их идентификаторы в `attachments`.
- Плагин преобразует параметры `reasoning_effort` и `thinking` в системные инструкции. Подробнее: [конфигурация](docs/CONFIGURATION.md).
- При размере отдельной текстовой части сообщения больше 400 КБ плагин выводит предупреждение. Он не уменьшает эту часть автоматически.

Идентификаторы моделей зависят от аккаунта; используйте список из `GET /v1/models`.
Проверка на личном аккаунте вернула `GigaChat-2`, `GigaChat-2-Pro`, `GigaChat-2-Max`, `GigaChat-3-Lightning`, `GigaChat-3-Pro` и `GigaChat-3-Ultra`.
Плагин заменяет `GigaChat-2-Lite` на `GigaChat-2`.

Лимиты контекста, ответа и поддержку изображений задавайте по [примеру конфигурации](docs/CONFIGURATION.md).

## Сертификаты

Проверка TLS включена по умолчанию.
Плагин читает CA-бандл по заданному пути. Если файла нет, он использует встроенные сертификаты Минцифры.
Сертификаты Russian Trusted Root CA и Sub CA можно скачать на странице [https://www.gosuslugi.ru/landing/crt](https://www.gosuslugi.ru/landing/crt).

Если нужен другой бандл, задайте абсолютный путь в `options.caBundle` или `GIGACHAT_CA_BUNDLE_FILE`.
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

## Документация

- [Конфигурация](docs/CONFIGURATION.md): параметры провайдера, модели, ключи, сертификаты и рассуждения.
- [Ошибки](docs/TROUBLESHOOTING.md): причины и действия для проверки.
- [Архитектура](docs/ARCHITECTURE.md): модули, запросы, инструменты и сборка.

## Лицензия и статус проекта

Лицензия: [MIT](LICENSE).

Этот форк добавляет поддержку OpenCode V2 и локальный прокси для актуальных версий OpenCode.
Исходный проект создан как исследовательский прототип; для связи по исправлениям в оригинале используйте Telegram из [профиля автора](https://github.com/Overman775).

При работе над преобразованием запросов и вызовами функций автор использовал решения из [ai-forever/gigachat](https://github.com/ai-forever/gigachat).
Проект независим от Сбербанка и команды GigaChat.
«GigaChat», «GigaCode» и «Сбер» зарегистрированы как товарные знаки ПАО Сбербанк.
