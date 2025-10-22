import fs from "fs";

const LOG_FILE = "ai-shell-debug.log";

/**
 * Логирование в файл
 */
export function log(message, data = null) {
  const timestamp = new Date().toISOString();
  let logMessage = `[${timestamp}] ${message}`;
  if (data !== null) {
    logMessage += `\nDATA: ${JSON.stringify(data, null, 2)}`;
  }
  logMessage += "\n" + "=".repeat(80) + "\n";
  fs.appendFileSync(LOG_FILE, logMessage);
}

/**
 * Инициализация лог-файла
 */
export function initLogger() {
  fs.writeFileSync(LOG_FILE, `=== AI Shell Debug Log Started at ${new Date().toISOString()} ===\n\n`);
}

export { LOG_FILE };
