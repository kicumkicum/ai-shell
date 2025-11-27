#!/usr/bin/env node
/**
 * Тест валидации структуры AI Shell агента
 * Проверяет, что все модули могут быть импортированы и имеют правильную структуру
 */

import { CONFIG } from "./src/config.js";
import { SessionManager } from "./src/session-manager.js";
import { SecurityChecker } from "./src/security-checker.js";
import { PTYManager } from "./src/pty-manager.js";
import { ToolRegistry } from "./src/tool-registry.js";
import { LLMAgent } from "./src/llm-agent.js";
import { initLogger } from "./src/logger.js";

console.log("🧪 Тест валидации AI Shell агента\n");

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
  if (!CONFIG.security) throw new Error("CONFIG.security отсутствует");
  if (!CONFIG.llm) throw new Error("CONFIG.llm отсутствует");
  if (!CONFIG.terminal) throw new Error("CONFIG.terminal отсутствует");
});

// Тест 2: Проверка SessionManager
test("SessionManager может быть создан", () => {
  const sm = new SessionManager();
  if (!sm) throw new Error("SessionManager не создан");
  if (typeof sm.getActive !== 'function') throw new Error("getActive не является функцией");
});

// Тест 3: Проверка SecurityChecker
test("SecurityChecker может быть создан", () => {
  const sc = new SecurityChecker(CONFIG.security);
  if (!sc) throw new Error("SecurityChecker не создан");
  if (typeof sc.check !== 'function') throw new Error("check не является функцией");
});

// Тест 4: Проверка PTYManager
test("PTYManager может быть создан", () => {
  const sm = new SessionManager();
  const pm = new PTYManager(sm, CONFIG);
  if (!pm) throw new Error("PTYManager не создан");
  if (!pm.term) throw new Error("PTY term не создан");
});

// Тест 5: Проверка ToolRegistry
test("ToolRegistry может быть создан", () => {
  const sm = new SessionManager();
  const sc = new SecurityChecker(CONFIG.security);
  const pm = new PTYManager(sm, CONFIG);
  const tr = new ToolRegistry(sm, pm, sc);
  if (!tr) throw new Error("ToolRegistry не создан");
  if (typeof tr.getToolDefinitions !== 'function') throw new Error("getToolDefinitions не является функцией");
  if (typeof tr.executeTool !== 'function') throw new Error("executeTool не является функцией");
});

// Тест 6: Проверка LLMAgent (без OpenAI клиента)
test("LLMAgent структура корректна", () => {
  // Создаём мок OpenAI клиента
  const mockOpenAI = {
    chat: {
      completions: {
        create: async () => ({})
      }
    }
  };
  
  const sm = new SessionManager();
  const sc = new SecurityChecker(CONFIG.security);
  const pm = new PTYManager(sm, CONFIG);
  const tr = new ToolRegistry(sm, pm, sc);
  
  const agent = new LLMAgent(mockOpenAI, tr, sm, CONFIG, pm);
  if (!agent) throw new Error("LLMAgent не создан");
  if (typeof agent.processUserMessage !== 'function') {
    throw new Error("processUserMessage не является функцией");
  }
});

// Тест 7: Проверка логгера
test("Логгер может быть инициализирован", () => {
  initLogger();
  // Если нет ошибки, значит всё ок
});

// Итоги
console.log("\n" + "=".repeat(50));
console.log(`📊 Результаты тестирования:`);
console.log(`   ✅ Пройдено: ${testsPassed}`);
console.log(`   ❌ Провалено: ${testsFailed}`);
console.log(`   📈 Успешность: ${((testsPassed / (testsPassed + testsFailed)) * 100).toFixed(1)}%`);

if (testsFailed === 0) {
  console.log("\n🎉 Все тесты пройдены! Структура агента валидна.");
  process.exit(0);
} else {
  console.log("\n⚠️  Некоторые тесты провалены. Проверьте структуру модулей.");
  process.exit(1);
}
