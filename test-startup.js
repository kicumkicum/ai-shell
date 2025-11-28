#!/usr/bin/env node
/**
 * Тест запуска AI Shell и проверка инициализации всех компонентов
 */

import dotenv from "dotenv";
import OpenAI from "openai";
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
import { LLMAgent } from "./src/llm-agent.js";

console.log("🧪 Тест запуска AI Shell\n");
console.log("=" .repeat(50));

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

// Тест 1: Проверка конфигурации
test("Конфигурация загружена", () => {
  if (!CONFIG) throw new Error("CONFIG не определён");
  if (!CONFIG.security) throw new Error("CONFIG.security не определён");
  if (!CONFIG.llm) throw new Error("CONFIG.llm не определён");
  if (!CONFIG.terminal) throw new Error("CONFIG.terminal не определён");
});

// Тест 2: Инициализация логгера
test("Логгер инициализирован", () => {
  initLogger();
  log("Тестовое сообщение");
});

// Тест 3: SessionManager
test("SessionManager создан", () => {
  const sessionManager = new SessionManager();
  if (!sessionManager) throw new Error("SessionManager не создан");
  const active = sessionManager.getActive();
  if (!active || active.type !== "host") {
    throw new Error("Активная сессия не инициализирована");
  }
});

// Тест 4: SecurityChecker
test("SecurityChecker создан", () => {
  const securityChecker = new SecurityChecker(CONFIG.security);
  if (!securityChecker) throw new Error("SecurityChecker не создан");
});

// Тест 5: PTYManager
test("PTYManager создан", () => {
  const sessionManager = new SessionManager();
  const ptyManager = new PTYManager(sessionManager, CONFIG);
  if (!ptyManager) throw new Error("PTYManager не создан");
  if (!ptyManager.term) throw new Error("PTY терминал не создан");
  
  // Очистка
  ptyManager.kill();
});

// Тест 6: ToolRegistry
test("ToolRegistry создан", () => {
  const sessionManager = new SessionManager();
  const securityChecker = new SecurityChecker(CONFIG.security);
  const ptyManager = new PTYManager(sessionManager, CONFIG);
  const toolRegistry = new ToolRegistry(sessionManager, ptyManager, securityChecker);
  if (!toolRegistry) throw new Error("ToolRegistry не создан");
  
  const toolDefinitions = toolRegistry.getToolDefinitions();
  if (!Array.isArray(toolDefinitions) || toolDefinitions.length === 0) {
    throw new Error("Инструменты не зарегистрированы");
  }
  
  // Проверяем, что есть основные инструменты
  const toolNames = toolDefinitions.map(t => t.function.name);
  const requiredTools = ['execute_command', 'change_directory', 'connect_ssh', 'enter_docker', 'exit_session', 'get_context'];
  for (const required of requiredTools) {
    if (!toolNames.includes(required)) {
      throw new Error(`Отсутствует обязательный инструмент: ${required}`);
    }
  }
  
  // Очистка
  ptyManager.kill();
});

// Тест 7: LLMAgent (только если есть API ключ)
test("LLMAgent создан", () => {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || apiKey === "your_openai_api_key_here") {
    console.log("⚠️  Пропущен (нет API ключа)");
    return;
  }
  
  const openai = new OpenAI({ apiKey });
  const sessionManager = new SessionManager();
  const securityChecker = new SecurityChecker(CONFIG.security);
  const ptyManager = new PTYManager(sessionManager, CONFIG);
  const toolRegistry = new ToolRegistry(sessionManager, ptyManager, securityChecker);
  const agent = new LLMAgent(openai, toolRegistry, sessionManager, CONFIG, ptyManager);
  
  if (!agent) throw new Error("LLMAgent не создан");
  if (!agent.chatHistory || agent.chatHistory.length === 0) {
    throw new Error("История чата не инициализирована");
  }
  
  // Очистка
  ptyManager.kill();
});

// Тест 8: Полная инициализация (как в main)
test("Полная инициализация всех компонентов", () => {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || apiKey === "your_openai_api_key_here") {
    console.log("⚠️  Пропущен (нет API ключа)");
    return;
  }
  
  const openai = new OpenAI({ apiKey });
  const sessionManager = new SessionManager();
  const securityChecker = new SecurityChecker(CONFIG.security);
  const ptyManager = new PTYManager(sessionManager, CONFIG);
  const toolRegistry = new ToolRegistry(sessionManager, ptyManager, securityChecker);
  const agent = new LLMAgent(openai, toolRegistry, sessionManager, CONFIG, ptyManager);
  
  // Проверяем, что все компоненты связаны
  if (agent.sessionManager !== sessionManager) throw new Error("SessionManager не связан");
  if (agent.toolRegistry !== toolRegistry) throw new Error("ToolRegistry не связан");
  if (agent.ptyManager !== ptyManager) throw new Error("PTYManager не связан");
  
  // Очистка
  ptyManager.kill();
});

// Итоги
console.log("\n" + "=".repeat(50));
console.log(`📊 Результаты тестирования:`);
console.log(`   ✅ Пройдено: ${testsPassed}`);
console.log(`   ❌ Провалено: ${testsFailed}`);
console.log(`   📈 Всего: ${testsPassed + testsFailed}`);

if (testsFailed === 0) {
  console.log("\n🎉 Все тесты пройдены! AI Shell готов к работе.");
  process.exit(0);
} else {
  console.log("\n⚠️  Некоторые тесты провалены. Проверьте ошибки выше.");
  process.exit(1);
}
