import './style.css';
import { WORLD_HEIGHT, WORLD_WIDTH } from './core/PhysicsWorld';
import { GameUiState } from './model/GameTypes';
import { Renderer } from './view/Renderer';
import { GameViewModel } from './viewmodel/GameViewModel';

/**
 * DROP GOLF エントリポイント
 * DOM バインディング・ポインター座標正規化・ViewModel 購読・描画ループを担当。
 */
function bootstrap(): void {
  const canvas = document.getElementById('gameCanvas') as HTMLCanvasElement;
  const hud = document.getElementById('hud')!;
  const titleOverlay = document.getElementById('titleOverlay')!;
  const clearOverlay = document.getElementById('clearOverlay')!;
  const failOverlay = document.getElementById('failOverlay')!;

  const hudStageName = document.getElementById('hudStageName')!;
  const hudStageSub = document.getElementById('hudStageSub')!;
  const hudStrokes = document.getElementById('hudStrokes')!;
  const hudPar = document.getElementById('hudPar')!;
  const hudVol = document.getElementById('hudVol')!;
  const hudCrit = document.getElementById('hudCrit')!;
  const replayBadge = document.getElementById('replayBadge')!;

  const clearParLabel = document.getElementById('clearParLabel')!;
  const clearStageName = document.getElementById('clearStageName')!;
  const clearScore = document.getElementById('clearScore')!;
  const clearStrokes = document.getElementById('clearStrokes')!;
  const clearVolume = document.getElementById('clearVolume')!;
  const clearCombo = document.getElementById('clearCombo')!;
  const clearBest = document.getElementById('clearBest')!;

  const failTitle = document.getElementById('failTitle')!;
  const failDesc = document.getElementById('failDesc')!;

  const btnMute = document.getElementById('btnMute')!;
  const btnExportClip = document.getElementById('btnExportClip') as HTMLButtonElement;
  const stagePicker = document.getElementById('stagePicker')!;

  const vm = new GameViewModel();
  vm.attachCanvas(canvas);
  const renderer = new Renderer(canvas);

  // テストステージ 5 ホールのショートカットチップ生成
  for (let i = 0; i < vm.repository.getTotalStages(); i++) {
    const chip = document.createElement('button');
    chip.className = 'stage-chip';
    chip.textContent = `H${i + 1}`;
    chip.addEventListener('click', () => vm.startStage(i));
    stagePicker.appendChild(chip);
  }

  // ボタンイベント接続
  document.getElementById('btnStartStage')!.addEventListener('click', () => vm.startStage(0));
  document.getElementById('btnStartEndless')!.addEventListener('click', () => vm.startEndless());
  document.getElementById('btnRetry')!.addEventListener('click', () => vm.retryCurrent());
  document.getElementById('btnHome')!.addEventListener('click', () => vm.goToTitle());
  btnMute.addEventListener('click', () => vm.toggleMute());

  document.getElementById('btnNextHole')!.addEventListener('click', () => vm.nextHole());
  document.getElementById('btnReplay')!.addEventListener('click', () => vm.playReplay());
  document.getElementById('btnClearRetry')!.addEventListener('click', () => vm.retryCurrent());
  btnExportClip.addEventListener('click', () => {
    vm.exportClip();
  });

  document.getElementById('btnFailRetry')!.addEventListener('click', () => vm.retryCurrent());
  document.getElementById('btnFailHome')!.addEventListener('click', () => vm.goToTitle());

  // ポインター座標を仮想ワールド座標 (450x800) へ変換
  const toWorldPos = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * WORLD_WIDTH,
      y: ((e.clientY - rect.top) / rect.height) * WORLD_HEIGHT,
    };
  };

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    vm.onPointerDown(toWorldPos(e));
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!vm.aim.active) return;
    vm.onPointerMove(toWorldPos(e));
  });

  canvas.addEventListener('pointerup', (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    vm.onPointerUp();
  });

  canvas.addEventListener('pointercancel', () => {
    vm.onPointerCancel();
  });

  // ViewModel 状態購読 -> UI 更新
  const syncUi = (state: GameUiState) => {
    titleOverlay.classList.toggle('hidden', state.screen !== 'title');
    hud.classList.toggle('hidden', state.screen === 'title');
    clearOverlay.classList.toggle('hidden', state.screen !== 'cleared');
    failOverlay.classList.toggle('hidden', state.screen !== 'failed');
    replayBadge.classList.toggle('hidden', !state.isReplaying);

    hudStageName.textContent = state.stageName;
    hudStageSub.textContent = state.stageSubtitle;
    hudStrokes.textContent = `${state.strokes} / ${state.maxStrokes}`;
    hudPar.textContent = String(state.par);
    hudVol.textContent = `${state.dropletVolumeMl.toFixed(2)} mL`;
    const critPct = Math.min(999, Math.round(state.criticalRatio * 100));
    hudCrit.textContent = critPct >= 100 ? 'SLIDE!' : `${critPct}%`;
    hudCrit.style.color = critPct >= 100 ? '#ffe066' : '#eef8ff';

    btnMute.textContent = state.muted ? '🔇' : '🔊';

    if (state.screen === 'cleared') {
      clearParLabel.textContent = state.parLabel;
      clearStageName.textContent = state.stageName;
      clearScore.textContent = state.finalScore.toLocaleString();
      clearStrokes.textContent = `${state.strokes} / ${state.par}`;
      clearVolume.textContent = `${state.dropletVolumeMl.toFixed(2)} mL`;
      clearCombo.textContent = `${state.maxCombo}x`;
      clearBest.textContent = state.bestScore.toLocaleString();
      btnExportClip.disabled = !state.canExportClip;
      btnExportClip.style.opacity = state.canExportClip ? '1' : '0.45';
    }

    if (state.screen === 'failed') {
      if (state.failReason === 'dust') {
        failTitle.textContent = '水滴が消滅しました';
        failDesc.textContent = 'ホコリ領域に水分を奪われました。迂回するか、巨大化してから突破しましょう。';
      } else {
        failTitle.textContent = '規定打数オーバー';
        failDesc.textContent = `最大打数 (${state.maxStrokes}) 以内に排水溝へ届きませんでした。親水レールや連鎖を活用してみましょう。`;
      }
    }
  };

  vm.subscribe(syncUi);

  // 固定タイムステップ物理 + requestAnimationFrame 描画ループ
  const FIXED_DT = 1 / 60;
  let accumulator = 0;
  let lastTime = performance.now();

  const loop = (now: number) => {
    const frameDt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    accumulator += frameDt;

    while (accumulator >= FIXED_DT) {
      vm.tick(FIXED_DT);
      accumulator -= FIXED_DT;
    }

    renderer.render(vm, frameDt);
    requestAnimationFrame(loop);
  };

  requestAnimationFrame(loop);
}

bootstrap();
