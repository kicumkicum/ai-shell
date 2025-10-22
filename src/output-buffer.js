/**
 * Буфер для накопления вывода команд
 */
export class OutputBuffer {
  constructor(maxSize = 10000) {
    this.buffer = "";
    this.maxSize = maxSize;
  }

  append(data) {
    this.buffer += data;
    if (this.buffer.length > this.maxSize) {
      this.buffer = this.buffer.slice(-this.maxSize);
    }
  }

  clear() {
    this.buffer = "";
  }

  get() {
    return this.buffer;
  }

  getLast(chars = 1000) {
    return this.buffer.slice(-chars);
  }
}
