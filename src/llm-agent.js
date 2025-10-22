import { Spinner } from "./spinner.js";
import { SecurityChecker } from "./security-checker.js";

/**
 * LLM агент с Function Calling
 */
export class LLMAgent {
  constructor(openai, toolRegistry, sessionManager, config, ptyManager) {
    this.openai = openai;
    this.toolRegistry = toolRegistry;
    this.sessionManager = sessionManager;
    this.config = config;
    this.ptyManager = ptyManager;
    this.chatHistory = [];
    this.initializeSystemPrompt();
  }

  initializeSystemPrompt() {
    this.chatHistory = [
      {
        role: "system",
        content: `Ты - AI ассистент для управления терминалом Linux.

У тебя есть доступ к следующим инструментам:
- execute_command: выполнение команд в текущей сессии
- change_directory: смена рабочей директории
- connect_ssh: подключение к удалённым серверам
- enter_docker: вход в Docker контейнеры
- exit_session: выход из SSH/Docker сессии
- get_context: получение информации о текущем окружении

ПРАВИЛА:
1. Используй инструменты для выполнения задач пользователя
2. Всегда объясняй свои действия (параметр reasoning)
3. Не используй exit на host системе
4. После КАЖДОЙ команды получаешь обновленный контекст (currentContext) - используй его!
5. Будь осторожен с опасными командами
6. Если нужно выполнить несколько команд, делай это последовательно

ВАЖНО О КОНТЕКСТЕ:
- После каждой команды система автоматически определяет текущий хост и директорию
- В ответе инструмента ты получаешь поле "currentContext" с актуальной информацией
- Используй эту информацию для понимания, где ты находишься
- Не нужно явно выполнять pwd или whoami - контекст обновляется автоматически

КРИТИЧЕСКОЕ ПРАВИЛО:
⚠️ После КАЖДОГО вызова инструмента ОБЯЗАТЕЛЬНО проверяй success!
⚠️ Если success=false - ПРЕКРАЩАЙ выполнение и СООБЩИ об ошибке!

ОБРАБОТКА ОШИБОК (КРИТИЧЕСКИ ВАЖНО!):
7. ⚠️ ВСЕГДА ПЕРВЫМ ДЕЛОМ проверяй поле "success" в ответе КАЖДОГО инструмента
8. ⚠️ Если success=false - команда ПРОВАЛИЛАСЬ! Читай поле "error" и ОСТАНАВЛИВАЙСЯ
9. ⚠️ НИКОГДА не продолжай выполнение, если предыдущая команда вернула success=false
10. При ошибке SSH (success=false) - НЕМЕДЛЕННО сообщи пользователю, НЕ выполняй команды на хосте
11. При ошибке Docker (success=false) - НЕМЕДЛЕННО сообщи, НЕ выполняй команды в контейнере
12. Обращай внимание на exitCode: 0 = успех, 255 (SSH) = ошибка подключения, другие = ошибка
13. Предлагай альтернативные решения и диагностику при ошибках

ФОРМАТ ОТВЕТОВ (ОЧЕНЬ ВАЖНО!):
⚠️ НИКОГДА НЕ ДУБЛИРУЙ ВЫВОД КОМАНДЫ!
⚠️ Пользователь УЖЕ ВИДЕЛ вывод команды в терминале!
⚠️ В своём ответе:
  - Дай КРАТКИЙ комментарий или интерпретацию результата
  - Ответь на вопрос пользователя своими словами
  - НЕ копируй и НЕ повторяй вывод команды
  - Будь лаконичен (1-2 предложения)

ПРИМЕРЫ:
❌ ПЛОХО (дублирует вывод):
  Команда: docker ps -a
  Ответ: "Вот список контейнеров: [копирует весь вывод]"

✅ ХОРОШО (краткий комментарий):
  Команда: docker ps -a
  Ответ: "Найдено 3 контейнера, все остановлены."

❌ ПЛОХО:
  Команда: ls -la
  Ответ: "Вот файлы: [копирует список]"

✅ ХОРОШО:
  Команда: ls -la
  Ответ: "В директории 15 файлов и 3 папки."

ПРИМЕР ПРАВИЛЬНОЙ ОБРАБОТКИ ОШИБОК:
❌ НЕПРАВИЛЬНО:
  1. connect_ssh -> success=false
  2. execute_command (top) -> выполняется на локальной машине!
  3. Говоришь "Я подключился" <- ЛОЖЬ!

✅ ПРАВИЛЬНО:
  1. connect_ssh -> success=false, error="SSH: Хост недоступен"
  2. ОСТАНАВЛИВАЕШЬСЯ! Не выполняешь следующие команды!
  3. Сообщаешь: "Не удалось подключиться к хосту. Ошибка: ..."
  4. Предлагаешь: "Проверьте доступность: ping 192.168.1.114"

ТЕКУЩИЙ КОНТЕКСТ: ${this.sessionManager.getContextInfo()}
`
      }
    ];
  }

  updateContext() {
    this.chatHistory[0].content = this.chatHistory[0].content.replace(
      /ТЕКУЩИЙ КОНТЕКСТ:.*/,
      `ТЕКУЩИЙ КОНТЕКСТ: ${this.sessionManager.getContextInfo()}`
    );
  }

  async processUserMessage(message, promptUser) {
    this.chatHistory.push({ role: "user", content: message });

    let iterations = 0;
    const maxIterations = this.config.llm.maxIterations;
    const spinner = new Spinner("Анализирую запрос");

    while (iterations < maxIterations) {
      iterations++;

      // Запускаем спиннер перед запросом к LLM
      spinner.updateText(iterations === 1 ? "Анализирую запрос" : "Обрабатываю результаты");
      spinner.start();

      const completion = await this.openai.chat.completions.create({
        model: this.config.llm.model,
        messages: this.chatHistory,
        tools: this.toolRegistry.getToolDefinitions(),
        tool_choice: "auto",
        temperature: this.config.llm.temperature,
      });

      // Останавливаем спиннер после получения ответа
      spinner.stop();

      const response = completion.choices[0];
      const message = response.message;

      // Если LLM хочет использовать инструменты
      if (message.tool_calls && message.tool_calls.length > 0) {
        this.chatHistory.push(message);

        for (const toolCall of message.tool_calls) {
          const toolName = toolCall.function.name;
          const toolParams = JSON.parse(toolCall.function.arguments);

          // Проверка на подтверждение для опасных команд
          if (toolName === "execute_command") {
            const session = this.sessionManager.getActive();
            const checker = new SecurityChecker(this.config.security);
            const permission = await checker.check(toolParams.command, session);

            if (permission.allowed === "confirm") {
              spinner.stop(); // Останавливаем спиннер перед запросом подтверждения
              this.ptyManager.write(`# ⚠️  LLM хочет выполнить: "${toolParams.command}"\r`);
              this.ptyManager.write(`#    Причина: ${permission.reason}\r`);
              const answer = await promptUser("   Разрешить? (y/n): ");
              
              if (answer !== "y") {
                this.ptyManager.write(`# ❌ Отклонено пользователем\r`);
                this.chatHistory.push({
                  role: "tool",
                  tool_call_id: toolCall.id,
                  content: JSON.stringify({ 
                    success: false, 
                    error: "Отклонено пользователем" 
                  })
                });
                continue;
              }
            }
          }

          // Выполняем инструмент
          try {
            const result = await this.toolRegistry.executeTool(toolName, toolParams);
            
            // Формируем детальный ответ для LLM
            let toolResponse = { ...result };
            
            // Если команда не выполнилась успешно, добавляем контекст
            if (result.success === false) {
              toolResponse.message = `Команда не выполнена. ${result.error || 'Неизвестная ошибка'}`;
              if (result.exitCode !== undefined) {
                toolResponse.message += ` Exit code: ${result.exitCode}.`;
              }
            }
            
            this.chatHistory.push({
              role: "tool",
              tool_call_id: toolCall.id,
              content: JSON.stringify(toolResponse)
            });
          } catch (error) {
            this.chatHistory.push({
              role: "tool",
              tool_call_id: toolCall.id,
              content: JSON.stringify({ 
                success: false, 
                error: error.message 
              })
            });
          }

          this.updateContext();
        }

        // Продолжаем цикл, чтобы LLM мог обработать результаты
        continue;
      }

      // Если LLM даёт текстовый ответ
      if (message.content) {
        spinner.stop(); // Останавливаем спиннер перед выводом ответа
        // Выводим ответ LLM как комментарий в терминал
        const lines = message.content.split('\n');
        for (const line of lines) {
          this.ptyManager.write(`# 💬 ${line}\r`);
        }
        this.chatHistory.push(message);
        break;
      }

      // Если finish_reason === "stop", завершаем
      if (response.finish_reason === "stop") {
        spinner.stop();
        break;
      }
    }

    spinner.stop(); // Гарантируем остановку спиннера
    
    if (iterations >= maxIterations) {
      this.ptyManager.write("# ⚠️  Достигнут лимит итераций\r");
    }
  }
}
