import readline from "readline";

/**
 * Обработчик пользовательского ввода в raw mode
 */
export class InputHandler {
  constructor(sessionManager, ptyManager, agent) {
    this.sessionManager = sessionManager;
    this.ptyManager = ptyManager;
    this.agent = agent;
    this.inputBuffer = '';
    this.isProcessingAI = false;
  }

  /**
   * Инициализация обработчика ввода
   */
  initialize() {
    process.stdin.setRawMode(true);
    process.stdin.setEncoding('utf8');
    
    process.stdin.on('data', async (key) => {
      await this.handleInput(key);
    });
  }

  /**
   * Обработка одного символа ввода
   */
  async handleInput(key) {
    // Если обрабатываем AI команду, игнорируем ввод
    if (this.isProcessingAI) {
      return;
    }

    // Ctrl+C
    if (key === '\u0003') {
      this.handleCtrlC();
      return;
    }

    // Enter
    if (key === '\r' || key === '\n') {
      await this.handleEnter();
      return;
    }

    // Backspace
    if (key === '\u007f' || key === '\b') {
      this.handleBackspace();
      return;
    }

    // Обычные символы
    this.inputBuffer += key;
    this.ptyManager.write(key);
  }

  /**
   * Обработка Ctrl+C
   */
  handleCtrlC() {
    if (this.sessionManager.getActive().type === "host") {
      console.log("\n👋 Завершение работы...");
      process.exit(0);
    } else {
      // Передаём Ctrl+C в PTY
      this.ptyManager.write('\u0003');
    }
  }

  /**
   * Обработка Enter
   */
  async handleEnter() {
    const line = this.inputBuffer.trim();
    this.inputBuffer = '';

    // Выход
    if (line === "exit" && this.sessionManager.getActive().type === "host") {
      console.log("\n👋 Завершение работы...");
      this.ptyManager.kill();
      process.exit(0);
      return;
    }

    // AI режим
    if (line.startsWith("#@")) {
      await this.handleAICommand(line);
      return;
    }

    // Прямое выполнение - передаём в PTY только Enter
    this.ptyManager.write('\r');
  }

  /**
   * Обработка AI команды
   */
  async handleAICommand(line) {
    this.isProcessingAI = true;
    const userMessage = line.substring(2).trim();
    
    // Перевод строки после ввода
    process.stdout.write('\n');
    
    try {
      await this.agent.processUserMessage(userMessage, (question) => 
        this.promptUser(question)
      );
    } catch (error) {
      console.error("\n❌ Ошибка:", error.message);
    }
    
    // Возвращаем терминальное приглашение после завершения AI
    this.ptyManager.write('\r');
    
    this.isProcessingAI = false;
  }

  /**
   * Обработка Backspace
   */
  handleBackspace() {
    if (this.inputBuffer.length > 0) {
      this.inputBuffer = this.inputBuffer.slice(0, -1);
    }
    // Передаём в PTY для отображения
    this.ptyManager.write('\u007f');
  }

  /**
   * Запрос подтверждения у пользователя
   */
  promptUser(question) {
    // Для вопросов создаём временный интерфейс с выводом
    // Временно выходим из raw mode
    process.stdin.setRawMode(false);
    
    return new Promise(resolve => {
      const tempRl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
      });
      tempRl.question(question, answer => {
        tempRl.close();
        // Возвращаемся в raw mode
        process.stdin.setRawMode(true);
        resolve(answer.trim().toLowerCase());
      });
    });
  }
}
