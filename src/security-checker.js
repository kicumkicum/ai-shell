/**
 * Проверка безопасности команд
 */
export class SecurityChecker {
  constructor(config) {
    this.config = config;
  }

  async check(command, session) {
    const cmd = command.trim();

    // Проверка на заблокированные команды
    for (const blocked of this.config.blocked) {
      if (cmd.includes(blocked)) {
        return { allowed: false, reason: "Команда в чёрном списке" };
      }
    }

    // Проверка на опасные команды
    for (const dangerous of this.config.requireConfirmation) {
      if (cmd.includes(dangerous)) {
        return { allowed: "confirm", reason: "Потенциально опасная команда" };
      }
    }

    // В зависимости от режима безопасности
    if (this.config.mode === "strict" && session.type === "host") {
      // В strict режиме на хосте разрешены только безопасные команды
      const safeCommands = ["ls", "cat", "pwd", "echo", "grep", "find", "head", "tail"];
      const firstWord = cmd.split(/\s+/)[0];
      if (!safeCommands.includes(firstWord)) {
        return { allowed: "confirm", reason: "Команда требует подтверждения в strict режиме" };
      }
    }

    return { allowed: true };
  }
}
