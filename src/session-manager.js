import { OutputBuffer } from "./output-buffer.js";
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
    
    // Ищем последнее приглашение терминала в выводе
    // Примеры:
    // user@host:~/path$
    // user@host:/path#
    // [user@host path]$
    // oleg@bigbrother:~$
    
    // Очищаем ANSI escape коды для анализа
    const cleanOutput = output.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');
    
    // Паттерн для приглашения: user@host:path$ или user@host:path#
    const promptMatch = cleanOutput.match(/([a-zA-Z0-9_\-]+)@([a-zA-Z0-9_\-\.]+):([^\$#\r\n]+)[\$#]/);
    
    if (promptMatch) {
      const [, user, hostname, path] = promptMatch;
      
      // Определяем тип сессии по hostname
      const localHostnames = ['localhost', process.env.HOSTNAME, os.hostname()];
      const isLocalHost = localHostnames.includes(hostname);
      
      // Обновляем директорию
      if (path.startsWith('~')) {
        // Заменяем ~ на home директорию (упрощенно)
        session.cwd = path.replace('~', process.env.HOME || '/home/' + user);
      } else {
        session.cwd = path;
      }
      
      // Если hostname отличается от локального и тип не SSH - обновляем
      if (!isLocalHost && session.type === 'host') {
        // Автоопределение SSH сессии
        session.type = 'ssh';
        session.metadata = {
          host: hostname,
          user: user,
          fullHost: `${user}@${hostname}`
        };
      }
      
      return true;
    }
    
    // Также пробуем определить директорию из команды pwd в выводе
    const pwdMatch = cleanOutput.match(/^(\/[^\r\n]+)$/m);
    if (pwdMatch) {
      session.cwd = pwdMatch[1];
      return true;
    }
    
    return false;
  }
}
