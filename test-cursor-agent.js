#!/usr/bin/env node

/**
 * Тест запуска Cursor агента
 * Проверяет базовую инициализацию компонентов AI Shell
 */

import dotenv from "dotenv";
import { fileURLToPath } from 'url';
import path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Загружаем переменные окружения
dotenv.config({ path: path.join(__dirname, '.env.local') });

import { initLogger, log } from "./src/logger.js";
import { CONFIG } from "./src/config.js";
import { SessionManager } from "./src/session-manager.js";
import { SecurityChecker } from "./src/security-checker.js";
import { PTYManager } from "./src/pty-manager.js";
import { ToolRegistry } from "./src/tool-registry.js";
import { LLMAgent } from "./src/llm-agent.js";
import OpenAI from "openai";

async function testCursorAgent() {
  console.log("🧪 Тест запуска Cursor агента\n");
  console.log("=" .repeat(50));
  
  try {
    // 1. Проверка конфигурации
    console.log("\n1️⃣ Проверка конфигурации...");
    console.log(`   Режим безопасности: ${CONFIG.security.mode}`);
    console.log(`   Модель LLM: ${CONFIG.llm.model}`);
    console.log(`   Макс. итераций: ${CONFIG.llm.maxIterations}`);
    console.log("   ✅ Конфигурация загружена");
    
    // 2. Проверка OpenAI API ключа
    console.log("\n2️⃣ Проверка OpenAI API ключа...");
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey || apiKey === "your_openai_api_key_here") {
      console.log("   ⚠️  OPENAI_API_KEY не установлен или имеет значение по умолчанию");
      console.log("   💡 Установите OPENAI_API_KEY в .env.local для полного теста");
    } else {
      console.log(`   ✅ API ключ найден (${apiKey.substring(0, 10)}...)`);
    }
    
    // 3. Инициализация логгера
    console.log("\n3️⃣ Инициализация логгера...");
    initLogger();
    log("=== TEST: Cursor Agent Initialization ===");
    console.log("   ✅ Логгер инициализирован");
    
    // 4. Инициализация компонентов
    console.log("\n4️⃣ Инициализация компонентов...");
    
    const sessionManager = new SessionManager();
    console.log("   ✅ SessionManager создан");
    
    const securityChecker = new SecurityChecker(CONFIG.security);
    console.log("   ✅ SecurityChecker создан");
    
    const ptyManager = new PTYManager(sessionManager, CONFIG);
    console.log("   ✅ PTYManager создан");
    
    const toolRegistry = new ToolRegistry(sessionManager, ptyManager, securityChecker);
    console.log("   ✅ ToolRegistry создан");
    
    // 5. Инициализация OpenAI клиента
    console.log("\n5️⃣ Инициализация OpenAI клиента...");
    if (apiKey && apiKey !== "your_openai_api_key_here") {
      const openai = new OpenAI({ apiKey });
      console.log("   ✅ OpenAI клиент создан");
      
      // 6. Инициализация LLM агента
      console.log("\n6️⃣ Инициализация LLM агента...");
      const agent = new LLMAgent(openai, toolRegistry, sessionManager, CONFIG, ptyManager);
      console.log("   ✅ LLM агент создан");
      
      // 7. Проверка доступных инструментов
      console.log("\n7️⃣ Проверка доступных инструментов...");
      const tools = toolRegistry.getTools();
      console.log(`   ✅ Найдено инструментов: ${tools.length}`);
      tools.forEach(tool => {
        console.log(`      - ${tool.function.name}: ${tool.function.description}`);
      });
      
      // 8. Проверка контекста сессии
      console.log("\n8️⃣ Проверка контекста сессии...");
      const activeSession = sessionManager.getActive();
      console.log(`   ✅ Активная сессия: ${activeSession.type}`);
      console.log(`      Хост: ${activeSession.host || 'localhost'}`);
      console.log(`      Директория: ${activeSession.cwd || 'N/A'}`);
      
      console.log("\n" + "=".repeat(50));
      console.log("✅ Все компоненты успешно инициализированы!");
      console.log("🚀 Cursor агент готов к работе\n");
      
      // Очистка
      ptyManager.kill();
      
      return true;
    } else {
      console.log("   ⚠️  Пропуск создания OpenAI клиента (нет API ключа)");
      console.log("\n" + "=".repeat(50));
      console.log("⚠️  Частичный тест завершён (без OpenAI API)");
      console.log("💡 Установите OPENAI_API_KEY для полного теста\n");
      
      ptyManager.kill();
      return false;
    }
    
  } catch (error) {
    console.error("\n❌ Ошибка при тестировании:", error.message);
    console.error(error.stack);
    return false;
  }
}

// Запуск теста
testCursorAgent()
  .then(success => {
    process.exit(success ? 0 : 1);
  })
  .catch(error => {
    console.error("Критическая ошибка:", error);
    process.exit(1);
  });
