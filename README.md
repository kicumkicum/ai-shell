# 🤖 AI Shell - Интеллектуальный терминал с ИИ

Продвинутый интерактивный терминал на Node.js с интеграцией **GPT-4o-mini** для выполнения команд через естественный язык.

## ✨ Основные возможности

- 🧠 **AI-ассистент** - выполнение задач на естественном языке
- 🔐 **Поддержка SSH** - подключение к удалённым серверам
- 🐳 **Docker интеграция** - работа с контейнерами
- 🛡️ **Система безопасности** - контроль опасных команд
- 📝 **Детальное логирование** - отладка и мониторинг
- 🎨 **Кастомный промпт** - красивый интерфейс

## 🚀 Быстрый старт

### Установка

```bash
# Установка зависимостей
npm install

# Настройка переменных окружения
cp .env.example .env.local
```

Отредактируйте `.env.local` и добавьте ваш OpenAI API ключ:
```
OPENAI_API_KEY=your_openai_api_key_here
```

### Запуск

```bash
node index.js
```

## 📖 Использование

### Обычные команды
Вводите команды как в обычном терминале:
```bash
ls -la
cd /var/log
cat nginx.log
docker ps
```

### AI команды (префикс `#@`)
Общайтесь с ИИ на естественном языке:
```bash
#@ покажи содержимое /var/log
#@ найди все файлы Python в домашней директории
#@ подключись к серверу 192.168.1.100 и проверь загрузку CPU
#@ зайди в контейнер nginx и посмотри конфиг
```

## 🏗️ Архитектура

Проект разделён на модули в директории `src/`:

```
src/
├── logger.js              # Логирование
├── config.js              # Конфигурация
├── spinner.js             # Анимация
├── output-buffer.js       # Буфер вывода
├── session-manager.js     # Управление сессиями
├── security-checker.js    # Безопасность
├── pty-manager.js         # Псевдотерминал
├── tool-registry.js       # Инструменты для LLM
└── llm-agent.js           # AI агент
```

Подробности: [src/README.md](src/README.md)

## ⚙️ Конфигурация

Настройки в `src/config.js`:

```javascript
export const CONFIG = {
  security: {
    mode: "permissive",  // "strict" | "moderate" | "permissive"
    requireConfirmation: ["rm -rf", "shutdown", ...],
    blocked: []
  },
  llm: {
    model: "gpt-4o-mini",
    temperature: 0.7,
    maxIterations: 15
  },
  terminal: {
    cols: 120,
    rows: 30,
    commandTimeout: 5000
  }
};
```

## 🛠️ Доступные инструменты для AI

- **execute_command** - выполнение команд
- **change_directory** - смена директории
- **connect_ssh** - SSH подключение
- **enter_docker** - вход в контейнер
- **exit_session** - выход из сессии
- **get_context** - информация об окружении

## 🔍 Отладка

Все события логируются в `ai-shell-debug.log`:

```bash
# Просмотр логов в реальном времени
tail -f ai-shell-debug.log

# Поиск конкретных событий
grep "EXECUTE START" ai-shell-debug.log
```

## 📋 Примеры сценариев

### Работа с файлами
```bash
#@ найди все большие файлы больше 100MB в текущей директории
#@ покажи последние 50 строк из всех логов в /var/log
#@ создай архив всех конфигов из /etc/nginx
```

### Работа с Docker
```bash
#@ покажи все запущенные контейнеры
#@ зайди в контейнер webapp и проверь процессы
#@ посмотри логи контейнера nginx за последний час
```

### SSH и удалённые серверы
```bash
#@ подключись к prod-server и проверь свободное место
#@ на сервере 10.0.0.5 найди процессы использующие порт 8080
#@ скопируй логи с удалённого сервера в локальную директорию
```

## 🎨 Интерфейс

Кастомный промпт:
```
AI_SHELL user@hostname:~/path$ 
```

Индикаторы процесса:
```
🤖 ⠋ Анализирую запрос...
💭 Reasoning message
⚡ Выполняю: command
✅ или ❌ Результат
💬 LLM: Response
```

## 🔒 Безопасность

### Режимы безопасности

**Permissive** (по умолчанию):
- Разрешены все команды
- Подтверждение для опасных операций

**Moderate**:
- Блокировка особо опасных команд
- Обязательное подтверждение для изменяющих команд

**Strict**:
- Только безопасные read-only команды на host
- Все остальные требуют подтверждения

### Опасные команды

Требуют подтверждения:
- `rm -rf`
- `shutdown`
- `reboot`
- `mkfs`
- `dd if=`

## 🐛 Устранение неполадок

### Команды не выполняются
Проверьте логи:
```bash
tail -100 ai-shell-debug.log | grep "ERROR\|TIMEOUT"
```

### AI не получает вывод команд
Проверьте режим захвата:
```bash
grep "captureMode" ai-shell-debug.log
```

### Проблемы с SSH/Docker
Убедитесь в доступности:
```bash
#@ проверь доступность хоста ping example.com
#@ проверь статус Docker демона
```

## 📦 Зависимости

- **openai** (6.5.0) - OpenAI API
- **node-pty** (1.0.0) - Псевдотерминал
- **dotenv** (^16.3.1) - Управление переменными окружения

## 🤝 Вклад в проект

1. Fork репозитория
2. Создайте feature branch
3. Commit изменения
4. Push в branch
5. Создайте Pull Request

## 📄 Лиценза

ISC

## 🔗 Полезные ссылки

- [OpenAI API Documentation](https://platform.openai.com/docs)
- [node-pty GitHub](https://github.com/microsoft/node-pty)
- [Function Calling Guide](https://platform.openai.com/docs/guides/function-calling)

---

**Создано с ❤️ используя GPT-4o-mini и Node.js**
