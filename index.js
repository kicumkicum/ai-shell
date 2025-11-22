import dotenv from "dotenv";
import OpenAI from "openai";
import { fileURLToPath } from 'url';
import path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env.local') });

// Модули
import { initLogger, log, LOG_FILE } from "./src/logger.js";
import { CONFIG } from "./src/config.js";
import { SessionManager } from "./src/session-manager.js";
import { SecurityChecker } from "./src/security-checker.js";
import { PTYManager } from "./src/pty-manager.js";
import { ToolRegistry } from "./src/tool-registry.js";
import { LLMAgent } from "./src/llm-agent.js";
import { InputHandler } from "./src/utils/input-handler.js";

// Инициализация
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

if (!openai.apiKey) {
  console.error("OpenAI API key not found. Please set the OPENAI_API_KEY environment variable.");
  process.exit(1);
}

// ============================================================================
// ГЛАВНАЯ ФУНКЦИЯ
// ============================================================================

async function main() {
  // Инициализация логгера
  initLogger();
  
  console.log("🚀 AI Shell - Advanced Version (Function Calling)");
  console.log("=================================================\n");

  const sessionManager = new SessionManager();
  const securityChecker = new SecurityChecker(CONFIG.security);
  const ptyManager = new PTYManager(sessionManager, CONFIG);
  const toolRegistry = new ToolRegistry(sessionManager, ptyManager, securityChecker);
  const agent = new LLMAgent(openai, toolRegistry, sessionManager, CONFIG, ptyManager);
  const inputHandler = new InputHandler(sessionManager, ptyManager, agent);

  console.log("💡 Используйте префикс '#@' для общения с AI");
  console.log("   Пример: #@ покажи содержимое /var/log");
  console.log("   Или просто вводите команды напрямую\n");
  console.log(`📊 Режим безопасности: ${CONFIG.security.mode}`);
  console.log(`🤖 Модель: ${CONFIG.llm.model}`);
  console.log(`📝 Лог-файл: ${LOG_FILE}\n`);
  
  log("=== AI SHELL STARTED ===", { config: CONFIG });

  // Инициализация обработчика ввода
  inputHandler.initialize();

  // Обработка завершения PTY
  ptyManager.term.onExit(({ exitCode }) => {
    console.log(`\n\nПроцесс завершён с кодом ${exitCode}`);
    process.exit(exitCode);
  });
}

// Обработка ошибок
process.on("uncaughtException", (error) => {
  console.error("\n❌ Критическая ошибка:", error);
  process.exit(1);
});

process.on("unhandledRejection", (error) => {
  console.error("\n❌ Необработанное отклонение:", error);
});

main().catch(console.error);
