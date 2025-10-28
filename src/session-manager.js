import { OutputBuffer } from "./output-buffer.js";
import { log } from "./logger.js";
import os from "os";

/**
 * Управление сессиями (host/SSH/Docker)
 */
export class SessionManager {
  constructor() {
    this.sessions = new Map();
    this.activeSession = null;
    this.hostSession = this.createSession("host", { cwd: process.cwd() });
    this.activeSession = this.hostSession;
  }

  createSession(type, metadata = {}) {
    const session = {
      id: `${type}-${Date.now()}`,
      type, // "host" | "ssh" | "docker"
      metadata,
      cwd: metadata.cwd || process.cwd(),
      env: { ...process.env },
      createdAt: new Date(),
      outputBuffer: new OutputBuffer(),
    };
    this.sessions.set(session.id, session);
    return session;
  }

  getActive() {
    return this.activeSession;
  }

  setActive(sessionId) {
    const session = this.sessions.get(sessionId);
    if (session) {
      this.activeSession = session;
      return true;
    }
    return false;
  }

  enterSSH(host, user = null) {
    const session = this.createSession("ssh", { 
      host, 
      user,
      fullHost: user ? `${user}@${host}` : host 
    });
    this.activeSession = session;
    return session;
  }

  enterDocker(container) {
    const session = this.createSession("docker", { container });
    this.activeSession = session;
    return session;
  }

  exitCurrent() {
    if (this.activeSession.type !== "host") {
      this.activeSession = this.hostSession;
      return true;
    }
    return false;
  }

  getContextInfo() {
    const s = this.activeSession;
    switch (s.type) {
      case "ssh":
        return `SSH: ${s.metadata.fullHost} | CWD: ${s.cwd}`;
      case "docker":
        return `Docker: ${s.metadata.container} | CWD: ${s.cwd}`;
      default:
        return `Host | CWD: ${s.cwd}`;
    }
  }

  /**
   * Обновляет контекст сессии на основе вывода терминала
   * Парсит приглашение терминала для определения хоста и директории
   */
  updateFromTerminalOutput(output) {
    const session = this.activeSession;
    
    log('UPDATE FROM TERMINAL OUTPUT - INPUT', {
      outputLength: output.length,
      fullOutput: output  // Полный входной вывод
    });
    
    // Очищаем ANSI escape коды и OSC последовательности
    let cleanOutput = output.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');
    cleanOutput = cleanOutput.replace(/\x1b\][^\x07]*\x07/g, '');
    
    log('UPDATE FROM TERMINAL OUTPUT - CLEANED', {
      cleanOutputLength: cleanOutput.length,
      fullCleanOutput: cleanOutput  // Полный очищенный вывод
    });
    
    // Берем последние 3 строки для анализа приглашения
    const lines = cleanOutput.split(/\r?\n/).filter(l => l.trim().length > 0);
    const lastLines = lines.slice(-3);
    
    // Ищем приглашение в последних строках
    for (const line of lastLines.reverse()) {
      // Пропускаем строки с AI_SHELL (наше локальное приглашение)
      if (line.includes('AI_SHELL')) continue;
      
      // Паттерн для приглашения: user@host:path$ или user@host:path#
      const promptMatch = line.match(/([a-zA-Z0-9_\-]+)@([a-zA-Z0-9_\-\.]+):([^\$#]+)[\$#]/);
      
      if (promptMatch) {
        const [, user, hostname, path] = promptMatch;
        
        log('PROMPT MATCHED', {
          line: line,
          user: user,
          hostname: hostname,
          path: path
        });
        
        // Определяем локальный hostname
        const localHostname = os.hostname();
        const isLocalHost = hostname === localHostname || 
                           hostname === 'localhost' ||
                           hostname === process.env.HOSTNAME;
        
        // Обновляем директорию
        if (path.startsWith('~')) {
          // Заменяем ~ на home директорию
          this.activeSession.cwd = path.replace('~', process.env.HOME || '/home/' + user);
        } else {
          this.activeSession.cwd = path;
        }
        
        // Определяем тип окружения
        if (!isLocalHost) {
          // Проверяем по формату hostname - если это ID контейнера (12 hex символов)
          const isContainerId = /^[a-f0-9]{12}$/.test(hostname);
          
          if (isContainerId || this.activeSession.type === 'docker') {
            // Docker контейнер
            if (this.activeSession.type !== 'docker') {
              this.activeSession.type = 'docker';
              this.activeSession.metadata = {
                container: hostname,
                user: user
              };
              log('SESSION TYPE CHANGED TO DOCKER', {
                container: hostname,
                user: user
              });
            }
          } else {
            // SSH сессия
            if (this.activeSession.type !== 'ssh') {
              this.activeSession.type = 'ssh';
              this.activeSession.metadata = {
                host: hostname,
                user: user,
                fullHost: `${user}@${hostname}`
              };
              log('SESSION TYPE CHANGED TO SSH', {
                host: hostname,
                user: user
              });
            }
          }
        } else if (this.activeSession.type !== 'host') {
          // Вернулись на локальный хост
          this.activeSession = this.hostSession;
          log('SESSION TYPE CHANGED TO HOST');
        }
        
        log('UPDATE FROM TERMINAL OUTPUT - SUCCESS', {
          type: this.activeSession.type,
          metadata: this.activeSession.metadata,
          cwd: this.activeSession.cwd
        });
        
        return true;
      }
    }
    
    // Если не нашли приглашение с user@host, пробуем определить директорию из pwd
    const pwdMatch = cleanOutput.match(/^(\/[^\r\n]+)$/m);
    if (pwdMatch) {
      session.cwd = pwdMatch[1];
      return true;
    }
    
    return false;
  }
}
