import pty from "node-pty";
import { log } from "./logger.js";

/**
 * Управление псевдотерминалом (PTY)
 */
export class PTYManager {
  constructor(sessionManager, config) {
    this.sessionManager = sessionManager;
    this.config = config;
    this.term = null;
    this.captureMode = false;
    this.activeCaptureHandler = null;
    this.initializePTY();
  }

  initializePTY() {
    const shell = process.env.SHELL || "bash";
    const session = this.sessionManager.getActive();

    this.term = pty.spawn(shell, [], {
      name: "xterm-color",
      cols: this.config.terminal.cols,
      rows: this.config.terminal.rows,
      cwd: session.cwd,
      env: session.env,
    });

    // Единый обработчик вывода с проверкой режима
    this.term.onData(data => {
      const currentSession = this.sessionManager.getActive();
      
      log(`PTY DATA (captureMode=${this.captureMode}, hasHandler=${!!this.activeCaptureHandler})`, {
        length: data.length,
        fullData: data  // Логируем полный вывод
      });
      
      // Если в режиме захвата и есть активный обработчик - вызываем его
      if (this.captureMode && this.activeCaptureHandler) {
        log("CALLING activeCaptureHandler");
        this.activeCaptureHandler(data);
      }
      
      // ВСЕГДА выводим в stdout, чтобы пользователь видел команды и их вывод
      log(`Writing to stdout`);
      process.stdout.write(data);
      
      currentSession.outputBuffer.append(data);
    });

    // Устанавливаем кастомный PS1 с синей подписью AI_SHELL
    // Используем setTimeout чтобы дать PTY время инициализироваться
    setTimeout(() => {
      // Отправляем команду и сразу очищаем экран
      const ps1Command = 'export PS1="\\[\\033[1;34m\\]AI_SHELL\\[\\033[0m\\] \\[\\033[1;32m\\]\\u@\\h\\[\\033[0m\\]:\\[\\033[1;34m\\]\\w\\[\\033[0m\\]\\$ "; clear\r';
      this.term.write(ps1Command);
    }, 100);
  }

  async execute(command) {
    log(`>>> EXECUTE START: ${command}`);
    
    return new Promise((resolve) => {
      let output = "";
      const startTime = Date.now();
      let timeoutHandle = null;
      let finalized = false;
      let dataChunks = [];
      
      const finalize = () => {
        if (finalized) {
          log("FINALIZE: Already finalized, skipping");
          return;
        }
        finalized = true;
        
        log(">>> FINALIZE CALLED", {
          outputLength: output.length,
          dataChunksCount: dataChunks.length
        });
        
        if (timeoutHandle) {
          clearTimeout(timeoutHandle);
        }
        
        // Выключаем режим захвата
        this.captureMode = false;
        this.activeCaptureHandler = null;
        
        // Извлекаем exit code из вывода
        const exitCodeMatch = output.match(/__AI_EXIT_CODE__:(\d+)/);
        const exitCode = exitCodeMatch ? parseInt(exitCodeMatch[1], 10) : -1;
        
        log("EXIT CODE EXTRACTED", { exitCode, matched: !!exitCodeMatch });
        
        // Анализируем вывод на наличие ошибок
        const hasError = this.detectErrors(output, exitCode);
        const executionTime = Date.now() - startTime;
        
        log(">>> FINALIZE RESULT", {
          hasError,
          exitCode,
          executionTime,
          outputLength: output.length,
          fullOutput: output  // Логируем полный output
        });
        
        resolve({ 
          output: output, 
          exitCode,
          hasError,
          executionTime
        });
      };
      
      // Включаем режим захвата для получения exit code
      this.captureMode = true;
      log("CAPTURE MODE: Enabled");
      
      // Устанавливаем обработчик для захвата данных
      this.activeCaptureHandler = (data) => {
        dataChunks.push(data);
        output += data;
        
        log(`DATA CHUNK #${dataChunks.length}`, { 
          chunkLength: data.length,
          totalLength: output.length,
          fullChunk: data  // Логируем полный chunk
        });
        
        // Проверяем, получили ли маркер завершения с exit code
        if (/__AI_EXIT_CODE__:\d+/.test(output)) {
          log("EXIT_CODE MARKER FOUND! Scheduling finalize in 100ms");
          // Даём немного времени для получения всего вывода
          setTimeout(finalize, 100);
        }
      };
      
      log("CAPTURE HANDLER: Set");
      
      // Команда выполняется видимо в терминале
      // После команды выводим специальный маркер с exit code
      const fullCommand = command + "; echo \"__AI_EXIT_CODE__:$?\"";
      log("SENDING COMMAND", { fullCommand });
      this.term.write(fullCommand + "\r");

      // Таймаут как fallback
      timeoutHandle = setTimeout(() => {
        log("TIMEOUT REACHED! Forcing finalize");
        finalize();
      }, this.config.terminal.commandTimeout);
    });
  }

  detectErrors(output, exitCode) {
    // Проверяем exit code
    if (exitCode !== 0 && exitCode !== -1) {
      return true;
    }

    // Проверяем типичные сообщения об ошибках
    const errorPatterns = [
      /error:/i,
      /failed/i,
      /cannot/i,
      /permission denied/i,
      /no such file or directory/i,
      /command not found/i,
      /connection refused/i,
      /no route to host/i,
      /timeout/i,
      /unable to/i,
      /fatal:/i,
    ];

    return errorPatterns.some(pattern => pattern.test(output));
  }

  write(data) {
    this.term.write(data);
  }

  kill() {
    if (this.term) {
      this.term.kill();
    }
  }
}
