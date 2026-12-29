/* Läuft im Tonfaden des Mikrofons und gibt etwa alle 20 ms weiter, was angekommen ist (so schnell, wie das Mikrofon liefert). */
registerProcessor('horchwerk', class extends AudioWorkletProcessor {
  teil = new Float32Array(800);
  n = 0;

  process([[ton]]) {
    for (const x of ton ?? []) {
      this.teil[this.n++] = x;
      if (this.n < this.teil.length) continue;
      this.port.postMessage(this.teil);
      this.n = 0;
    }
    return true;
  }
});
