/**
 * Анализатор ошибок из вывода команд
 */
export class ErrorAnalyzer {
  /**
   * Анализирует вывод команды и определяет тип ошибки
   * @param {string} output - Вывод команды
   * @param {number} exitCode - Код возврата
   * @param {string} command - Выполненная команда
   * @returns {string} - Описание ошибки
   */
  static analyze(output, exitCode, command) {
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
    if (output.includes('Permission denied') && command.startsWith('ssh')) {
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

  /**
   * Проверяет наличие ошибок в выводе
   * @param {string} output - Вывод команды
   * @param {number} exitCode - Код возврата
   * @returns {boolean} - true если есть ошибка
   */
  static hasError(output, exitCode) {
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

  /**
   * Проверяет наличие SSH ошибок в выводе
   * @param {string} output - Вывод команды
   * @returns {boolean} - true если есть SSH ошибка
   */
  static hasSSHError(output) {
    return /connection refused|no route to host|timeout|permission denied|host key verification failed/i.test(output);
  }

  /**
   * Проверяет наличие Docker ошибок в выводе
   * @param {string} output - Вывод команды
   * @returns {boolean} - true если есть Docker ошибка
   */
  static hasDockerError(output) {
    return /no such container|cannot connect|error response from daemon/i.test(output);
  }
}
