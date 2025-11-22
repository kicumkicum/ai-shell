import { log } from "../logger.js";
import { ANSICleaner } from "./ansi-cleaner.js";
import { ErrorAnalyzer } from "./error-analyzer.js";

/**
 * Обработчик подключений (SSH/Docker)
 */
export class ConnectionHandler {
  /**
   * Ожидает подключения и определяет статус
   * @param {Object} options - Параметры подключения
   * @param {PTYManager} options.ptyManager - Менеджер PTY
   * @param {SessionManager} options.sessionManager - Менеджер сессий
   * @param {string} options.command - Команда для выполнения
   * @param {string} options.type - Тип подключения ('ssh' | 'docker')
   * @param {string} options.target - Целевой хост/контейнер
   * @param {Function} options.onSuccess - Callback при успехе
   * @param {Function} options.onError - Callback при ошибке
   * @param {number} options.maxAttempts - Максимальное количество попыток (по умолчанию 20)
   * @param {number} options.interval - Интервал между попытками в мс (по умолчанию 500)
   * @returns {Promise<Object>} - Результат подключения
   */
  static async waitForConnection({
    ptyManager,
    sessionManager,
    command,
    type,
    target,
    onSuccess,
    onError,
    maxAttempts = 20,
    interval = 500
  }) {
    // Отправляем команду
    ptyManager.term.write(`${command}\r`);
    
    let attempts = 0;
    let recentOutput = '';
    
    while (attempts < maxAttempts) {
      await new Promise(resolve => setTimeout(resolve, interval));
      attempts++;
      
      // Получаем последний вывод из буфера
      const session = sessionManager.getActive();
      recentOutput = session.outputBuffer.getLast(2000);
      
      // Очищаем от ANSI для проверки
      const cleanOutput = ANSICleaner.clean(recentOutput);
      const lastLine = ANSICleaner.getLastLine(cleanOutput);
      
      log(`${type.toUpperCase()} CONNECTION CHECK`, { 
        attempt: attempts, 
        lastLine: lastLine,
        fullCleanOutput: cleanOutput,
        fullRawOutput: recentOutput
      });
      
      // Проверяем ошибки
      const hasError = type === 'ssh' 
        ? ErrorAnalyzer.hasSSHError(cleanOutput)
        : ErrorAnalyzer.hasDockerError(cleanOutput);
      
      if (hasError) {
        const error = ErrorAnalyzer.analyze(recentOutput, type === 'ssh' ? 255 : 1, command);
        return onError(error, recentOutput);
      }
      
      // Проверяем успешное подключение
      const hasRemotePrompt = this.checkRemotePrompt(lastLine, type);
      
      if (hasRemotePrompt) {
        // Обновляем контекст на основе приглашения терминала
        const updated = sessionManager.updateFromTerminalOutput(recentOutput);
        
        log(`${type.toUpperCase()} CONTEXT UPDATE`, {
          updated,
          currentType: sessionManager.getActive().type,
          currentMetadata: sessionManager.getActive().metadata
        });
        
        return onSuccess(recentOutput);
      }
    }
    
    // Таймаут
    return onError(
      `Не удалось определить статус ${type === 'ssh' ? 'SSH' : 'Docker'} подключения - превышено время ожидания`,
      recentOutput
    );
  }

  /**
   * Проверяет наличие удаленного приглашения в строке
   */
  static checkRemotePrompt(lastLine, type) {
    // Ищем приглашение с user@host ТОЛЬКО в последней строке
    const hasPrompt = /@[\w\-\.]+[:#~]/.test(lastLine) && 
                     !lastLine.includes('AI_SHELL') &&
                     !lastLine.includes('akioo@oleg-laptop');
    
    return hasPrompt;
  }
}
