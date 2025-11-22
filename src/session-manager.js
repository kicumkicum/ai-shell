import { OutputBuffer } from "./output-buffer.js";
import { log } from "./logger.js";
import { ANSICleaner } from "./utils/ansi-cleaner.js";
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
    log('UPDATE FROM TERMINAL OUTPUT - INPUT', {
      outputLength: output.length,
      fullOutput: output
    });
    
    const cleanOutput = ANSICleaner.clean(output);
    const lastLines = ANSICleaner.getLastLines(cleanOutput, 3);
    
    log('UPDATE FROM TERMINAL OUTPUT - CLEANED', {
      cleanOutputLength: cleanOutput.length,
      fullCleanOutput: cleanOutput
    });
    
    // Ищем приглашение в последних строках
    for (const line of lastLines.reverse()) {
      if (this.isLocalPrompt(line)) continue;
      
      const promptMatch = this.parsePrompt(line);
      if (promptMatch) {
        const { user, hostname, path } = promptMatch;
        this.updateSessionFromPrompt(user, hostname, path);
        return true;
      }
    }
    
    // Если не нашли приглашение с user@host, пробуем определить директорию из pwd
    return this.updateFromPwd(cleanOutput);
  }

  /**
   * Проверяет, является ли строка локальным приглашением
   */
  isLocalPrompt(line) {
    return line.includes('AI_SHELL');
  }

  /**
   * Парсит приглашение терминала
   * @returns {Object|null} - {user, hostname, path} или null
   */
  parsePrompt(line) {
    const promptMatch = line.match(/([a-zA-Z0-9_\-]+)@([a-zA-Z0-9_\-\.]+):([^\$#]+)[\$#]/);
    if (!promptMatch) return null;
    
    const [, user, hostname, path] = promptMatch;
    log('PROMPT MATCHED', { line, user, hostname, path });
    
    return { user, hostname, path };
  }

  /**
   * Обновляет сессию на основе распарсенного приглашения
   */
  updateSessionFromPrompt(user, hostname, path) {
    const isLocalHost = this.isLocalHostname(hostname);
    
    // Обновляем директорию
    this.activeSession.cwd = this.normalizePath(path, user);
    
    // Определяем тип окружения
    if (!isLocalHost) {
      this.updateRemoteSession(user, hostname);
    } else if (this.activeSession.type !== 'host') {
      this.activeSession = this.hostSession;
      log('SESSION TYPE CHANGED TO HOST');
    }
    
    log('UPDATE FROM TERMINAL OUTPUT - SUCCESS', {
      type: this.activeSession.type,
      metadata: this.activeSession.metadata,
      cwd: this.activeSession.cwd
    });
  }

  /**
   * Проверяет, является ли hostname локальным
   */
  isLocalHostname(hostname) {
    const localHostname = os.hostname();
    return hostname === localHostname || 
           hostname === 'localhost' ||
           hostname === process.env.HOSTNAME;
  }

  /**
   * Нормализует путь (заменяет ~ на home директорию)
   */
  normalizePath(path, user) {
    if (path.startsWith('~')) {
      return path.replace('~', process.env.HOME || '/home/' + user);
    }
    return path;
  }

  /**
   * Обновляет сессию для удаленного хоста (SSH или Docker)
   */
  updateRemoteSession(user, hostname) {
    const isContainerId = /^[a-f0-9]{12}$/.test(hostname);
    
    if (isContainerId || this.activeSession.type === 'docker') {
      this.updateDockerSession(user, hostname);
    } else {
      this.updateSSHSession(user, hostname);
    }
  }

  /**
   * Обновляет Docker сессию
   */
  updateDockerSession(user, hostname) {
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
  }

  /**
   * Обновляет SSH сессию
   */
  updateSSHSession(user, hostname) {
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

  /**
   * Обновляет директорию из вывода pwd
   */
  updateFromPwd(cleanOutput) {
    const pwdMatch = cleanOutput.match(/^(\/[^\r\n]+)$/m);
    if (pwdMatch) {
      this.activeSession.cwd = pwdMatch[1];
      return true;
    }
    return false;
  }
}
