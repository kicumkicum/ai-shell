/**
 * Конфигурация приложения
 */
export const CONFIG = {
  security: {
    mode: "permissive", // "strict" | "moderate" | "permissive"
    requireConfirmation: ["rm -rf", "shutdown", "reboot", "mkfs", "dd if="],
    blocked: [], // Полностью заблокированные команды
  },
  llm: {
    model: "gpt-4o-mini",
    temperature: 0.7,
    maxIterations: 15,
  },
  terminal: {
    cols: 120,
    rows: 30,
    commandTimeout: 5000, // мс
  }
};
