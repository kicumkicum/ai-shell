import { Spinner } from "./spinner.js";
import { SecurityChecker } from "./security-checker.js";
import { getSystemPrompt } from "./prompts/system-prompt.js";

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
        content: getSystemPrompt(this.sessionManager.getContextInfo())
      }
    ];
  }

  updateContext() {
    this.chatHistory[0].content = getSystemPrompt(this.sessionManager.getContextInfo());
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
