import dotenv from "dotenv";
import OpenAI from "openai";
import readline from "readline";
import { fileURLToPath } from 'url';
import path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env.local') });
// Загружаем переменные окружения из .env.local
// dotenv.config({ path: '.env.local' });

// Модули
import { initLogger, log, LOG_FILE } from "./src/logger.js";
import { CONFIG } from "./src/config.js";
import { SessionManager } from "./src/session-manager.js";
import { SecurityChecker } from "./src/security-checker.js";
import { PTYManager } from "./src/pty-manager.js";
import { ToolRegistry } from "./src/tool-registry.js";
import { LLMAgent } from "./src/llm-agent.js";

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

  console.log("💡 Используйте префикс '#@' для общения с AI");
  console.log("   Пример: #@ покажи содержимое /var/log");
  console.log("   Или просто вводите команды напрямую\n");
  console.log(`📊 Режим безопасности: ${CONFIG.security.mode}`);
  console.log(`🤖 Модель: ${CONFIG.llm.model}`);
  console.log(`📝 Лог-файл: ${LOG_FILE}\n`);
  
  log("=== AI SHELL STARTED ===", { config: CONFIG });

  // Буфер для накопления ввода
  let inputBuffer = '';
  let isProcessingAI = false;

  async function promptUser(question) {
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

  // Обработка ввода от пользователя в raw mode
  process.stdin.setRawMode(true);
  process.stdin.setEncoding('utf8');
  
  process.stdin.on('data', async (key) => {
    // Если обрабатываем AI команду, игнорируем ввод
    if (isProcessingAI) {
      return;
    }

    // Ctrl+C
    if (key === '\u0003') {
      if (sessionManager.getActive().type === "host") {
        console.log("\n👋 Завершение работы...");
        process.exit(0);
      } else {
        // Передаём Ctrl+C в PTY
        ptyManager.write(key);
      }
      return;
    }

    // Enter
    if (key === '\r' || key === '\n') {
      const line = inputBuffer.trim();
      inputBuffer = '';

      // Выход
      if (line === "exit" && sessionManager.getActive().type === "host") {
        console.log("\n👋 Завершение работы...");
        ptyManager.kill();
        process.exit(0);
        return;
      }

      // AI режим
      if (line.startsWith("#@")) {
        isProcessingAI = true;
        const userMessage = line.substring(2).trim();
        
        // Перевод строки после ввода
        process.stdout.write('\n');
        
        try {
          await agent.processUserMessage(userMessage, promptUser);
        } catch (error) {
          console.error("\n❌ Ошибка:", error.message);
        }
        
        // Возвращаем терминальное приглашение после завершения AI
        ptyManager.write('\r');
        
        isProcessingAI = false;
        return;
      }

      // Прямое выполнение - передаём в PTY только Enter
      ptyManager.write(key);
      return;
    }

    // Backspace
    if (key === '\u007f' || key === '\b') {
      if (inputBuffer.length > 0) {
        inputBuffer = inputBuffer.slice(0, -1);
      }
      // Передаём в PTY для отображения
      ptyManager.write(key);
      return;
    }

    // Обычные символы
    inputBuffer += key;
    // Передаём в PTY для отображения
    ptyManager.write(key);
  });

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
