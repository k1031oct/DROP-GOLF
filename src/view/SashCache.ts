import {
  SASH_MARGIN_BOTTOM,
  SASH_MARGIN_TOP,
  SASH_MARGIN_X,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../core/PhysicsWorld';

/**
 * 窓サッシ枠の静的オフスクリーンキャッシュ生成
 * - アルミのブラッシュドメタル風グラデーション＆ヘアライン
 * - 45度コーナー継ぎ目（マイタージョイント）と金属ビス
 * - 内側の艶消し黒ゴムパッキン＋ガラスへの落ち影
 * - 下枠の水溜まり反射
 */
export class SashCache {
  public readonly canvas: HTMLCanvasElement;

  constructor() {
    this.canvas = this.buildSashCanvas();
  }

  private buildSashCanvas(): HTMLCanvasElement {
    const off = document.createElement('canvas');
    off.width = WORLD_WIDTH;
    off.height = WORLD_HEIGHT;
    const g = off.getContext('2d')!;

    const mx = SASH_MARGIN_X;
    const mt = SASH_MARGIN_TOP;
    const mb = SASH_MARGIN_BOTTOM;
    const innerW = WORLD_WIDTH - mx * 2;
    const innerH = WORLD_HEIGHT - mt - mb;

    // 1. アルミサッシ4辺（台形パスで45度マイター分割し、各辺に金属グラデーションを適用）
    this.drawAluminumFrame(g, mx, mt, mb);

    // 2. ブラッシュドメタル風ヘアライン
    this.drawBrushedHairlines(g, mx, mt, mb);

    // 3. コーナーの45度継ぎ目とビス
    this.drawCornerJointsAndScrews(g, mx, mt, mb);

    // 4. 内側のゴムパッキン（黒の艶消し帯）＋ガラス面への落ち影
    this.drawRubberGasketAndShadow(g, mx, mt, innerW, innerH);

    // 5. 下枠の水溜まり反射（窓の下端に溜まった水の光沢）
    this.drawBottomSillWaterReflection(g, mx, mb, innerW);

    return off;
  }

  private drawAluminumFrame(
    g: CanvasRenderingContext2D,
    mx: number,
    mt: number,
    mb: number,
  ): void {
    const w = WORLD_WIDTH;
    const h = WORLD_HEIGHT;

    // 上枠（縦方向グラデーション）
    const topGrad = g.createLinearGradient(0, 0, 0, mt);
    topGrad.addColorStop(0, '#18222d');
    topGrad.addColorStop(0.28, '#2d3e50');
    topGrad.addColorStop(0.55, '#3b4f64');
    topGrad.addColorStop(0.82, '#243444');
    topGrad.addColorStop(1, '#121c26');
    g.fillStyle = topGrad;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(w, 0);
    g.lineTo(w - mx, mt);
    g.lineTo(mx, mt);
    g.closePath();
    g.fill();

    // 下枠（上からの光を受けるため上面がわずかに明るい）
    const botGrad = g.createLinearGradient(0, h - mb, 0, h);
    botGrad.addColorStop(0, '#3a4e63');
    botGrad.addColorStop(0.24, '#2b3c4d');
    botGrad.addColorStop(0.65, '#1d2b39');
    botGrad.addColorStop(1, '#111922');
    g.fillStyle = botGrad;
    g.beginPath();
    g.moveTo(mx, h - mb);
    g.lineTo(w - mx, h - mb);
    g.lineTo(w, h);
    g.lineTo(0, h);
    g.closePath();
    g.fill();

    // 左枠（横方向グラデーション＋縦方向の光の減衰）
    const leftGrad = g.createLinearGradient(0, 0, mx, 0);
    leftGrad.addColorStop(0, '#16202a');
    leftGrad.addColorStop(0.32, '#2d3e50');
    leftGrad.addColorStop(0.62, '#3a4e62');
    leftGrad.addColorStop(0.88, '#21303f');
    leftGrad.addColorStop(1, '#101821');
    g.fillStyle = leftGrad;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(mx, mt);
    g.lineTo(mx, h - mb);
    g.lineTo(0, h);
    g.closePath();
    g.fill();

    // 右枠（左上光源を受ける内側面がやや明るい）
    const rightGrad = g.createLinearGradient(w - mx, 0, w, 0);
    rightGrad.addColorStop(0, '#3f5469');
    rightGrad.addColorStop(0.26, '#2c3d4e');
    rightGrad.addColorStop(0.68, '#1e2c3a');
    rightGrad.addColorStop(1, '#121a23');
    g.fillStyle = rightGrad;
    g.beginPath();
    g.moveTo(w - mx, mt);
    g.lineTo(w, 0);
    g.lineTo(w, h);
    g.lineTo(w - mx, h - mb);
    g.closePath();
    g.fill();

    // 縦方向の環境光グラデーション（上明るく下落ち着いた金属トーン）
    const envSheen = g.createLinearGradient(0, 0, 0, h);
    envSheen.addColorStop(0, 'rgba(180, 220, 250, 0.08)');
    envSheen.addColorStop(0.45, 'rgba(140, 190, 230, 0.02)');
    envSheen.addColorStop(1, 'rgba(0, 0, 0, 0.14)');
    g.save();
    g.beginPath();
    g.rect(0, 0, w, h);
    g.rect(mx, mt, w - mx * 2, h - mt - mb);
    g.clip('evenodd');
    g.fillStyle = envSheen;
    g.fillRect(0, 0, w, h);
    g.restore();
  }

  /**
   * アルミ押し出し材らしい微細なヘアライン（縦枠は縦線、横枠は横線）
   */
  private drawBrushedHairlines(
    g: CanvasRenderingContext2D,
    mx: number,
    mt: number,
    mb: number,
  ): void {
    const w = WORLD_WIDTH;
    const h = WORLD_HEIGHT;
    g.save();
    g.lineWidth = 0.7;

    // 左・右枠の縦方向ヘアライン
    for (let x = 2.5; x < mx - 3; x += 2.6) {
      const bright = Math.sin(x * 1.9) > 0;
      g.strokeStyle = bright
        ? 'rgba(210, 235, 255, 0.055)'
        : 'rgba(5, 10, 16, 0.09)';
      g.beginPath();
      g.moveTo(x, x);
      g.lineTo(x, h - x);
      g.stroke();

      const rx = w - x;
      g.beginPath();
      g.moveTo(rx, x);
      g.lineTo(rx, h - x);
      g.stroke();
    }

    // 上枠の横方向ヘアライン
    for (let y = 2.5; y < mt - 3; y += 2.6) {
      const bright = Math.cos(y * 2.1) > 0;
      g.strokeStyle = bright
        ? 'rgba(210, 235, 255, 0.055)'
        : 'rgba(5, 10, 16, 0.09)';
      g.beginPath();
      g.moveTo(y, y);
      g.lineTo(w - y, y);
      g.stroke();
    }

    // 下枠の横方向ヘアライン
    for (let y = 2.5; y < mb - 3; y += 2.6) {
      const bright = Math.cos(y * 2.1) > 0;
      g.strokeStyle = bright
        ? 'rgba(210, 235, 255, 0.055)'
        : 'rgba(5, 10, 16, 0.09)';
      const by = h - y;
      g.beginPath();
      g.moveTo(y, by);
      g.lineTo(w - y, by);
      g.stroke();
    }
    g.restore();
  }

  /**
   * コーナーの45度継ぎ目（マイタージョイント）と金属ビス
   */
  private drawCornerJointsAndScrews(
    g: CanvasRenderingContext2D,
    mx: number,
    mt: number,
    mb: number,
  ): void {
    const w = WORLD_WIDTH;
    const h = WORLD_HEIGHT;
    const joints = [
      { x1: 0, y1: 0, x2: mx, y2: mt },
      { x1: w, y1: 0, x2: w - mx, y2: mt },
      { x1: 0, y1: h, x2: mx, y2: h - mb },
      { x1: w, y1: h, x2: w - mx, y2: h - mb },
    ];

    g.save();
    for (const j of joints) {
      // 継ぎ目の暗い溝
      g.strokeStyle = 'rgba(4, 9, 14, 0.65)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(j.x1, j.y1);
      g.lineTo(j.x2, j.y2);
      g.stroke();

      // 継ぎ目のエッジハイライト
      g.strokeStyle = 'rgba(185, 220, 245, 0.22)';
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(j.x1 + 1, j.y1);
      g.lineTo(j.x2 + 1, j.y2);
      g.stroke();
    }

    // コーナー付近のビス（4箇所）
    const screws = [
      { x: mx * 0.48, y: mt * 0.48, angle: 0.4 },
      { x: w - mx * 0.48, y: mt * 0.48, angle: 1.1 },
      { x: mx * 0.48, y: h - mb * 0.48, angle: 0.7 },
      { x: w - mx * 0.48, y: h - mb * 0.48, angle: 2.1 },
    ];
    for (const sc of screws) {
      // 座ぐりの影
      g.fillStyle = 'rgba(5, 10, 16, 0.65)';
      g.beginPath();
      g.arc(sc.x + 0.6, sc.y + 0.8, 3.8, 0, Math.PI * 2);
      g.fill();

      // ビス頭（金属グラデーション）
      const sg = g.createRadialGradient(sc.x - 1, sc.y - 1, 0.4, sc.x, sc.y, 3.5);
      sg.addColorStop(0, '#8ba3b8');
      sg.addColorStop(0.55, '#465a6e');
      sg.addColorStop(1, '#1c2834');
      g.fillStyle = sg;
      g.beginPath();
      g.arc(sc.x, sc.y, 3.4, 0, Math.PI * 2);
      g.fill();

      // 十字溝
      g.strokeStyle = 'rgba(10, 16, 22, 0.75)';
      g.lineWidth = 0.9;
      const dx = Math.cos(sc.angle) * 2.1;
      const dy = Math.sin(sc.angle) * 2.1;
      g.beginPath();
      g.moveTo(sc.x - dx, sc.y - dy);
      g.lineTo(sc.x + dx, sc.y + dy);
      g.moveTo(sc.x - dy, sc.y + dx);
      g.lineTo(sc.x + dy, sc.y - dx);
      g.stroke();
    }
    g.restore();
  }

  /**
   * 内側のゴムパッキン（艶消し黒のビード帯）とガラス面への落ち影
   */
  private drawRubberGasketAndShadow(
    g: CanvasRenderingContext2D,
    mx: number,
    mt: number,
    innerW: number,
    innerH: number,
  ): void {
    g.save();

    // ガラス側へ落ちる柔らかなシャドウ（上・左をやや強くして光源方向と整合）
    g.strokeStyle = 'rgba(2, 7, 14, 0.48)';
    g.lineWidth = 6;
    g.strokeRect(mx + 3, mt + 3, innerW - 6, innerH - 6);

    // ゴムパッキン本体（黒の艶消し帯: サッシ内側エッジに沿う 4.5px 幅）
    g.strokeStyle = '#0c1117';
    g.lineWidth = 4.5;
    g.strokeRect(mx - 1.5, mt - 1.5, innerW + 3, innerH + 3);

    // ゴムパッキンのごく微かな丸みハイライト（艶消し感を保ちつつ立体化）
    g.strokeStyle = 'rgba(130, 162, 190, 0.14)';
    g.lineWidth = 1;
    g.strokeRect(mx - 3.5, mt - 3.5, innerW + 7, innerH + 7);

    // アルミ内縁のシャープな金属エッジハイライト
    g.strokeStyle = 'rgba(190, 228, 255, 0.28)';
    g.lineWidth = 1.2;
    g.strokeRect(mx - 4.5, mt - 4.5, innerW + 9, innerH + 9);

    g.restore();
  }

  /**
   * 下枠（サッシ底部）の水溜まり反射
   */
  private drawBottomSillWaterReflection(
    g: CanvasRenderingContext2D,
    mx: number,
    mb: number,
    innerW: number,
  ): void {
    const sillY = WORLD_HEIGHT - mb;
    g.save();

    // ガラス下端とゴムパッキン境界に溜まる薄い水膜
    const puddleGrad = g.createLinearGradient(0, sillY - 3, 0, sillY + 8);
    puddleGrad.addColorStop(0, 'rgba(155, 225, 255, 0.22)');
    puddleGrad.addColorStop(0.4, 'rgba(110, 195, 240, 0.16)');
    puddleGrad.addColorStop(1, 'rgba(40, 90, 130, 0)');
    g.fillStyle = puddleGrad;
    g.fillRect(mx + 2, sillY - 2, innerW - 4, 10);

    // 水面に映り込む細長いボケ光の反射（寒色・暖色のハイライト筋）
    const reflections = [
      { x: mx + 36, w: 68, color: 'rgba(175, 232, 255, 0.34)' },
      { x: mx + 148, w: 92, color: 'rgba(140, 228, 255, 0.28)' },
      { x: mx + 266, w: 58, color: 'rgba(255, 214, 158, 0.22)' },
      { x: mx + 334, w: 46, color: 'rgba(170, 230, 255, 0.26)' },
    ];
    for (const ref of reflections) {
      const rg = g.createLinearGradient(ref.x, sillY, ref.x + ref.w, sillY);
      rg.addColorStop(0, 'rgba(255, 255, 255, 0)');
      rg.addColorStop(0.5, ref.color);
      rg.addColorStop(1, 'rgba(255, 255, 255, 0)');
      g.fillStyle = rg;
      g.fillRect(ref.x, sillY - 1.5, ref.w, 2.6);
    }

    // 下枠エッジの濡れた細線ハイライト
    g.strokeStyle = 'rgba(210, 244, 255, 0.32)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(mx + 4, sillY - 0.5);
    g.lineTo(WORLD_WIDTH - mx - 4, sillY - 0.5);
    g.stroke();

    g.restore();
  }
}
