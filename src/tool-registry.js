import path from "path";
import { log } from "./logger.js";

/**
 * Реестр инструментов для LLM (Tool-based approach)
 */
export class ToolRegistry {
  constructor(sessionManager, ptyManager, securityChecker) {
    this.sessionManager = sessionManager;
    this.ptyManager = ptyManager;
    this.securityChecker = securityChecker;
    this.tools = this.initializeTools();
  }

  initializeTools() {
    return [
      {
        name: "execute_command",
        description: "Выполнить команду в текущей сессии (host/ssh/docker)",
        parameters: {
          type: "object",
          properties: {
            command: {
              type: "string",
              description: "Команда для выполнения (например: 'ls -la', 'cat file.txt')"
            },
            reasoning: {
              type: "string",
              description: "Объяснение, зачем выполняется эта команда"
            }
          },
          required: ["command", "reasoning"]
        },
        handler: async (params) => await this.executeCommand(params)
      },
      {
        name: "change_directory",
        description: "Сменить текущую рабочую директорию",
        parameters: {
          type: "object",
          properties: {
            path: {
              type: "string",
              description: "Путь к директории (абсолютный или относительный)"
            }
          },
          required: ["path"]
        },
        handler: async (params) => await this.changeDirectory(params)
      },
      {
        name: "connect_ssh",
        description: "Подключиться к удалённому серверу через SSH",
        parameters: {
          type: "object",
          properties: {
            host: {
              type: "string",
              description: "Хост для подключения (например: 'user@example.com' или 'example.com')"
            }
          },
          required: ["host"]
        },
        handler: async (params) => await this.connectSSH(params)
      },
      {
        name: "enter_docker",
        description: "Войти в Docker контейнер",
        parameters: {
          type: "object",
          properties: {
            container: {
              type: "string",
              description: "Имя или ID Docker контейнера"
            },
            shell: {
              type: "string",
              description: "Shell для использования (по умолчанию: /bin/bash)",
              default: "/bin/bash"
            }
          },
          required: ["container"]
        },
        handler: async (params) => await this.enterDocker(params)
      },
      {
        name: "exit_session",
        description: "Выйти из текущей SSH или Docker сессии (вернуться на host)",
        parameters: {
          type: "object",
          properties: {}
        },
        handler: async (params) => await this.exitSession(params)
      },
      {
        name: "get_context",
        description: "Получить информацию о текущей сессии и окружении",
        parameters: {
          type: "object",
          properties: {}
        },
        handler: async (params) => await this.getContext(params)
      }
    ];
  }

  getToolDefinitions() {
    return this.tools.map(t => ({
      type: "function",
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters
      }
    }));
  }

  async executeTool(name, params) {
    const tool = this.tools.find(t => t.name === name);
    if (!tool) {
      throw new Error(`Tool not found: ${name}`);
    }
    return await tool.handler(params);
  }

  // Реализация инструментов
  async executeCommand({ command, reasoning }) {
    log(`=== TOOL: executeCommand ===`, { command, reasoning });
    
    // Выводим рассуждение агента как комментарий в терминал
    this.ptyManager.write(`# 💭 ${reasoning}\r`);
    
    const session = this.sessionManager.getActive();
    const permission = await this.securityChecker.check(command, session);

    if (!permission.allowed) {
      log("PERMISSION DENIED", permission);
      this.ptyManager.write(`# ❌ Команда заблокирована: ${permission.reason}\r`);
      return { 
        success: false, 
        error: `Команда заблокирована: ${permission.reason}` 
      };
    }

    log("CALLING ptyManager.execute()");
    const result = await this.ptyManager.execute(command);
    log("RESULT FROM ptyManager.execute()", result);
    
    // Обновляем контекст сессии на основе вывода команды
    const contextUpdated = this.sessionManager.updateFromTerminalOutput(result.output);
    
    log("CONTEXT UPDATE AFTER COMMAND", {
      updated: contextUpdated,
      type: this.sessionManager.getActive().type,
      metadata: this.sessionManager.getActive().metadata,
      cwd: this.sessionManager.getActive().cwd,
      contextInfo: this.sessionManager.getContextInfo(),
      commandOutput: result.output  // Полный вывод команды
    });
    
    // Определяем успешность выполнения
    const success = !result.hasError && result.exitCode === 0;
    
    // Формируем детальный ответ с АКТУАЛЬНЫМ контекстом
    const response = {
      success,
      output: result.output,
      exitCode: result.exitCode,
      executionTime: result.executionTime,
      currentContext: this.sessionManager.getContextInfo() // Добавляем актуальный контекст
    };

    log("RESPONSE TO LLM", response);

    // Если есть ошибка, добавляем информацию как комментарий
    if (!success) {
      response.error = this.analyzeError(result.output, result.exitCode, command);
      this.ptyManager.write(`# ❌ Ошибка выполнения (код ${result.exitCode}): ${response.error}\r`);
      log("ERROR ANALYZED", { error: response.error });
    }
    
    return response;
  }

  analyzeError(output, exitCode, command) {
    // SSH ошибки
    if (output.includes('No route to host')) {
      return 'SSH: Хост недоступен (No route to host). Проверьте IP-адрес и сетевое подключение.';
    }
    if (output.includes('Connection refused')) {
      return 'SSH: Соединение отклонено. SSH сервер может быть не запущен на целевом хосте.';
    }
    if (output.includes('Connection timed out')) {
      return 'SSH: Превышено время ожидания соединения. Хост может быть недоступен или заблокирован файрволом.';
    }
    if (output.includes('Permission denied')) {
      return 'SSH: Доступ запрещён. Проверьте учётные данные или ключи SSH.';
    }

    // Файловые ошибки
    if (output.includes('No such file or directory')) {
      return 'Файл или директория не найдены.';
    }
    if (output.includes('Permission denied') && !command.startsWith('ssh')) {
      return 'Недостаточно прав для выполнения операции.';
    }

    // Команды
    if (output.includes('command not found')) {
      const cmdName = command.split(/\s+/)[0];
      return `Команда "${cmdName}" не найдена. Возможно, она не установлена.`;
    }

    // Docker ошибки
    if (output.includes('No such container')) {
      return 'Docker контейнер не найден.';
    }

    // Общая ошибка с exit code
    if (exitCode !== 0 && exitCode !== -1) {
      return `Команда завершилась с кодом ошибки ${exitCode}.`;
    }

    return 'Произошла ошибка при выполнении команды.';
  }

  async changeDirectory({ path: targetPath }) {
    const session = this.sessionManager.getActive();
    const newPath = path.isAbsolute(targetPath) 
      ? targetPath 
      : path.join(session.cwd, targetPath);
    
    session.cwd = newPath;
    this.ptyManager.write(`# 📁 Директория изменена: ${newPath}\r`);
    
    return { success: true, cwd: newPath };
  }

  async connectSSH({ host }) {
    this.ptyManager.write(`# 🔐 Подключение к SSH: ${host}\r`);
    
    // SSH - это интерактивная команда, нужен специальный подход
    // Просто отправляем команду и ждем приглашение или ошибку
    this.ptyManager.term.write(`ssh ${host}\r`);
    
    // Ждем появления приглашения или ошибки (до 10 секунд)
    const maxAttempts = 20; // 20 * 500ms = 10 секунд
    let attempts = 0;
    let recentOutput = '';
    
    while (attempts < maxAttempts) {
      await new Promise(resolve => setTimeout(resolve, 500));
      attempts++;
      
      // Получаем последний вывод из буфера
      const session = this.sessionManager.getActive();
      recentOutput = session.outputBuffer.getLast(2000);
      
      // Очищаем от ANSI для проверки
      let cleanOutput = recentOutput.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');
      // Удаляем также OSC последовательности (заголовки окон)
      cleanOutput = cleanOutput.replace(/\x1b\][^\x07]*\x07/g, '');
      // Удаляем control sequences
      cleanOutput = cleanOutput.replace(/\x1b[^\x1b]*?[a-zA-Z]/g, '');
      
      // Берем только ПОСЛЕДНЮЮ строку для проверки приглашения
      const lines = cleanOutput.split(/\r?\n/).filter(l => l.trim().length > 0);
      const lastLine = lines[lines.length - 1] || '';
      
      log('SSH CONNECTION CHECK', { 
        attempt: attempts, 
        lastLine: lastLine,
        totalLines: lines.length,
        fullCleanOutput: cleanOutput,  // Полный очищенный вывод
        fullRawOutput: recentOutput    // Полный сырой вывод
      });
      
      // Проверяем признаки успешного подключения - приглашение user@host
      // Ищем ТОЛЬКО в последней строке, исключая локальные приглашения
      const hasRemotePrompt = /@[\w\-\.]+[:#~]/.test(lastLine) && 
                              !lastLine.includes('AI_SHELL') &&
                              !lastLine.includes('akioo@oleg-laptop');
      
      // Проверяем ошибки SSH во всем выводе
      const hasSSHError = /connection refused|no route to host|timeout|permission denied|host key verification failed/i.test(cleanOutput);
      
      log('SSH PROMPT CHECK', { 
        hasRemotePrompt, 
        hasSSHError
      });
      
      if (hasSSHError) {
        // SSH ошибка обнаружена
        const error = this.analyzeError(recentOutput, 255, `ssh ${host}`);
        this.ptyManager.write(`# ❌ Ошибка подключения: ${error}\r`);
        
        return { 
          success: false, 
          error,
          exitCode: 255,
          output: recentOutput
        };
      }
      
      if (hasRemotePrompt) {
        // Успешное подключение обнаружено!
        // Обновляем контекст на основе приглашения терминала
        // ВАЖНО: сначала обновляем из вывода, потом при необходимости создаем сессию
        const updated = this.sessionManager.updateFromTerminalOutput(recentOutput);
        
        log('SSH CONTEXT UPDATE', {
          updated,
          currentType: this.sessionManager.getActive().type,
          currentMetadata: this.sessionManager.getActive().metadata
        });
        
        // Если автоопределение не сработало, создаём SSH сессию вручную
        if (this.sessionManager.getActive().type === 'host') {
          this.sessionManager.enterSSH(host);
        }
        
        const currentContext = this.sessionManager.getContextInfo();
        this.ptyManager.write(`# ✅ Подключено: ${currentContext}\r`);
        
        return { 
          success: true, 
          message: `Успешно подключено`,
          currentContext: currentContext,
          output: recentOutput
        };
      }
    }
    
    // Таймаут - не смогли определить статус
    this.ptyManager.write(`# ⚠️ Подключение к ${host} - статус неизвестен (timeout)\r`);
    return { 
      success: false, 
      error: 'Не удалось определить статус SSH подключения - превышено время ожидания',
      exitCode: -1,
      output: recentOutput
    };
  }

  async enterDocker({ container, shell = "/bin/bash" }) {
    this.ptyManager.write(`# 🐳 Вход в Docker контейнер: ${container}\r`);
    
    // Docker exec - тоже интерактивная команда
    this.ptyManager.term.write(`docker exec -it ${container} ${shell}\r`);
    
    // Ждем появления приглашения или ошибки (до 10 секунд)
    const maxAttempts = 20;
    let attempts = 0;
    let recentOutput = '';
    
    while (attempts < maxAttempts) {
      await new Promise(resolve => setTimeout(resolve, 500));
      attempts++;
      
      // Получаем последний вывод из буфера
      const session = this.sessionManager.getActive();
      recentOutput = session.outputBuffer.getLast(2000);
      
      // Очищаем от ANSI для проверки
      let cleanOutput = recentOutput.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');
      // Удаляем также OSC последовательности (заголовки окон)
      cleanOutput = cleanOutput.replace(/\x1b\][^\x07]*\x07/g, '');
      // Удаляем control sequences
      cleanOutput = cleanOutput.replace(/\x1b[^\x1b]*?[a-zA-Z]/g, '');
      
      // Берем только ПОСЛЕДНЮЮ строку для проверки приглашения
      const lines = cleanOutput.split(/\r?\n/).filter(l => l.trim().length > 0);
      const lastLine = lines[lines.length - 1] || '';
      
      log('DOCKER ENTER CHECK', { 
        attempt: attempts, 
        lastLine: lastLine,
        totalLines: lines.length,
        fullCleanOutput: cleanOutput,  // Полный очищенный вывод
        fullRawOutput: recentOutput    // Полный сырой вывод
      });
      
      // Проверяем признаки успешного входа в контейнер
      // Ищем приглашение с user@host ТОЛЬКО в последней строке
      const hasContainerPrompt = /@[\w\-]+[:#/]/.test(lastLine) && 
                                 !lastLine.includes('AI_SHELL') &&
                                 !lastLine.includes('akioo@oleg-laptop');
      
      const hasDockerError = /no such container|cannot connect|error response from daemon/i.test(cleanOutput);
      
      log('DOCKER PROMPT CHECK', { 
        hasContainerPrompt, 
        hasDockerError
      });
      
      if (hasDockerError) {
        // Docker ошибка
        const error = this.analyzeError(recentOutput, 1, `docker exec -it ${container} ${shell}`);
        this.ptyManager.write(`# ❌ Ошибка входа в контейнер: ${error}\r`);
        
        return { 
          success: false, 
          error,
          exitCode: 1,
          output: recentOutput
        };
      }
      
      if (hasContainerPrompt) {
        // Успешный вход
        // Обновляем контекст на основе приглашения терминала
        // ВАЖНО: сначала обновляем из вывода, потом при необходимости создаем сессию
        const updated = this.sessionManager.updateFromTerminalOutput(recentOutput);
        
        log('DOCKER CONTEXT UPDATE', {
          updated,
          currentType: this.sessionManager.getActive().type,
          currentMetadata: this.sessionManager.getActive().metadata
        });
        
        // Если автоопределение не сработало, создаём Docker сессию вручную
        if (this.sessionManager.getActive().type !== 'docker') {
          this.sessionManager.enterDocker(container);
        }
        
        const currentContext = this.sessionManager.getContextInfo();
        this.ptyManager.write(`# ✅ Вошли в контейнер: ${currentContext}\r`);
        
        return { 
          success: true, 
          message: `Успешно вошли в контейнер ${container}`,
          currentContext: currentContext,
          output: recentOutput
        };
      }
    }
    
    // Таймаут
    this.ptyManager.write(`# ⚠️ Вход в контейнер ${container} - статус неизвестен (timeout)\r`);
    return { 
      success: false, 
      error: 'Не удалось определить статус входа в Docker контейнер - превышено время ожидания',
      exitCode: -1,
      output: recentOutput
    };
  }

  async exitSession() {
    const wasInSession = this.sessionManager.exitCurrent();
    
    if (wasInSession) {
      this.ptyManager.write(`# ↩️  Выход из сессии\r`);
      const result = await this.ptyManager.execute("exit");
      
      // Обновляем контекст после выхода
      this.sessionManager.updateFromTerminalOutput(result.output);
      
      const currentContext = this.sessionManager.getContextInfo();
      this.ptyManager.write(`# ✅ Вернулись: ${currentContext}\r`);
      
      return { 
        success: true, 
        message: "Вышли из сессии",
        currentContext: currentContext
      };
    }
    
    this.ptyManager.write(`# ⚠️  Уже на host системе\r`);
    return { 
      success: false, 
      message: "Уже на host системе",
      currentContext: this.sessionManager.getContextInfo()
    };
  }

  async getContext() {
    const session = this.sessionManager.getActive();
    return {
      success: true,
      context: {
        type: session.type,
        cwd: session.cwd,
        info: this.sessionManager.getContextInfo(),
        recentOutput: session.outputBuffer.getLast(500)
      }
    };
  }
}
