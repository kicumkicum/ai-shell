#!/usr/bin/env node

/**
 * Тест запуска Cursor агента
 * Проверяет базовую функциональность загрузки модулей и инициализации
 */

import dotenv from "dotenv";
import { fileURLToPath } from 'url';
import path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Загружаем переменные окружения
dotenv.config({ path: path.join(__dirname, '.env.local') });

// Импортируем модули
import { initLogger, log } from "./src/logger.js";
import { CONFIG } from "./src/config.js";
import { SessionManager } from "./src/session-manager.js";
import { SecurityChecker } from "./src/security-checker.js";
import { PTYManager } from "./src/pty-manager.js";
import { ToolRegistry } from "./src/tool-registry.js";

console.log("🧪 Тест запуска Cursor агента");
console.log("================================\n");

let testsPassed = 0;
let testsFailed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`✅ ${name}`);
    testsPassed++;
  } catch (error) {
    console.error(`❌ ${name}: ${error.message}`);
    testsFailed++;
  }
}

// Тест 1: Инициализация логгера
test("Инициализация логгера", () => {
  initLogger();
  log("Test log message");
});

// Тест 2: Загрузка конфигурации
test("Загрузка конфигурации", () => {
  if (!CONFIG) {
    throw new Error("CONFIG не загружен");
  }
  if (!CONFIG.security) {
    throw new Error("CONFIG.security не определен");
  }
  if (!CONFIG.llm) {
    throw new Error("CONFIG.llm не определен");
  }
});

// Тест 3: Инициализация SessionManager
test("Инициализация SessionManager", () => {
  const sessionManager = new SessionManager();
  const active = sessionManager.getActive();
  if (!active || active.type !== "host") {
    throw new Error("Неверная начальная сессия");
  }
});

// Тест 4: Инициализация SecurityChecker
test("Инициализация SecurityChecker", () => {
  const securityChecker = new SecurityChecker(CONFIG.security);
  if (!securityChecker) {
    throw new Error("SecurityChecker не создан");
  }
});

// Тест 5: Инициализация PTYManager
test("Инициализация PTYManager", () => {
  const sessionManager = new SessionManager();
  const ptyManager = new PTYManager(sessionManager, CONFIG);
  if (!ptyManager || !ptyManager.term) {
    throw new Error("PTYManager не создан или терминал не инициализирован");
  }
  // Очищаем терминал после теста
  ptyManager.kill();
});

// Тест 6: Инициализация ToolRegistry
test("Инициализация ToolRegistry", () => {
  const sessionManager = new SessionManager();
  const securityChecker = new SecurityChecker(CONFIG.security);
  const ptyManager = new PTYManager(sessionManager, CONFIG);
  const toolRegistry = new ToolRegistry(sessionManager, ptyManager, securityChecker);
  
  if (!toolRegistry) {
    throw new Error("ToolRegistry не создан");
  }
  
  // Проверяем наличие основных инструментов
  const tools = toolRegistry.getToolDefinitions();
  const requiredTools = ['execute_command', 'change_directory', 'get_context'];
  
  for (const toolName of requiredTools) {
    if (!tools.find(t => t.function.name === toolName)) {
      throw new Error(`Инструмент ${toolName} не найден`);
    }
  }
  
  // Очищаем терминал после теста
  ptyManager.kill();
});

// Тест 7: Проверка переменных окружения
test("Проверка переменных окружения", () => {
  // Проверяем наличие API ключа (может быть не установлен, но это не критично для теста)
  if (process.env.OPENAI_API_KEY) {
    console.log("   ℹ️  OPENAI_API_KEY установлен");
  } else {
    console.log("   ⚠️  OPENAI_API_KEY не установлен (это нормально для теста)");
  }
});

// Итоги
console.log("\n====================================");
console.log(`✅ Тестов пройдено: ${testsPassed}`);
if (testsFailed > 0) {
  console.log(`❌ Тестов провалено: ${testsFailed}`);
  process.exit(1);
} else {
  console.log("🎉 Все тесты пройдены успешно!");
  process.exit(0);
}
