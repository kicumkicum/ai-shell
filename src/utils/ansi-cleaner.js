/**
 * Утилиты для очистки ANSI escape кодов из вывода терминала
 */
export class ANSICleaner {
  /**
   * Очищает ANSI escape коды из строки
   * @param {string} text - Текст с ANSI кодами
   * @returns {string} - Очищенный текст
   */
  static clean(text) {
    if (!text) return '';
    
    // Удаляем ANSI escape последовательности (цвета, стили)
    let cleaned = text.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');
    
    // Удаляем OSC последовательности (заголовки окон)
    cleaned = cleaned.replace(/\x1b\][^\x07]*\x07/g, '');
    
    // Удаляем другие control sequences
    cleaned = cleaned.replace(/\x1b[^\x1b]*?[a-zA-Z]/g, '');
    
    return cleaned;
  }

  /**
   * Извлекает последние N строк из очищенного текста
   * @param {string} text - Текст для обработки
   * @param {number} count - Количество строк
   * @returns {string[]} - Массив строк
   */
  static getLastLines(text, count = 3) {
    const cleaned = this.clean(text);
    const lines = cleaned.split(/\r?\n/).filter(l => l.trim().length > 0);
    return lines.slice(-count);
  }

  /**
   * Получает последнюю строку из очищенного текста
   * @param {string} text - Текст для обработки
   * @returns {string} - Последняя строка
   */
  static getLastLine(text) {
    const lines = this.getLastLines(text, 1);
    return lines[lines.length - 1] || '';
  }
}
