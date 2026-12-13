/**
 * ハイライト録画＆書き出しモジュール（GifExporter 互換）
 * ブラウザ標準の Canvas captureStream + MediaRecorder を使い、
 * 奇跡のロングパットや大連鎖の瞬間をクリップとして書き出す。
 */
export class GifExporter {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private lastBlob: Blob | null = null;
  private isRecording = false;

  /**
   * 現在のブラウザが録画に対応しているか
   */
  static isSupported(): boolean {
    return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined';
  }

  /**
   * 録画を開始する
   */
  start(canvas: HTMLCanvasElement): void {
    if (!GifExporter.isSupported()) return;
    this.stop();
    try {
      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      this.chunks = [];
      this.recorder = new MediaRecorder(stream, { mimeType });
      this.recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          this.chunks.push(e.data);
        }
      };
      this.recorder.onstop = () => {
        if (this.chunks.length > 0) {
          this.lastBlob = new Blob(this.chunks, { type: 'video/webm' });
        }
      };
      this.recorder.start(250);
      this.isRecording = true;
    } catch {
      this.isRecording = false;
    }
  }

  /**
   * 録画を停止する
   */
  stop(): void {
    if (this.recorder && this.isRecording) {
      try {
        this.recorder.stop();
      } catch {
        // 既に停止済みの場合は無視
      }
    }
    this.isRecording = false;
  }

  /**
   * エクスポート可能なクリップがあるか
   */
  get hasClip(): boolean {
    return this.lastBlob !== null || this.chunks.length > 0;
  }

  /**
   * 録画クリップをダウンロードする
   */
  download(filename = 'drop-golf-highlight.webm'): boolean {
    if (this.isRecording) {
      this.stop();
    }
    const blob = this.lastBlob ?? (this.chunks.length > 0 ? new Blob(this.chunks, { type: 'video/webm' }) : null);
    if (!blob) return false;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return true;
  }
}
