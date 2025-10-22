/**
 * Spinner анимация для индикации процесса
 */
export class Spinner {
  constructor(text = "Думаю") {
    this.frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
    this.text = text;
    this.currentFrame = 0;
    this.interval = null;
    this.isSpinning = false;
  }

  start() {
    if (this.isSpinning) return;
    
    this.isSpinning = true;
    this.currentFrame = 0;
    
    // Скрываем курсор
    process.stdout.write('\x1B[?25l');
    
    this.interval = setInterval(() => {
      const frame = this.frames[this.currentFrame];
      process.stdout.write(`\r🤖 ${frame} ${this.text}...`);
      this.currentFrame = (this.currentFrame + 1) % this.frames.length;
    }, 80);
  }

  stop(finalMessage = null) {
    if (!this.isSpinning) return;
    
    this.isSpinning = false;
    
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
    
    // Очищаем строку со спиннером
    process.stdout.write('\r\x1B[K');
    
    // Показываем курсор
    process.stdout.write('\x1B[?25h');
    
    if (finalMessage) {
      console.log(finalMessage);
    }
  }

  updateText(newText) {
    this.text = newText;
  }
}
