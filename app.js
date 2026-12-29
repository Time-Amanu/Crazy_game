/* Crazy 54-Card Game — Poker-Table Frontend & Interactions */
(function () {
  'use strict';

  const Rules = window.CrazyRules;
  const AI = window.CrazyAI;
  const SFX = window.CrazySounds;

  const AVATAR_COLORS = ['#e11d48', '#2563eb', '#d97706', '#7c3aed', '#0891b2', '#059669'];
  const DEFAULT_BOT_NAMES = ['Nova', 'Atlas', 'Milo', 'Zara', 'Kai', 'Echo'];

  // Single easy-to-edit game title constant
  const GAME_TITLE = 'CRAZY';

  // ---------- Turn Timer Constants (Easy to tune during playtesting) ----------
  const TURN_CONFIG = {
    NORMAL_TURN_SECONDS: 15,
    POST_DRAW_SECONDS: 10,
    NO_PLAY_AUTOSKIP_SECONDS: 2,
  };

  function getPostDrawSeconds(normalSeconds) {
    if (normalSeconds >= 20) return 15;
    return 10;
  }

  // ---------- Setup Configuration State ----------
  const setupState = {
    preset: 'solo',
    playerCount: 4,
    handSize: Rules.getDefaultHandSize(4),
    handSizeAuto: true,
    direction: 'cw',
    turnTimerSeconds: 15,
    uiScale: 'normal',
    callCrazyEnabled: false,
    ruleMode: 'strict',
    seats: [],
  };

  function syncSeatsToCount(count, presetOverride) {
    const preset = presetOverride || setupState.preset;
    const prev = setupState.seats;
    const next = [];
    for (let i = 0; i < count; i++) {
      if (prev[i] && !presetOverride) {
        next.push(prev[i]);
      } else if (preset === 'pass') {
        next.push({ name: `Player ${i + 1}`, isHuman: true, difficulty: 'normal' });
      } else {
        next.push({
          name: i === 0 ? 'You' : DEFAULT_BOT_NAMES[(i - 1) % DEFAULT_BOT_NAMES.length],
          isHuman: i === 0,
          difficulty: i === 1 ? 'smart' : i === 2 ? 'normal' : 'easy',
        });
      }
    }
    setupState.seats = next;
  }
  syncSeatsToCount(4, 'solo');

  // ---------- Runtime Game State ----------
  let gameState = null;
  let viewerIndex = 0;
  let handSortMode = 'suit';
  let fastSpeed = false;
  let aiTimer = null;
  let crazyAiCheckTimer = null;
  let pendingWinTimer = null;
  let crazyBarRaf = null;
  let turnTimer = {
    active: false,
    kind: 'normal', // 'normal' | 'post_draw' | 'no_play'
    totalMs: 0,
    remainingMs: 0,
    lastTick: 0,
    paused: false,
    rafId: null,
  };
  let flashTags = {};
  let captionText = '';
  let sweepModalState = null;
  let isAnimating = false;

  // ---------- DOM Cache ----------
  const $ = (id) => document.getElementById(id);

  const el = {
    appRoot: $('app'),
    titleScreen: $('title-screen'),
    titleHeading: $('title-heading'),
    setupHeading: $('setup-heading'),
    btnQuickPlay: $('btn-quick-play'),
    btnCustomMatch: $('btn-custom-match'),
    btnTitleRules: $('btn-title-rules'),
    btnSetupBack: $('btn-setup-back'),
    setupScreen: $('setup-screen'),
    gameScreen: $('game-screen'),
    eventBanner: $('event-banner'),
    toastContainer: $('toast-container'),
    fxLayer: $('fx-layer'),
    confettiCanvas: $('confetti-canvas'),
    tableStage: $('table-stage'),

    // Setup
    presetBtns: $('preset-buttons'),
    pcPills: $('player-count-pills'),
    lobbyBustHint: $('lobby-bust-hint'),
    hsDisplay: $('hand-size-display'),
    hsAutoBadge: $('hand-size-auto-badge'),
    btnHsMinus: $('btn-hs-minus'),
    btnHsPlus: $('btn-hs-plus'),
    btnHsAuto: $('btn-hs-auto'),
    dirBtns: $('direction-buttons'),
    timerBtns: $('timer-buttons'),
    ccToggleBtns: $('cc-toggle-buttons'),
    ccToggleHint: $('cc-toggle-hint'),
    modeSubGroup: $('mode-sub-group'),
    modeBtns: $('mode-buttons'),
    modeHint: $('mode-hint'),
    seatList: $('seat-config-list'),
    btnStart: $('btn-start-game'),
    btnSetupRules: $('btn-setup-rules'),

    // Minimal Top HUD
    btnSettings: $('btn-settings'),
    hudRound: $('hud-round'),
    btnScoreboard: $('btn-scoreboard'),
    hudScoreSummary: $('hud-score-summary'),
    btnSpeed: $('btn-speed'),
    btnSound: $('btn-sound'),

    // Table
    opponentsLayer: $('opponents-layer'),
    penaltyBanner: $('penalty-banner'),
    bustWarningBanner: $('bust-warning-banner'),
    drawPileBtn: $('draw-pile-btn'),
    drawCount: $('draw-count'),
    suitPill: $('suit-pill'),
    suitMedallionIcon: $('suit-medallion-icon'),
    suitMedallionLabel: $('suit-medallion-label'),
    dirIndicator: $('direction-indicator'),
    neutralizedBadge: $('neutralized-badge'),
    openingBadge: $('opening-badge'),
    discardZone: $('discard-zone'),
    discardStack: $('discard-stack'),
    turnCaption: $('turn-caption'),

    // Discard inspection popover
    discardPopover: $('discard-popover'),
    dpTitle: $('dp-title'),
    dpSubtitle: $('dp-subtitle'),
    dpCards: $('dp-cards'),
    dpClose: $('dp-close'),

    // Scoreboard popover
    scoreboardPopover: $('scoreboard-popover'),
    hudScoreboardList: $('hud-scoreboard-list'),
    btnSbClose: $('btn-sb-close'),

    // Settings & Log drawers
    settingsDrawer: $('settings-drawer'),
    btnSettingsClose: $('btn-settings-close'),
    drawerScaleToggle: $('drawer-scale-toggle'),
    drawerTimerToggle: $('drawer-timer-toggle'),
    drawerCcToggle: $('drawer-cc-toggle'),
    drawerModeWrap: $('drawer-mode-wrap'),
    drawerModeToggle: $('drawer-mode-toggle'),
    drawerModeHint: $('drawer-mode-hint'),
    btnOpenRules: $('btn-open-rules'),
    btnOpenLog: $('btn-open-log'),
    btnNewSetup: $('btn-new-setup'),
    btnBackMenu: $('btn-back-menu'),
    logDrawer: $('log-drawer'),
    logList: $('log-list'),
    btnLogClose: $('btn-log-close'),

    // Bottom Dock
    humanNameplate: $('human-nameplate'),
    activePlayerDot: $('active-player-dot'),
    humanName: $('human-name'),
    humanWins: $('human-wins'),
    humanCardCount: $('human-card-count'),
    humanTurnStatus: $('human-turn-status'),
    noPlayPill: $('no-play-pill'),
    humanTimerText: $('human-timer-text'),
    humanTimerBar: $('human-timer-bar'),
    btnSortSuit: $('btn-sort-suit'),
    btnSortRank: $('btn-sort-rank'),
    playerHand: $('player-hand'),

    // Right-Docked Compact Actions
    btnDrawAction: $('btn-draw-action'),
    btnEndTurn: $('btn-end-turn'),
    btnSweepAction: $('btn-sweep-action'),
    btnLastCard: $('btn-last-card'),
    btnFinalizeWin: $('btn-finalize-win'),
    btnCallCrazy: $('btn-call-crazy'),
    crazyTimerBar: $('crazy-timer-bar'),

    // Modals
    suitModal: $('suit-modal'),
    sweepModal: $('sweep-modal'),
    sweepSuitTabs: $('sweep-suit-tabs'),
    sweepTableTop: $('sweep-table-top'),
    sweepTableSuit: $('sweep-table-suit'),
    sweepTypeBadge: $('sweep-type-badge'),
    sweepSuitCards: $('sweep-suit-cards'),
    sweepBonusSection: $('sweep-bonus-section'),
    sweepBonusCards: $('sweep-bonus-cards'),
    sweepHonorSection: $('sweep-honor-section'),
    sweepOtherCards: $('sweep-other-cards'),
    sweepBottomPicker: $('sweep-bottom-picker'),
    sweepTopPicker: $('sweep-top-picker'),
    sweepEffectPreview: $('sweep-effect-preview'),
    sweepValidationMsg: $('sweep-validation-msg'),
    btnSweepClose: $('btn-sweep-close'),
    btnSweepCancel: $('btn-sweep-cancel'),
    btnSweepPlaySingle: $('btn-sweep-play-single'),
    btnSweepConfirm: $('btn-sweep-confirm'),

    passCurtain: $('pass-curtain'),
    passTitle: $('pass-title'),
    passSub: $('pass-sub'),
    passLastMove: $('pass-last-move'),
    btnPassCrazy: $('btn-pass-crazy'),
    btnPassReady: $('btn-pass-ready'),

    roundOverModal: $('round-over-modal'),
    roTitle: $('ro-title'),
    roSub: $('ro-sub'),
    roScoreboard: $('ro-scoreboard'),
    roNextNote: $('ro-next-note'),
    btnRoSetup: $('btn-ro-setup'),
    btnRoNext: $('btn-ro-next'),

    rulesModal: $('rules-modal'),
    btnRulesClose: $('btn-rules-close'),
    btnRulesOk: $('btn-rules-ok'),
  };

  // ---------- Timers & Helpers ----------

  function clearTimers() {
    clearTimeout(aiTimer); aiTimer = null;
    clearTimeout(crazyAiCheckTimer); crazyAiCheckTimer = null;
    clearTimeout(pendingWinTimer); pendingWinTimer = null;
    if (crazyBarRaf) { cancelAnimationFrame(crazyBarRaf); crazyBarRaf = null; }
    el.crazyTimerBar.style.transform = 'scaleX(0)';
    stopTurnTimer();
  }

  function stopTurnTimer() {
    turnTimer.active = false;
    turnTimer.paused = false;
    if (turnTimer.rafId) { cancelAnimationFrame(turnTimer.rafId); turnTimer.rafId = null; }
    el.humanTimerBar.style.transform = 'scaleX(0)';
    el.humanTimerBar.classList.remove('is-amber', 'is-red', 'is-paused');
    el.humanTimerText.classList.add('hidden');
    el.humanTimerText.classList.remove('is-amber', 'is-red');
    el.noPlayPill.classList.add('hidden');
  }

  function pauseTurnTimer() {
    if (!turnTimer.active) return;
    turnTimer.paused = true;
    el.humanTimerBar.classList.add('is-paused');
  }

  function resumeTurnTimer() {
    if (!turnTimer.active) return;
    turnTimer.paused = false;
    turnTimer.lastTick = performance.now();
    el.humanTimerBar.classList.remove('is-paused');
  }

  function startTurnTimer(seconds, kind) {
    stopTurnTimer();
    if (!seconds || seconds <= 0) {
      // Timer OFF (still allow Strict Mode no-play auto-skip of 2s if kind === 'no_play')
      if (kind !== 'no_play') return;
      seconds = TURN_CONFIG.NO_PLAY_AUTOSKIP_SECONDS;
    }
    turnTimer.active = true;
    turnTimer.kind = kind;
    turnTimer.totalMs = seconds * 1000;
    turnTimer.remainingMs = seconds * 1000;
    turnTimer.lastTick = performance.now();
    turnTimer.paused = !el.sweepModal.classList.contains('hidden') || !el.suitModal.classList.contains('hidden');

    el.humanTimerText.classList.remove('hidden');
    el.noPlayPill.classList.toggle('hidden', kind !== 'no_play');

    function tick(now) {
      if (!turnTimer.active || !gameState || gameState.phase !== 'playing') {
        stopTurnTimer();
        return;
      }
      if (!turnTimer.paused) {
        const dt = now - turnTimer.lastTick;
        turnTimer.remainingMs = Math.max(0, turnTimer.remainingMs - dt);
      }
      turnTimer.lastTick = now;

      const ratio = turnTimer.totalMs > 0 ? turnTimer.remainingMs / turnTimer.totalMs : 0;
      const secsLeft = Math.ceil(turnTimer.remainingMs / 1000);
      const isRed = turnTimer.remainingMs <= 3000;
      const isAmber = !isRed && turnTimer.remainingMs <= 5000;

      el.humanTimerBar.style.transform = `scaleX(${ratio})`;
      el.humanTimerBar.classList.toggle('is-amber', isAmber);
      el.humanTimerBar.classList.toggle('is-red', isRed);
      el.humanTimerBar.classList.toggle('is-paused', turnTimer.paused);
      el.humanTimerText.textContent = `${secsLeft}s`;
      el.humanTimerText.classList.toggle('is-amber', isAmber);
      el.humanTimerText.classList.toggle('is-red', isRed);

      if (turnTimer.remainingMs <= 0) {
        const expiredKind = turnTimer.kind;
        stopTurnTimer();
        onTurnTimerExpired(expiredKind);
        return;
      }
      turnTimer.rafId = requestAnimationFrame(tick);
    }
    turnTimer.rafId = requestAnimationFrame(tick);
  }

  function onTurnTimerExpired(kind) {
    if (!gameState || gameState.phase !== 'playing' || gameState.currentPlayerIndex !== viewerIndex) return;
    if (kind === 'post_draw' || kind === 'no_play') {
      handleEndTurn();
      return;
    }
    // Normal turn timeout: auto-draw 1 card (or penalty stack) and immediately end turn
    const res = Rules.forceTimeoutDrawAndEnd(gameState, viewerIndex);
    if (!res.ok) return;
    SFX.drawCard();
    for (let i = 0; i < Math.min(res.drawnCount, 6); i++) {
      animateFlyCard(null, el.drawPileBtn, el.playerHand, i * 80);
    }
    if (res.reshuffled) triggerReshuffleFX();
    showToast(`Time expired — drew ${res.drawnCount} card${res.drawnCount === 1 ? '' : 's'} & turn ended.`, 'warn');
    captionText = gameState.log[0]?.text || '';
    if (res.won && gameState.phase === 'round_over') {
      if (res.busted) triggerReshuffleFX();
      SFX.win();
      renderAll();
      showRoundOverModal();
      return;
    }
    if (res.busted) {
      SFX.crazyBust();
      shakeTable();
      triggerReshuffleFX();
      flashBanner(`BUSTED! #${res.bustRank}`, 'danger');
    }
    renderAll();
    onTurnEntered();
  }

  function speedMs(ms) {
    return fastSpeed ? Math.round(ms * 0.5) : ms;
  }

  function showToast(text, kind) {
    const t = document.createElement('div');
    t.className = `toast ${kind ? 'toast-' + kind : ''}`;
    t.textContent = text;
    el.toastContainer.appendChild(t);
    setTimeout(() => {
      t.style.opacity = '0';
      t.style.transition = 'opacity 0.2s ease';
      setTimeout(() => t.remove(), 220);
    }, 2400);
  }

  let bannerTimer = null;
  function flashBanner(text, variant) {
    clearTimeout(bannerTimer);
    el.eventBanner.className = `event-banner ${variant || ''}`;
    el.eventBanner.textContent = text;
    void el.eventBanner.offsetWidth;
    el.eventBanner.classList.remove('hidden');
    bannerTimer = setTimeout(() => el.eventBanner.classList.add('hidden'), speedMs(1050));
  }

  function shakeTable() {
    el.tableStage.classList.remove('shake');
    void el.tableStage.offsetWidth;
    el.tableStage.classList.add('shake');
    setTimeout(() => el.tableStage.classList.remove('shake'), 400);
  }

  function setFlashTag(playerIdx, text, kind) {
    flashTags[playerIdx] = { text, kind: kind || '' };
    renderOpponents();
    setTimeout(() => {
      if (flashTags[playerIdx] && flashTags[playerIdx].text === text) {
        delete flashTags[playerIdx];
        renderOpponents();
      }
    }, speedMs(1500));
  }

  function getBustGlowClass(cardCount) {
    const limit = Rules.getBustLimit(gameState.players.length);
    if (!limit) return '';
    if (cardCount >= limit - 1) return 'is-bust-danger';
    if (cardCount >= limit - 2) return 'is-bust-warn';
    return '';
  }

  // ---------- Card DOM Factory ----------

  function getCardPowerBadge(card) {
    if (Rules.isJoker(card) || card.rank === '8' || card.rank === 'J') return { label: 'SWITCH', cls: 'tag-switch' };
    if (card.rank === '5') return { label: 'SKIP', cls: 'tag-skip' };
    if (card.rank === '7') return { label: 'SWEEP', cls: 'tag-sweep' };
    if (Rules.isAceOfSpades(card)) return { label: '+5', cls: 'tag-attack' };
    if (card.rank === '2') return { label: '+2', cls: 'tag-attack' };
    return null;
  }

  function createCardElement(card, extraClass) {
    const div = document.createElement('div');
    if (Rules.isJoker(card)) {
      const colorCls = card.jokerColor === 'red' ? 'joker-red' : 'joker-black';
      div.className = `card card-joker ${colorCls} ${extraClass || ''}`;
      div.innerHTML = `
        <div class="card-corner"><span class="card-rank">JK</span><span class="card-suit-sm">★</span></div>
        <div class="card-center"><span class="joker-art">${card.jokerColor === 'red' ? '🃏' : '♛'}</span><span class="joker-label">JOKER</span></div>
        <span class="card-power-tag tag-switch">SWITCH</span>
        <div class="card-corner bottom"><span class="card-rank">JK</span><span class="card-suit-sm">★</span></div>
      `;
    } else {
      const meta = Rules.SUIT_META[card.suit];
      const badge = getCardPowerBadge(card);
      div.className = `card ${meta.color} ${extraClass || ''}`;
      div.innerHTML = `
        <div class="card-corner"><span class="card-rank">${card.rank}</span><span class="card-suit-sm">${meta.symbol}</span></div>
        <div class="card-center"><span class="card-suit-lg">${meta.symbol}</span></div>
        ${badge ? `<span class="card-power-tag ${badge.cls}">${badge.label}</span>` : ''}
        <div class="card-corner bottom"><span class="card-rank">${card.rank}</span><span class="card-suit-sm">${meta.symbol}</span></div>
      `;
    }
    div.dataset.cardId = card.id;
    return div;
  }

  function createCardBackElement() {
    const div = document.createElement('div');
    div.className = 'card card-back';
    div.innerHTML = `<div class="card-back-inner"><span class="back-emblem">✦</span></div>`;
    return div;
  }

  function animateFlyCard(cardOrBack, fromEl, toEl, delayMs) {
    if (!fromEl || !toEl) return;
    const sr = fromEl.getBoundingClientRect();
    const er = toEl.getBoundingClientRect();
    if (!sr.width || !er.width) return;

    const fly = cardOrBack ? createCardElement(cardOrBack) : createCardBackElement();
    fly.style.position = 'fixed';
    fly.style.left = `${sr.left + sr.width / 2}px`;
    fly.style.top = `${sr.top + sr.height / 2}px`;
    fly.style.margin = '0';
    fly.style.transform = 'translate(-50%, -50%) scale(0.8)';
    fly.style.pointerEvents = 'none';
    fly.style.zIndex = '82';
    el.fxLayer.appendChild(fly);

    const dur = speedMs(240);
    setTimeout(() => {
      fly.style.transition = `all ${dur}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      fly.style.left = `${er.left + er.width / 2}px`;
      fly.style.top = `${er.top + er.height / 2}px`;
      fly.style.transform = `translate(-50%, -50%) rotate(${(Math.random() * 10 - 5).toFixed(1)}deg) scale(1)`;
      setTimeout(() => {
        fly.style.opacity = '0';
        setTimeout(() => fly.remove(), 110);
      }, Math.max(40, dur - 40));
    }, delayMs || 10);
  }

  function getSeatAnchorEl(playerIdx) {
    if (playerIdx === viewerIndex) return el.playerHand;
    return el.opponentsLayer.querySelector(`[data-player-index="${playerIdx}"]`);
  }

  // ---------- Confetti ----------
  let confettiAnim = null;
  function launchConfetti() {
    const canvas = el.confettiCanvas;
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const colors = ['#e5b84b', '#22c55e', '#0ea5e9', '#ef4444', '#ffffff'];
    const particles = Array.from({ length: 100 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * canvas.height * 0.3,
      r: 4 + Math.random() * 5,
      vx: (Math.random() - 0.5) * 4,
      vy: 2.5 + Math.random() * 4.5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.16,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));
    const start = performance.now();
    function frame(now) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = 0;
      for (const p of particles) {
        p.x += p.vx; p.y += p.vy; p.vy += 0.06; p.rot += p.vrot;
        if (p.y < canvas.height + 24) alive++;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.color; ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r * 0.6);
        ctx.restore();
      }
      if (alive > 0 && now - start < 3800) confettiAnim = requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    if (confettiAnim) cancelAnimationFrame(confettiAnim);
    confettiAnim = requestAnimationFrame(frame);
  }

  // ---------- SETUP SCREEN UI ----------

  function applyUiScale(scale) {
    setupState.uiScale = scale;
    el.appRoot.classList.remove('scale-compact', 'scale-large');
    if (scale === 'compact') el.appRoot.classList.add('scale-compact');
    if (scale === 'large') el.appRoot.classList.add('scale-large');
    el.drawerScaleToggle.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.scale === scale);
    });
    if (gameState) renderPlayerDock();
  }

  function applyTurnTimerSetting(secs) {
    setupState.turnTimerSeconds = secs;
    TURN_CONFIG.NORMAL_TURN_SECONDS = secs;
    TURN_CONFIG.POST_DRAW_SECONDS = secs > 0 ? getPostDrawSeconds(secs) : 0;
    el.timerBtns.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.timer) === secs);
    });
    el.drawerTimerToggle.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.timer) === secs);
    });
  }

  function showTitleScreen() {
    clearTimers();
    closeDiscardPopover();
    el.settingsDrawer.classList.add('hidden');
    el.logDrawer.classList.add('hidden');
    el.scoreboardPopover.classList.add('hidden');
    el.suitModal.classList.add('hidden');
    el.sweepModal.classList.add('hidden');
    el.roundOverModal.classList.add('hidden');
    el.passCurtain.classList.add('hidden');
    el.gameScreen.classList.add('hidden');
    el.setupScreen.classList.add('hidden');
    el.titleScreen.classList.remove('hidden');
  }

  function launchQuickPlay1v1() {
    setupState.preset = 'solo';
    setupState.playerCount = 2;
    setupState.handSize = Rules.getDefaultHandSize(2);
    setupState.handSizeAuto = true;
    setupState.direction = 'cw';
    setupState.callCrazyEnabled = false;
    setupState.ruleMode = 'strict';
    syncSeatsToCount(2, 'solo');
    applyTurnTimerSetting(15);
    startMatch();
  }

  function renderSetupScreen() {
    el.pcPills.querySelectorAll('.pill-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.count) === setupState.playerCount);
    });
    el.timerBtns.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.timer) === setupState.turnTimerSeconds);
    });
    const limit = Rules.getBustLimit(setupState.playerCount);
    el.lobbyBustHint.textContent = limit
      ? `Bust limit: ${limit} · Start: ${setupState.handSize}`
      : `No bust limit (1v1) · Start: ${setupState.handSize}`;

    el.hsDisplay.textContent = setupState.handSize;
    el.hsAutoBadge.classList.toggle('hidden', !setupState.handSizeAuto);
    el.presetBtns.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.preset === setupState.preset));
    el.dirBtns.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.dir === setupState.direction));

    el.ccToggleBtns.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', (b.dataset.cc === 'on') === setupState.callCrazyEnabled);
    });
    el.ccToggleHint.textContent = setupState.callCrazyEnabled
      ? 'ON — Last Card callout & Call Crazy! active.'
      : 'OFF — Automatic rules, fast turns.';
    el.modeSubGroup.classList.toggle('hidden', !setupState.callCrazyEnabled);
    el.modeBtns.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === setupState.ruleMode));
    el.modeHint.textContent = setupState.ruleMode === 'honor'
      ? 'Honor: Any illegal move, skipped turn, or missed Last Card can be called out.'
      : 'Strict: Only missed Last Card callouts can be challenged.';

    const DIFF_CYCLE = ['easy', 'normal', 'smart'];
    el.seatList.innerHTML = '';
    setupState.seats.forEach((seat, idx) => {
      const row = document.createElement('div');
      row.className = 'seat-row';

      const dot = document.createElement('div');
      dot.className = 'seat-avatar-dot';
      dot.style.background = AVATAR_COLORS[idx % AVATAR_COLORS.length];
      dot.textContent = idx + 1;

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'seat-name-input';
      nameInput.value = seat.name;
      nameInput.maxLength = 16;
      nameInput.addEventListener('input', () => { seat.name = nameInput.value.trim() || `Player ${idx + 1}`; });

      const roleToggle = document.createElement('div');
      roleToggle.className = 'seat-pill-toggle';
      const hBtn = document.createElement('button');
      hBtn.type = 'button';
      hBtn.className = `seat-pill-btn ${seat.isHuman ? 'active' : ''}`;
      hBtn.textContent = 'Human';
      hBtn.addEventListener('click', () => { seat.isHuman = true; renderSetupScreen(); });
      const bBtn = document.createElement('button');
      bBtn.type = 'button';
      bBtn.className = `seat-pill-btn ${!seat.isHuman ? 'active' : ''}`;
      bBtn.textContent = 'Bot';
      bBtn.addEventListener('click', () => { seat.isHuman = false; renderSetupScreen(); });
      roleToggle.append(hBtn, bBtn);

      const diffBtn = document.createElement('button');
      diffBtn.type = 'button';
      diffBtn.className = 'seat-diff-btn';
      diffBtn.textContent = seat.difficulty;
      diffBtn.title = 'Click to change bot difficulty';
      diffBtn.style.visibility = seat.isHuman ? 'hidden' : 'visible';
      diffBtn.addEventListener('click', () => {
        const nextIdx = (DIFF_CYCLE.indexOf(seat.difficulty) + 1) % DIFF_CYCLE.length;
        seat.difficulty = DIFF_CYCLE[nextIdx];
        renderSetupScreen();
      });

      row.append(dot, nameInput, roleToggle, diffBtn);
      el.seatList.appendChild(row);
    });
  }

  function setPlayerCount(count) {
    const clamped = Math.max(2, Math.min(6, count));
    setupState.playerCount = clamped;
    if (setupState.handSizeAuto) setupState.handSize = Rules.getDefaultHandSize(clamped);
    else setupState.handSize = Math.min(setupState.handSize, Math.floor(50 / clamped));
    syncSeatsToCount(clamped);
    renderSetupScreen();
  }

  function startMatch() {
    SFX.unlock();
    SFX.shuffle();
    clearTimers();
    flashTags = {};
    closeDiscardPopover();

    gameState = Rules.createGameState({
      players: setupState.seats.map((s, i) => ({
        id: `p${i}`, name: s.name || `Player ${i + 1}`, isHuman: s.isHuman, difficulty: s.difficulty,
      })),
      handSize: setupState.handSize,
      direction: setupState.direction,
      callCrazyEnabled: setupState.callCrazyEnabled,
      ruleMode: setupState.ruleMode,
    });

    const firstHuman = gameState.players.findIndex((p) => p.isHuman);
    viewerIndex = firstHuman >= 0 ? firstHuman : 0;
    captionText = gameState.log[0]?.text || 'Match started!';
    el.titleScreen.classList.add('hidden');
    el.setupScreen.classList.add('hidden');
    el.gameScreen.classList.remove('hidden');
    el.roundOverModal.classList.add('hidden');

    renderAll();
    onTurnEntered();
  }

  // ---------- RENDERING ----------

  function isMultiHuman() {
    return gameState.players.filter((p) => p.isHuman).length >= 2;
  }

  function renderAll() {
    if (!gameState) return;
    renderHUD();
    renderSettingsDrawer();
    renderOpponents();
    renderCenter();
    renderPlayerDock();
    renderLog();
  }

  function renderHUD() {
    el.hudRound.textContent = `R${gameState.roundNumber}`;
    el.btnSpeed.textContent = fastSpeed ? '2×' : '1×';
    el.btnSound.textContent = SFX.isMuted() ? '🔇' : '🔊';

    const topWinner = gameState.players.slice().sort((a, b) => b.roundsWon - a.roundsWon)[0];
    el.hudScoreSummary.textContent =
      topWinner && topWinner.roundsWon > 0
        ? `${topWinner.name}: ${topWinner.roundsWon}W`
        : 'Scores';

    // Scoreboard popover rows
    el.hudScoreboardList.innerHTML = '';
    gameState.players
      .slice()
      .sort((a, b) => b.roundsWon - a.roundsWon || a.hand.length - b.hand.length)
      .forEach((p) => {
        const row = document.createElement('div');
        row.className = 'hud-sb-row';
        row.innerHTML = `<span>${p.name}</span><span>${p.hand.length} cards · <strong>${p.roundsWon}W</strong></span>`;
        el.hudScoreboardList.appendChild(row);
      });
  }

  function renderSettingsDrawer() {
    if (!gameState) return;
    el.drawerCcToggle.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', (b.dataset.cc === 'on') === gameState.callCrazyEnabled);
    });
    el.drawerTimerToggle.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.timer) === setupState.turnTimerSeconds);
    });
    el.drawerScaleToggle.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.scale === setupState.uiScale);
    });
    el.drawerModeWrap.classList.toggle('hidden', !gameState.callCrazyEnabled);
    el.drawerModeToggle.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === gameState.ruleMode);
    });
    el.drawerModeHint.textContent =
      gameState.ruleMode === 'honor'
        ? 'Honor: Any illegal move, skipped turn, or missed Last Card can be called out.'
        : 'Strict: Legal cards highlighted; only missed Last Card callouts can be challenged.';
  }

  function computeSeatCoords(totalOpponents) {
    // Clean perimeter positions hugging the outer oval poker rail with top clearance
    const layouts = {
      1: [{ x: 50, y: -3 }],
      2: [{ x: 20, y: 10 }, { x: 80, y: 10 }],
      3: [{ x: 5, y: 48 }, { x: 50, y: -3 }, { x: 95, y: 48 }],
      4: [{ x: 5, y: 52 }, { x: 28, y: 3 }, { x: 72, y: 3 }, { x: 95, y: 52 }],
      5: [{ x: 5, y: 54 }, { x: 18, y: 10 }, { x: 50, y: -3 }, { x: 82, y: 10 }, { x: 95, y: 54 }],
    };
    return layouts[totalOpponents] || layouts[3];
  }

  function renderOpponents() {
    el.opponentsLayer.innerHTML = '';
    const n = gameState.players.length;
    const opps = [];
    for (let step = 1; step < n; step++) opps.push((viewerIndex + step) % n);
    const coords = computeSeatCoords(opps.length);

    opps.forEach((pIdx, slotIdx) => {
      const p = gameState.players[pIdx];
      const pos = coords[slotIdx];
      const isActive = pIdx === gameState.currentPlayerIndex && gameState.phase !== 'round_over' && !p.eliminated;
      const bustCls = p.eliminated ? 'is-eliminated' : getBustGlowClass(p.hand.length);

      const seat = document.createElement('div');
      seat.className = `opp-seat ${isActive ? 'is-active' : ''} ${bustCls}`;
      seat.style.left = `${pos.x}%`;
      seat.style.top = `${pos.y}%`;
      seat.dataset.playerIndex = pIdx;

      const fan = document.createElement('div');
      fan.className = 'opp-fan';
      const showCount = p.eliminated ? 0 : Math.min(p.hand.length, 7);
      for (let i = 0; i < showCount; i++) {
        const mb = document.createElement('div');
        mb.className = 'mini-back';
        fan.appendChild(mb);
      }
      if (!p.eliminated && p.hand.length > 7) {
        const more = document.createElement('span');
        more.className = 'mini-more';
        more.textContent = `+${p.hand.length - 7}`;
        fan.appendChild(more);
      }

      const badge = document.createElement('div');
      badge.className = 'opp-badge';

      const avatar = document.createElement('div');
      avatar.className = 'opp-avatar';
      avatar.style.background = AVATAR_COLORS[p.colorIndex % AVATAR_COLORS.length];
      avatar.textContent = p.name.slice(0, 1).toUpperCase();

      const info = document.createElement('div');
      info.className = 'opp-info';
      info.innerHTML = p.eliminated
        ? `<span class="opp-name">${p.name}</span><span class="opp-wins" style="color:#fca5a5;">BUSTED #${p.bustRank}</span>`
        : `<span class="opp-name">${p.name}</span><span class="opp-wins">🏆 ${p.roundsWon}</span>`;

      const count = document.createElement('span');
      count.className = 'count-badge';
      count.textContent = p.eliminated ? 'OUT' : p.hand.length;

      badge.append(avatar, info, count);
      seat.append(fan, badge);

      if (flashTags[pIdx]) {
        const tag = document.createElement('div');
        tag.className = `opp-flash-tag ${flashTags[pIdx].kind}`;
        tag.textContent = flashTags[pIdx].text;
        seat.appendChild(tag);
      }

      el.opponentsLayer.appendChild(seat);
    });
  }

  let prevRenderedSuit = null;
  function renderCenter() {
    const oval = el.tableStage.querySelector('.table-oval');
    if (oval) oval.classList.toggle('is-1v1', gameState.players.length === 2);

    el.drawCount.textContent = `${gameState.drawPile.length} left`;
    const isHumanTurn =
      gameState.players[viewerIndex]?.isHuman &&
      gameState.currentPlayerIndex === viewerIndex &&
      gameState.phase === 'playing' &&
      gameState.pendingWinIndex === null;
    el.drawPileBtn.classList.toggle('can-draw', isHumanTurn);

    // 4. Attack Stack Alert Badge
    if (gameState.pendingPenalty && gameState.pendingPenalty.amount > 0) {
      const pen = gameState.pendingPenalty;
      el.penaltyBanner.classList.remove('hidden');
      el.penaltyBanner.querySelector('.penalty-amount').textContent = `+${pen.amount}`;
      el.penaltyBanner.querySelector('.penalty-desc').textContent = pen.requiresTwoOfSpades
        ? 'INCOMING · Counter 2♠'
        : 'INCOMING · Counter any 2';
    } else {
      el.penaltyBanner.classList.add('hidden');
    }

    // Bust Grace Period Warning Banner
    const limit = Rules.getBustLimit(gameState.players.length);
    const activeP = gameState.players[gameState.currentPlayerIndex];
    const showBustBanner =
      !!limit &&
      gameState.phase === 'playing' &&
      activeP &&
      !activeP.eliminated &&
      activeP.hand.length >= limit;
    el.bustWarningBanner.classList.toggle('hidden', !showBustBanner);
    if (showBustBanner) {
      const who = gameState.currentPlayerIndex === viewerIndex ? 'BUST WARNING' : `BUST WARNING (${activeP.name})`;
      el.bustWarningBanner.textContent = `⚠ ${who} — Drop below ${limit} cards this turn or lose!`;
    }

    // 3. Active Suit & Direction Indicator
    const suit = gameState.activeSuit;
    if (suit && Rules.SUIT_META[suit]) {
      const meta = Rules.SUIT_META[suit];
      el.suitPill.className = `suit-pill suit-${suit}`;
      el.suitMedallionIcon.textContent = meta.symbol;
      el.suitMedallionLabel.textContent = meta.label;
      if (prevRenderedSuit && prevRenderedSuit !== suit) {
        el.suitPill.classList.add('pop');
        setTimeout(() => el.suitPill.classList.remove('pop'), 320);
      }
    } else {
      el.suitPill.className = 'suit-pill suit-none';
      el.suitMedallionIcon.textContent = '★';
      el.suitMedallionLabel.textContent = 'Open';
    }
    prevRenderedSuit = suit;

    el.dirIndicator.textContent = gameState.direction === 'cw' ? '↻ CW' : '↺ CCW';
    el.neutralizedBadge.textContent = 'Switcher Cooldown';
    el.neutralizedBadge.classList.toggle(
      'hidden',
      !(gameState.switcherCooldownActive && !gameState.isOpeningPlayPending && gameState.discardPile.length > 0)
    );
    el.openingBadge.classList.toggle('hidden', !gameState.isOpeningPlayPending);

    // 2. Discard pile (natural angle slight fan)
    el.discardStack.innerHTML = '';
    if (!gameState.discardPile.length) {
      const empty = document.createElement('div');
      empty.className = 'discard-empty';
      empty.textContent = 'Play First Card';
      el.discardStack.appendChild(empty);
    } else {
      const slice = gameState.discardPile.slice(-3);
      slice.forEach((card, i) => {
        const cEl = createCardElement(card);
        const offset = slice.length - 1 - i;
        const rot = offset === 0 ? 1.5 : offset === 1 ? -6 : 5;
        const dx = offset === 0 ? 0 : offset === 1 ? -4 : 5;
        const dy = offset === 0 ? 0 : offset === 1 ? 2 : -2;
        cEl.style.transform = `translate(${dx}px, ${dy}px) rotate(${rot}deg)`;
        if (offset > 0) cEl.style.filter = 'brightness(0.88)';
        el.discardStack.appendChild(cEl);
      });
    }

    el.turnCaption.textContent = captionText;
  }

  function renderPlayerDock() {
    const viewer = gameState.players[viewerIndex];
    if (!viewer) return;

    const isMyTurn =
      viewer.isHuman &&
      gameState.currentPlayerIndex === viewerIndex &&
      gameState.phase === 'playing' &&
      gameState.pendingWinIndex === null;

    const isHonorActive = gameState.callCrazyEnabled && gameState.ruleMode === 'honor';

    el.humanName.textContent = viewer.name;
    el.humanWins.textContent = `🏆 ${viewer.roundsWon}`;
    el.humanCardCount.textContent = viewer.hand.length;
    el.humanNameplate.className = `human-nameplate ${getBustGlowClass(viewer.hand.length)}`;
    el.activePlayerDot.classList.toggle('active', isMyTurn);

    if (gameState.pendingWinIndex !== null) {
      el.humanTurnStatus.textContent = 'Pending Win';
      el.humanTurnStatus.className = 'turn-status-pill';
    } else if (isMyTurn) {
      el.humanTurnStatus.textContent = gameState.pendingPenalty
        ? `+${gameState.pendingPenalty.amount} Stack`
        : gameState.hasDrawnThisTurn
          ? 'Play or End'
          : 'Your Turn';
      el.humanTurnStatus.className = 'turn-status-pill';
    } else {
      const activeP = gameState.players[gameState.currentPlayerIndex];
      el.humanTurnStatus.textContent = gameState.phase === 'round_over' ? 'Round Over' : `${activeP?.name || '...'}’s Turn`;
      el.humanTurnStatus.className = 'turn-status-pill waiting';
    }

    // Draw / Penalty button
    if (gameState.pendingPenalty && gameState.pendingPenalty.amount > 0 && isMyTurn) {
      el.btnDrawAction.textContent = `Draw +${gameState.pendingPenalty.amount}`;
      el.btnDrawAction.classList.add('btn-danger-pulse');
      el.btnDrawAction.disabled = false;
    } else {
      el.btnDrawAction.textContent = 'Draw';
      el.btnDrawAction.classList.remove('btn-danger-pulse');
      el.btnDrawAction.disabled = !isMyTurn || gameState.hasDrawnThisTurn;
    }

    // End Turn / Skip Turn button (shown in any post-draw window OR Honor Mode)
    const inPostDraw = gameState.hasDrawnThisTurn || gameState.postDrawAfterPenalty;
    const showEndTurn = isMyTurn && !gameState.pendingPenalty && (inPostDraw || isHonorActive);
    el.btnEndTurn.classList.toggle('hidden', !showEndTurn);
    el.btnEndTurn.textContent = inPostDraw ? 'Skip Turn' : 'Pass Turn';

    // 7-Sweep button
    const sweepOptions = isMyTurn ? Rules.getAvailableSweepOptions(gameState, viewerIndex) : [];
    const hasUsefulSweep = sweepOptions.some((o) => o.hasExtras || o.type === 'rank_bridge');
    const honorHasSeven = isMyTurn && isHonorActive && !gameState.pendingPenalty && viewer.hand.some(Rules.isSeven);
    el.btnSweepAction.classList.toggle('hidden', !(hasUsefulSweep || honorHasSeven));

    // Last Card button (ONLY when Call Crazy is ON and player is at 2 cards, or at 1 card undeclared)
    const showLastCardBtn =
      gameState.callCrazyEnabled &&
      viewer.isHuman &&
      gameState.phase === 'playing' &&
      ((viewer.hand.length === 2 && isMyTurn) || (viewer.hand.length === 1 && !viewer.declaredLastCard));
    el.btnLastCard.classList.toggle('hidden', !showLastCardBtn);
    el.btnLastCard.classList.toggle('is-declared', !!viewer.declaredLastCard);
    el.btnLastCard.textContent = viewer.declaredLastCard ? '✓ Last Card' : 'Last Card!';

    // Finalize Pending Win (Honor Mode)
    el.btnFinalizeWin.classList.toggle('hidden', !(gameState.pendingWinIndex === viewerIndex && viewer.isHuman));

    // Call Crazy! button (ONLY when Call Crazy toggle is ON)
    const showCallCrazy =
      gameState.callCrazyEnabled &&
      viewer.isHuman &&
      gameState.lastMove &&
      gameState.lastMove.canChallenge &&
      !gameState.lastMove.resolved &&
      gameState.lastMove.playerIndex !== viewerIndex;
    el.btnCallCrazy.classList.toggle('hidden', !showCallCrazy);

    // Sort buttons
    el.btnSortSuit.classList.toggle('active', handSortMode === 'suit');
    el.btnSortRank.classList.toggle('active', handSortMode === 'rank');

    // Fanned Player Hand
    const sorted = Rules.sortHand(viewer.hand, handSortMode);
    const sweepReadyIds = new Set(
      sweepOptions.filter((o) => o.hasExtras || o.type === 'rank_bridge').map((o) => o.sevenCard.id)
    );

    const count = sorted.length;
    const dockW = Math.max(260, window.innerWidth - (window.innerWidth <= 820 ? 48 : 220));
    const cardW = window.innerWidth <= 820 ? 60 : setupState.uiScale === 'compact' ? 62 : setupState.uiScale === 'large' ? 82 : 72;
    let overlap = -20;
    if (count > 1) {
      if (count * cardW > dockW) {
        overlap = Math.max(-cardW + 26, Math.floor((dockW - cardW) / (count - 1) - cardW));
      } else if (count <= 7) {
        overlap = 6;
      } else {
        overlap = -10;
      }
    }
    el.playerHand.style.setProperty('--hand-overlap', `${overlap}px`);

    el.playerHand.innerHTML = '';
    sorted.forEach((card, i) => {
      const classes = [];
      if (isMyTurn) {
        if (isHonorActive) {
          classes.push('is-honor-card');
        } else {
          const check = Rules.evaluateSingleCardPlay(gameState, viewerIndex, card);
          const canBridgeSweep = sweepReadyIds.has(card.id);
          classes.push(check.legal || canBridgeSweep ? 'is-legal' : 'is-illegal');
          if (canBridgeSweep) classes.push('is-sweep-ready');
        }
        if (gameState.hasDrawnThisTurn && card.id === gameState.lastDrawnCardId) {
          classes.push('is-drawn-highlight');
        }
      } else {
        classes.push('is-illegal');
      }

      const cardEl = createCardElement(card, classes.join(' '));
      cardEl.style.zIndex = String(i + 1);
      attachCardInteraction(cardEl, card);
      el.playerHand.appendChild(cardEl);
    });
  }

  function renderLog() {
    el.logList.innerHTML = '';
    for (const entry of gameState.log) {
      const div = document.createElement('div');
      div.className = `log-entry ${entry.type}`;
      div.textContent = entry.text;
      el.logList.appendChild(div);
    }
  }

  // ---------- Discard Pile Inspection Popover (Previous Play Only) ----------

  function openDiscardPopover() {
    if (!gameState || !gameState.lastDrop) {
      showToast('No previous play yet.', 'warn');
      return;
    }
    const drop = gameState.lastDrop;
    const isMulti = drop.cards.length > 1;
    const isSweep = drop.actionType === 'sweep' && isMulti;
    const isChain = drop.actionType === 'chain' && isMulti;
    el.dpTitle.textContent = isSweep
      ? `${drop.playerName} — 7-Sweep (${drop.cards.length} cards)`
      : isChain
        ? `${drop.playerName} — Full Turn (${drop.cards.length} cards)`
        : drop.playerName;
    el.dpSubtitle.textContent = isMulti
      ? 'Chronological order: bottom → top (full continuous turn)'
      : 'Most recent card dropped onto the discard pile';

    el.dpCards.innerHTML = '';
    drop.cards.forEach((c, idx) => {
      const wrap = document.createElement('div');
      wrap.className = 'dp-card-wrap';
      wrap.appendChild(createCardElement(c));
      if (isMulti && idx === 0) {
        const b = document.createElement('span');
        b.className = 'dp-role-badge dp-role-bottom';
        b.textContent = 'Bottom';
        wrap.appendChild(b);
      } else if (isMulti && idx === drop.cards.length - 1) {
        const t = document.createElement('span');
        t.className = 'dp-role-badge dp-role-top';
        t.textContent = 'Top';
        wrap.appendChild(t);
      }
      el.dpCards.appendChild(wrap);
    });

    el.discardPopover.classList.remove('hidden');
  }

  function closeDiscardPopover() {
    el.discardPopover.classList.add('hidden');
  }

  // ---------- Card Click & Pointer Drag-and-Drop ----------

  function attachCardInteraction(cardEl, card) {
    cardEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      SFX.unlock();
      const viewer = gameState.players[viewerIndex];
      const canAct =
        viewer?.isHuman &&
        gameState.currentPlayerIndex === viewerIndex &&
        gameState.phase === 'playing' &&
        gameState.pendingWinIndex === null;
      if (!canAct) return;

      closeDiscardPopover();
      const startX = e.clientX;
      const startY = e.clientY;
      let dragging = false;
      let ghost = null;

      const onMove = (ev) => {
        if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 10) {
          dragging = true;
          cardEl.classList.add('dragging');
          ghost = createCardElement(card, 'drag-ghost');
          document.body.appendChild(ghost);
        }
        if (dragging && ghost) {
          ghost.style.left = `${ev.clientX}px`;
          ghost.style.top = `${ev.clientY}px`;
          const dr = el.discardZone.getBoundingClientRect();
          const over = ev.clientX >= dr.left - 24 && ev.clientX <= dr.right + 24 && ev.clientY >= dr.top - 24 && ev.clientY <= dr.bottom + 24;
          el.discardZone.classList.toggle('drop-active', over);
        }
      };

      const onUp = (ev) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        el.discardZone.classList.remove('drop-active');
        if (dragging) {
          if (ghost) ghost.remove();
          cardEl.classList.remove('dragging');
          const dr = el.discardZone.getBoundingClientRect();
          if (ev.clientX >= dr.left - 30 && ev.clientX <= dr.right + 30 && ev.clientY >= dr.top - 30 && ev.clientY <= dr.bottom + 30) {
            handleHumanCardPlay(card, cardEl, true);
          }
        } else {
          handleHumanCardPlay(card, cardEl, false);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  }

  function handleHumanCardPlay(card, cardEl, wasDragged) {
    if (isAnimating) return;
    const isHonorActive = gameState.callCrazyEnabled && gameState.ruleMode === 'honor';

    if (!wasDragged && Rules.isSeven(card)) {
      const options = Rules.getAvailableSweepOptions(gameState, viewerIndex);
      const matchOpt = options.find((o) => o.suit === card.suit);
      if (matchOpt && (matchOpt.hasExtras || matchOpt.type === 'rank_bridge')) {
        openSweepModal(card.suit);
        return;
      }
      if (isHonorActive && !gameState.pendingPenalty && gameState.players[viewerIndex].hand.length > 1) {
        openSweepModal(card.suit);
        return;
      }
    }

    const res = Rules.playSingleCard(gameState, viewerIndex, card.id);
    if (!res.ok) {
      SFX.illegalShake();
      if (cardEl) {
        cardEl.classList.remove('shake-no');
        void cardEl.offsetWidth;
        cardEl.classList.add('shake-no');
      }
      showToast(res.error, 'error');
      return;
    }

    clearTimers();
    playMoveFX(viewerIndex, card, res, cardEl || el.playerHand);
    if (res.needsSuitPicker) { renderAll(); openSuitPicker(); return; }
    afterMoveResolved(viewerIndex, res);
  }

  function playMoveFX(pIdx, cardOrCards, res, fromEl) {
    const src = fromEl || getSeatAnchorEl(pIdx);
    const cards = Array.isArray(cardOrCards) ? cardOrCards : [cardOrCards];
    const topCard = cards[cards.length - 1];

    if (res.cards && res.cards.length > 1) {
      SFX.sweep(res.cards.length);
      cards.slice(0, 5).forEach((c, i) => animateFlyCard(c, src, el.discardZone, i * 50));
      flashBanner(`7-SWEEP ×${res.cards.length}`, 'sweep');
    } else {
      animateFlyCard(topCard, src, el.discardZone, 0);
      if (Rules.isAceOfSpades(topCard)) {
        SFX.attack(); shakeTable(); flashBanner('ACE OF SPADES +5', 'danger');
      } else if (Rules.isTwo(topCard) && gameState.pendingPenalty) {
        SFX.attack(); shakeTable(); flashBanner(`STACK +${gameState.pendingPenalty.amount}`, 'danger');
      } else if (Rules.isFive(topCard) && !res.won) {
        SFX.skip(); flashBanner('SKIPPED!', '');
        if (res.skippedPlayerIndex !== null && res.skippedPlayerIndex !== undefined) {
          setFlashTag(res.skippedPlayerIndex, 'SKIPPED', 'tag-skip');
        }
      } else if (Rules.isSwitcher(topCard)) {
        SFX.switcher();
        if (res.neutralizedSwitcher) flashBanner('NEUTRALIZED', '');
      } else {
        SFX.playCard();
      }
    }
    captionText = gameState.log[0]?.text || '';
  }

  function afterMoveResolved(actorIdx, res) {
    renderAll();

    if (res.won && gameState.phase === 'round_over') {
      if (res.busted) {
        triggerReshuffleFX();
        flashBanner(`BUSTED! #${res.bustRank}`, 'danger');
      }
      SFX.win();
      showRoundOverModal();
      return;
    }

    if (res.busted) {
      SFX.crazyBust();
      shakeTable();
      triggerReshuffleFX();
      flashBanner(`BUSTED! #${res.bustRank}`, 'danger');
      setFlashTag(actorIdx, `BUSTED #${res.bustRank}`, 'tag-skip');
    }

    if (res.pendingWin && gameState.pendingWinIndex !== null) {
      if (gameState.players[actorIdx].isHuman) scheduleAICrazyCheck(actorIdx, true);
      pendingWinTimer = setTimeout(() => {
        if (gameState.pendingWinIndex !== null) {
          Rules.finalizePendingWin(gameState);
          SFX.win();
          renderAll();
          showRoundOverModal();
        }
      }, speedMs(2800));
      return;
    }

    if (gameState.callCrazyEnabled && gameState.players[actorIdx].isHuman) {
      scheduleAICrazyCheck(actorIdx, false);
    }
    onTurnEntered();
  }

  function scheduleAICrazyCheck(offenderIdx, isPendingWin) {
    if (!gameState || !gameState.callCrazyEnabled) return;
    const move = gameState.lastMove;
    if (!move || !move.canChallenge || move.resolved) return;
    const hasViolation = (gameState.ruleMode === 'honor' && move.wasIllegal) || move.missedLastCard;
    if (!hasViolation) return;

    const aiChallengers = gameState.players
      .map((p, idx) => ({ p, idx }))
      .filter((x) => !x.p.isHuman && x.idx !== offenderIdx);
    if (!aiChallengers.length) return;

    crazyAiCheckTimer = setTimeout(() => {
      if (!gameState || !gameState.lastMove || !gameState.lastMove.canChallenge) return;
      for (const ch of aiChallengers) {
        if (AI.shouldAICallCrazy(gameState, ch.idx)) {
          executeCallCrazy(ch.idx);
          return;
        }
      }
    }, speedMs(isPendingWin ? 1200 : 1000));
  }

  // ---------- Suit Picker ----------

  function openSuitPicker() {
    pauseTurnTimer();
    const p = gameState.players[gameState.suitPickerContext.playerIndex];
    const counts = { hearts: 0, diamonds: 0, clubs: 0, spades: 0 };
    for (const c of p.hand) if (c.suit) counts[c.suit]++;
    Rules.SUITS.forEach((s) => { $(`sc-count-${s}`).textContent = `${counts[s]} in hand`; });
    el.suitModal.classList.remove('hidden');
  }

  function selectPendingSuit(suit) {
    if (gameState.phase !== 'awaiting_suit') return;
    const actorIdx = gameState.suitPickerContext.playerIndex;
    const res = Rules.choosePendingSuit(gameState, suit);
    if (!res.ok) return;
    SFX.switcher();
    el.suitModal.classList.add('hidden');
    const meta = Rules.SUIT_META[suit];
    flashBanner(`${meta.symbol} ${meta.label.toUpperCase()}`, '');
    captionText = gameState.log[0]?.text || '';
    renderAll();
    if (gameState.callCrazyEnabled && gameState.players[actorIdx].isHuman) {
      scheduleAICrazyCheck(actorIdx, false);
    }
    onTurnEntered();
  }

  // ---------- 7-Sweep Builder ----------

  function openSweepModal(preferredSuit) {
    const viewer = gameState.players[viewerIndex];
    const isHonorActive = gameState.callCrazyEnabled && gameState.ruleMode === 'honor';
    let suitOptions = Rules.getAvailableSweepOptions(gameState, viewerIndex).slice();

    if (!suitOptions.length && isHonorActive) {
      const sevens = viewer.hand.filter(Rules.isSeven);
      const seen = new Set();
      for (const s7 of sevens) {
        if (seen.has(s7.suit)) continue;
        seen.add(s7.suit);
        suitOptions.push({
          suit: s7.suit, sevenCard: s7, type: 'honor_custom',
          suitCards: viewer.hand.filter((c) => !Rules.isJoker(c) && c.suit === s7.suit),
          bonusSwitchers: viewer.hand.filter((c) => Rules.isSwitcher(c) && (Rules.isJoker(c) || c.suit !== s7.suit)),
          validBottomIds: viewer.hand.map((c) => c.id),
        });
      }
    }
    if (!suitOptions.length) { showToast('No 7-Sweep available.', 'warn'); return; }

    let activeIndex = 0;
    if (preferredSuit) {
      const idx = suitOptions.findIndex((o) => o.suit === preferredSuit);
      if (idx >= 0) activeIndex = idx;
    }

    sweepModalState = { suitOptions, activeIndex, selectedIds: new Set(), bottomId: null, topId: null };
    initSweepSelection();
    pauseTurnTimer();
    el.sweepModal.classList.remove('hidden');
    renderSweepModal();
  }

  function initSweepSelection() {
    const opt = sweepModalState.suitOptions[sweepModalState.activeIndex];
    const selected = new Set(opt.suitCards.map((c) => c.id));
    const validBottoms = opt.suitCards.filter((c) => opt.validBottomIds.includes(c.id));
    const sortedBottoms = validBottoms.slice().sort((a, b) => {
      const sc = (c) => Rules.isAceOfSpades(c) ? 5 : Rules.isSwitcher(c) ? 4 : Rules.isFive(c) ? 3 : Rules.isTwo(c) ? 2 : Rules.isSeven(c) ? 1 : 0;
      return sc(a) - sc(b);
    });
    const bottomId = sortedBottoms[0]?.id || opt.sevenCard.id;
    const topCands = opt.suitCards.filter((c) => c.id !== bottomId);
    let topId = bottomId;
    if (topCands.length) {
      const best = topCands.find(Rules.isAceOfSpades) || topCands.find(Rules.isFive) || topCands.find(Rules.isTwo) || topCands[topCands.length - 1];
      topId = best.id;
    }
    sweepModalState.selectedIds = selected;
    sweepModalState.bottomId = bottomId;
    sweepModalState.topId = topId;
  }

  function renderSweepModal() {
    const st = sweepModalState;
    const opt = st.suitOptions[st.activeIndex];
    const viewer = gameState.players[viewerIndex];
    const isHonorActive = gameState.callCrazyEnabled && gameState.ruleMode === 'honor';
    const topTable = Rules.getTopCard(gameState);

    el.sweepSuitTabs.innerHTML = '';
    if (st.suitOptions.length > 1) {
      st.suitOptions.forEach((o, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `sweep-tab ${i === st.activeIndex ? 'active' : ''}`;
        btn.textContent = `7${Rules.SUIT_META[o.suit].symbol}`;
        btn.addEventListener('click', () => { st.activeIndex = i; initSweepSelection(); renderSweepModal(); });
        el.sweepSuitTabs.appendChild(btn);
      });
    }

    el.sweepTableTop.textContent = topTable ? Rules.formatCard(topTable) : 'Empty';
    el.sweepTableSuit.textContent = gameState.activeSuit ? `${Rules.SUIT_META[gameState.activeSuit].symbol} ${Rules.SUIT_META[gameState.activeSuit].label}` : 'Any';
    const labels = { standard: 'Standard', rank_bridge: 'Rank-Bridge', opening: 'Opening', honor_custom: 'Honor' };
    el.sweepTypeBadge.textContent = labels[opt.type] || 'Sweep';

    if (!st.selectedIds.has(st.bottomId)) {
      st.bottomId = Array.from(st.selectedIds).find((id) => opt.validBottomIds.includes(id)) || Array.from(st.selectedIds)[0] || null;
    }
    if (!st.selectedIds.has(st.topId) || (st.selectedIds.size > 1 && st.topId === st.bottomId)) {
      st.topId = Array.from(st.selectedIds).find((id) => id !== st.bottomId) || st.bottomId;
    }

    const renderToggleCard = (card, container) => {
      const isSel = st.selectedIds.has(card.id);
      const cls = [isSel ? 'sweep-selected' : 'sweep-unselected'];
      if (isSel && card.id === st.bottomId && st.selectedIds.size > 1) cls.push('is-bottom');
      if (isSel && card.id === st.topId) cls.push('is-top');
      const cEl = createCardElement(card, cls.join(' '));
      cEl.addEventListener('click', () => {
        if (st.selectedIds.has(card.id)) {
          if (st.selectedIds.size <= 1) return;
          if (!isHonorActive && card.id === opt.sevenCard.id) { showToast('Keep the 7 in the sweep.', 'warn'); return; }
          st.selectedIds.delete(card.id);
        } else {
          st.selectedIds.add(card.id);
        }
        renderSweepModal();
      });
      container.appendChild(cEl);
    };

    el.sweepSuitCards.innerHTML = '';
    Rules.sortHand(opt.suitCards, 'rank').forEach((c) => renderToggleCard(c, el.sweepSuitCards));

    el.sweepBonusCards.innerHTML = '';
    el.sweepBonusSection.classList.toggle('hidden', !opt.bonusSwitchers.length);
    opt.bonusSwitchers.forEach((c) => renderToggleCard(c, el.sweepBonusCards));

    const shownIds = new Set([...opt.suitCards, ...opt.bonusSwitchers].map((c) => c.id));
    const others = viewer.hand.filter((c) => !shownIds.has(c.id));
    el.sweepHonorSection.classList.toggle('hidden', !(isHonorActive && others.length));
    if (isHonorActive && others.length) {
      el.sweepOtherCards.innerHTML = '';
      Rules.sortHand(others, 'suit').forEach((c) => renderToggleCard(c, el.sweepOtherCards));
    }

    const selectedCards = viewer.hand.filter((c) => st.selectedIds.has(c.id));
    el.sweepBottomPicker.innerHTML = '';
    selectedCards.forEach((c) => {
      if (!isHonorActive && !opt.validBottomIds.includes(c.id)) return;
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = `order-pill ${c.suit && Rules.SUIT_META[c.suit].color === 'red' ? 'red' : ''} ${c.id === st.bottomId ? 'active-bottom' : ''}`;
      pill.textContent = Rules.formatCard(c);
      pill.addEventListener('click', () => {
        st.bottomId = c.id;
        if (st.topId === c.id && st.selectedIds.size > 1) st.topId = selectedCards.find((x) => x.id !== c.id).id;
        renderSweepModal();
      });
      el.sweepBottomPicker.appendChild(pill);
    });

    el.sweepTopPicker.innerHTML = '';
    selectedCards.forEach((c) => {
      if (selectedCards.length > 1 && c.id === st.bottomId) return;
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = `order-pill ${c.suit && Rules.SUIT_META[c.suit].color === 'red' ? 'red' : ''} ${c.id === st.topId ? 'active-top' : ''}`;
      pill.textContent = Rules.formatCard(c);
      pill.addEventListener('click', () => { st.topId = c.id; renderSweepModal(); });
      el.sweepTopPicker.appendChild(pill);
    });

    const topCard = selectedCards.find((c) => c.id === st.topId);
    if (topCard) {
      const suitLabel = Rules.isJoker(topCard)
        ? `${Rules.SUIT_META[opt.suit]?.label || 'sweep suit'} (Joker keeps sweep suit)`
        : Rules.SUIT_META[topCard.suit].label;
      el.sweepEffectPreview.textContent = `Top: ${Rules.formatCardWords(topCard)} — Sweep powers nullified (sets active suit to ${suitLabel}).`;
    } else el.sweepEffectPreview.textContent = '';

    const check = Rules.validateSweep(gameState, viewerIndex, selectedCards.map((c) => c.id), st.bottomId, st.topId);
    if (!check.legal && !isHonorActive) {
      el.sweepValidationMsg.classList.remove('hidden');
      el.sweepValidationMsg.textContent = check.reason;
      el.btnSweepConfirm.disabled = true;
    } else if (!check.legal && isHonorActive) {
      el.sweepValidationMsg.classList.remove('hidden');
      el.sweepValidationMsg.textContent = 'Honor Mode: illegal sweep can be called out!';
      el.btnSweepConfirm.disabled = false;
    } else {
      el.sweepValidationMsg.classList.add('hidden');
      el.btnSweepConfirm.disabled = false;
    }

    el.btnSweepConfirm.textContent = `Play (${selectedCards.length})`;
    const singleSevenCheck = Rules.evaluateSingleCardPlay(gameState, viewerIndex, opt.sevenCard);
    el.btnSweepPlaySingle.disabled = !isHonorActive && !singleSevenCheck.legal;
  }

  function confirmSweepModal() {
    if (!sweepModalState) return;
    const st = sweepModalState;
    const res = Rules.playSweep(gameState, viewerIndex, Array.from(st.selectedIds), st.bottomId, st.topId);
    if (!res.ok) { SFX.illegalShake(); showToast(res.error, 'error'); return; }
    el.sweepModal.classList.add('hidden');
    sweepModalState = null;
    clearTimers();
    playMoveFX(viewerIndex, res.cards, res, el.playerHand);
    if (res.needsSuitPicker) { renderAll(); openSuitPicker(); return; }
    afterMoveResolved(viewerIndex, res);
  }

  // ---------- Actions: Draw / End / Last Card / Call Crazy ----------

  function handleDrawAction() {
    SFX.unlock();
    const viewer = gameState.players[viewerIndex];
    if (!viewer?.isHuman || gameState.currentPlayerIndex !== viewerIndex || gameState.phase !== 'playing' || gameState.pendingWinIndex !== null) return;
    clearTimers();
    closeDiscardPopover();

    if (gameState.pendingPenalty && gameState.pendingPenalty.amount > 0) {
      const res = Rules.acceptPenalty(gameState, viewerIndex);
      if (!res.ok) return;
      SFX.attack(); shakeTable();
      // Staggered ~80ms flying card draw animation per card!
      for (let i = 0; i < Math.min(res.amount, 10); i++) {
        animateFlyCard(null, el.drawPileBtn, el.playerHand, i * 80);
      }
      if (res.reshuffled) triggerReshuffleFX();
      if (res.bustWarning) {
        flashBanner(`BUST WARNING!`, 'danger');
        showToast('BUST WARNING — Drop below the limit this turn or lose!', 'error');
      } else {
        flashBanner(`DREW +${res.amount} — PLAY TURN`, '');
        showToast(`Drew ${res.amount} penalty cards — stack cleared, now take your normal turn!`, 'warn');
      }
      captionText = gameState.log[0]?.text || '';
      renderAll();

      // Start post-draw window (smart auto-skip in Strict Mode if no playable cards; Honor Mode always runs full 10s!)
      const isHonor = gameState.callCrazyEnabled && gameState.ruleMode === 'honor';
      const hasPlayable = Rules.hasAnyLegalMove(gameState, viewerIndex);
      if (isHonor || hasPlayable) {
        startTurnTimer(TURN_CONFIG.POST_DRAW_SECONDS, 'post_draw');
      } else {
        startTurnTimer(TURN_CONFIG.NO_PLAY_AUTOSKIP_SECONDS, 'no_play');
      }
      return;
    }

    const res = Rules.drawCard(gameState, viewerIndex, undefined, { deferAutoEnd: true });
    if (!res.ok) { showToast(res.error, 'warn'); return; }
    SFX.drawCard();
    animateFlyCard(null, el.drawPileBtn, el.playerHand, 0);
    if (res.reshuffled) triggerReshuffleFX();
    if (res.won && gameState.phase === 'round_over') {
      triggerReshuffleFX();
      SFX.win();
      renderAll();
      showRoundOverModal();
      return;
    }
    if (res.busted) {
      SFX.crazyBust(); shakeTable(); triggerReshuffleFX();
      flashBanner(`BUSTED! #${res.bustRank}`, 'danger');
      captionText = gameState.log[0]?.text || '';
      renderAll();
      if (res.autoEnded) onTurnEntered();
      return;
    }
    if (res.bustWarning) {
      showToast('BUST WARNING — Drop below the limit this turn or lose!', 'error');
    } else if (res.card && res.playable) {
      showToast(`Drew ${Rules.formatCard(res.card)} — playable!`, 'success');
    }
    captionText = gameState.log[0]?.text || '';
    renderAll();

    if (res.autoEnded) {
      onTurnEntered();
    } else {
      const isHonor = gameState.callCrazyEnabled && gameState.ruleMode === 'honor';
      if (isHonor || res.playable) {
        startTurnTimer(TURN_CONFIG.POST_DRAW_SECONDS, 'post_draw');
      } else {
        startTurnTimer(TURN_CONFIG.NO_PLAY_AUTOSKIP_SECONDS, 'no_play');
      }
    }
  }

  function handleEndTurn() {
    SFX.unlock();
    const res = Rules.endTurn(gameState, viewerIndex);
    if (!res.ok) { SFX.illegalShake(); showToast(res.error, 'error'); return; }
    clearTimers();
    captionText = gameState.log[0]?.text || '';
    if (res.won && gameState.phase === 'round_over') {
      if (res.busted) triggerReshuffleFX();
      SFX.win();
      renderAll();
      showRoundOverModal();
      return;
    }
    if (res.busted) {
      SFX.crazyBust(); shakeTable(); triggerReshuffleFX();
      flashBanner(`BUSTED! #${res.bustRank}`, 'danger');
    }
    renderAll();
    if (res.wasIllegal && gameState.callCrazyEnabled) scheduleAICrazyCheck(viewerIndex, false);
    onTurnEntered();
  }

  function handleLastCard() {
    SFX.unlock();
    const res = Rules.declareLastCard(gameState, viewerIndex);
    if (!res.ok) { showToast(res.error, 'warn'); return; }
    SFX.switcher();
    flashBanner('LAST CARD!', '');
    captionText = gameState.log[0]?.text || '';
    renderAll();
  }

  function executeCallCrazy(callerIdx) {
    clearTimers();
    const res = Rules.callCrazy(gameState, callerIdx);
    if (!res.ok) { showToast(res.error, 'warn'); return; }
    el.passCurtain.classList.add('hidden');
    closeDiscardPopover();

    if (res.caught) {
      SFX.crazyBust(); shakeTable();
      flashBanner(`BUSTED! +${res.penaltyCount}`, 'danger');
      setFlashTag(res.offenderIndex, `+${res.penaltyCount} BUSTED`, 'tag-skip');
      for (let i = 0; i < Math.min(res.penaltyCount, 10); i++) {
        animateFlyCard(null, el.drawPileBtn, getSeatAnchorEl(res.offenderIndex), i * 80);
      }
      if (res.reshuffled) triggerReshuffleFX();
      showToast(`${res.callerName} called Crazy! ${res.offenderName} drew ${res.penaltyCount} cards (${res.reason}).`, 'error');
    } else {
      SFX.illegalShake();
      showToast(`${res.callerName} called Crazy — false alarm!`, 'warn');
      if (gameState.phase === 'round_over') { renderAll(); showRoundOverModal(); return; }
    }
    captionText = gameState.log[0]?.text || '';
    renderAll();
    onTurnEntered();
  }

  function triggerReshuffleFX() {
    SFX.shuffle();
    el.drawPileBtn.classList.remove('reshuffle-pulse');
    void el.drawPileBtn.offsetWidth;
    el.drawPileBtn.classList.add('reshuffle-pulse');
    showToast('Draw pile reshuffled!', 'success');
  }

  // ---------- Snappy Turn Orchestration (~450–550ms AI pace) ----------

  function onTurnEntered() {
    if (!gameState || gameState.phase !== 'playing' || gameState.pendingWinIndex !== null) return;
    const curIdx = gameState.currentPlayerIndex;
    const curPlayer = gameState.players[curIdx];

    if (curPlayer.isHuman) {
      Rules.checkAndTriggerBustWarning(gameState, curIdx);
      if (isMultiHuman() && curIdx !== viewerIndex) { showPassCurtain(curIdx); return; }
      viewerIndex = curIdx;
      renderAll();
      startTurnTimer(TURN_CONFIG.NORMAL_TURN_SECONDS, 'normal');
      return;
    }

    Rules.checkAndTriggerBustWarning(gameState, curIdx);

    const challengeable =
      gameState.callCrazyEnabled &&
      gameState.lastMove &&
      gameState.lastMove.canChallenge &&
      !gameState.lastMove.resolved &&
      gameState.lastMove.playerIndex !== viewerIndex &&
      gameState.players[viewerIndex]?.isHuman &&
      (gameState.lastMove.missedLastCard || gameState.ruleMode === 'honor');

    const delay = challengeable ? speedMs(1800) : speedMs(480);
    if (challengeable) startCrazyCountdownBar(delay);

    aiTimer = setTimeout(() => runAITurn(curIdx), delay);
  }

  function startCrazyCountdownBar(durationMs) {
    const start = performance.now();
    if (crazyBarRaf) cancelAnimationFrame(crazyBarRaf);
    function tick(now) {
      const pct = Math.max(0, 1 - (now - start) / durationMs);
      el.crazyTimerBar.style.transform = `scaleX(${pct})`;
      if (pct > 0 && gameState?.lastMove?.canChallenge) crazyBarRaf = requestAnimationFrame(tick);
      else el.crazyTimerBar.style.transform = 'scaleX(0)';
    }
    crazyBarRaf = requestAnimationFrame(tick);
  }

  function runAITurn(aiIdx) {
    if (!gameState || gameState.phase !== 'playing' || gameState.currentPlayerIndex !== aiIdx) return;

    const decision = AI.decideMove(gameState, aiIdx);
    const aiPlayer = gameState.players[aiIdx];
    const seatEl = getSeatAnchorEl(aiIdx);

    // AI probabilistically declares Last Card before playing down from 2 to 1
    if (gameState.callCrazyEnabled && aiPlayer.hand.length === 2 && (decision.type === 'play' || decision.type === 'sweep')) {
      if (AI.shouldAIDeclareLastCard(gameState, aiIdx)) {
        Rules.declareLastCard(gameState, aiIdx);
        setFlashTag(aiIdx, 'LAST CARD!', 'tag-last');
      }
    }

    if (decision.type === 'accept_penalty') {
      const res = Rules.acceptPenalty(gameState, aiIdx);
      if (res.ok) {
        SFX.attack(); shakeTable();
        setFlashTag(aiIdx, `DREW +${res.amount}`, 'tag-skip');
        for (let i = 0; i < Math.min(res.amount, 10); i++) {
          animateFlyCard(null, el.drawPileBtn, seatEl, i * 80);
        }
        if (res.reshuffled) triggerReshuffleFX();
        captionText = gameState.log[0]?.text || '';
      }
      renderAll();
      // Turn does NOT end! Pause briefly for flying cards, then AI takes its normal turn
      aiTimer = setTimeout(() => runAITurn(aiIdx), speedMs(Math.min(900, 320 + (res.amount || 2) * 75)));
      return;
    }

    if (decision.type === 'draw') {
      const res = Rules.drawCard(gameState, aiIdx);
      if (res.ok) {
        SFX.drawCard();
        animateFlyCard(null, el.drawPileBtn, seatEl, 0);
        setFlashTag(aiIdx, 'DREW', 'tag-draw');
        if (res.reshuffled) triggerReshuffleFX();
        if (res.won && gameState.phase === 'round_over') {
          if (res.busted) triggerReshuffleFX();
          SFX.win(); renderAll(); showRoundOverModal(); return;
        }
        if (res.busted) {
          SFX.crazyBust(); shakeTable(); triggerReshuffleFX();
          setFlashTag(aiIdx, `BUSTED #${res.bustRank}`, 'tag-skip');
          flashBanner(`${aiPlayer.name} BUSTED! #${res.bustRank}`, 'danger');
        }
        captionText = gameState.log[0]?.text || '';
        renderAll();
        if (!res.autoEnded && res.playable) {
          aiTimer = setTimeout(() => runAITurn(aiIdx), speedMs(420));
          return;
        }
      }
      onTurnEntered();
      return;
    }

    if (decision.type === 'end_turn') {
      const res = Rules.endTurn(gameState, aiIdx);
      captionText = gameState.log[0]?.text || '';
      if (res.won && gameState.phase === 'round_over') {
        if (res.busted) triggerReshuffleFX();
        SFX.win(); renderAll(); showRoundOverModal(); return;
      }
      if (res.busted) {
        SFX.crazyBust(); shakeTable(); triggerReshuffleFX();
        setFlashTag(aiIdx, `BUSTED #${res.bustRank}`, 'tag-skip');
        flashBanner(`${aiPlayer.name} BUSTED! #${res.bustRank}`, 'danger');
      }
      renderAll();
      onTurnEntered();
      return;
    }

    if (decision.type === 'sweep') {
      const res = Rules.playSweep(gameState, aiIdx, decision.cardIds, decision.bottomCardId, decision.topCardId, decision.chosenSuit);
      if (res.ok) {
        setFlashTag(aiIdx, `SWEEP ×${res.cards.length}`, 'tag-draw');
        playMoveFX(aiIdx, res.cards, res, seatEl);
        afterMoveResolved(aiIdx, res);
        return;
      }
    }

    if (decision.type === 'play') {
      const card = aiPlayer.hand.find((c) => c.id === decision.cardId);
      const res = Rules.playSingleCard(gameState, aiIdx, decision.cardId, decision.chosenSuit);
      if (res.ok) {
        playMoveFX(aiIdx, card, res, seatEl);
        if (decision.chosenSuit && !res.won && !res.neutralizedSwitcher) {
          const m = Rules.SUIT_META[decision.chosenSuit];
          flashBanner(`${aiPlayer.name} → ${m.symbol} ${m.label}`, '');
        }
        afterMoveResolved(aiIdx, res);
        return;
      }
    }

    Rules.drawCard(gameState, aiIdx);
    renderAll();
    onTurnEntered();
  }

  // ---------- Pass-and-Play & Round Over ----------

  function showPassCurtain(nextHumanIdx) {
    const nextP = gameState.players[nextHumanIdx];
    el.passTitle.textContent = `Pass to ${nextP.name}`;
    el.passSub.textContent = gameState.pendingPenalty
      ? `+${gameState.pendingPenalty.amount} draw penalty incoming!`
      : `Tap below to reveal your hand (${nextP.hand.length} cards).`;
    el.passLastMove.textContent = captionText || '';
    const canCall =
      gameState.callCrazyEnabled &&
      gameState.lastMove &&
      gameState.lastMove.canChallenge &&
      !gameState.lastMove.resolved &&
      gameState.lastMove.playerIndex !== nextHumanIdx;
    el.btnPassCrazy.classList.toggle('hidden', !canCall);
    el.btnPassCrazy.dataset.callerIndex = String(nextHumanIdx);
    el.passCurtain.classList.remove('hidden');
  }

  function showRoundOverModal() {
    const winner = gameState.players[gameState.winnerIndex];
    el.roTitle.textContent = `${winner.name} Wins Round ${gameState.roundNumber}!`;
    el.roSub.textContent = `Total round wins: ${winner.roundsWon}`;
    el.roScoreboard.innerHTML = '';
    gameState.players
      .slice()
      .sort((a, b) => {
        if (a.id === winner.id) return -1;
        if (b.id === winner.id) return 1;
        if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
        if (a.eliminated && b.eliminated) return (a.bustRank || 99) - (b.bustRank || 99);
        return a.hand.length - b.hand.length || b.roundsWon - a.roundsWon;
      })
      .forEach((p) => {
        const row = document.createElement('div');
        row.className = `score-row ${p.id === winner.id ? 'winner' : ''} ${p.eliminated ? 'busted' : ''}`;
        const statusTxt = p.eliminated ? `BUSTED #${p.bustRank}` : `${p.hand.length} left`;
        row.innerHTML = `<span>${p.id === winner.id ? '🏆 ' : ''}${p.name}</span><span>${statusTxt} · <strong>${p.roundsWon}W</strong></span>`;
        el.roScoreboard.appendChild(row);
      });
    el.roNextNote.textContent = `Next Round: ${winner.name} gets +1 extra card (${gameState.handSize + 1} total) and opens with any card except a Joker.`;
    el.roundOverModal.classList.remove('hidden');
    launchConfetti();
  }

  function handleNextRound() {
    SFX.unlock();
    SFX.shuffle();
    clearTimers();
    flashTags = {};
    closeDiscardPopover();
    el.roundOverModal.classList.add('hidden');
    Rules.startNextRound(gameState);

    const starterIdx = gameState.currentPlayerIndex;
    if (gameState.players[starterIdx].isHuman && isMultiHuman()) viewerIndex = starterIdx;
    else if (!gameState.players[viewerIndex]?.isHuman) {
      const firstH = gameState.players.findIndex((p) => p.isHuman);
      if (firstH >= 0) viewerIndex = firstH;
    }
    captionText = gameState.log[0]?.text || '';
    renderAll();
    onTurnEntered();
  }

  // ---------- Event Binding ----------

  function bindEvents() {
    // Title screen controls
    el.btnQuickPlay.addEventListener('click', launchQuickPlay1v1);
    el.btnCustomMatch.addEventListener('click', () => {
      el.titleScreen.classList.add('hidden');
      el.setupScreen.classList.remove('hidden');
      renderSetupScreen();
    });
    el.btnTitleRules.addEventListener('click', () => el.rulesModal.classList.remove('hidden'));
    el.btnSetupBack.addEventListener('click', showTitleScreen);

    // Setup screen
    el.presetBtns.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      setupState.preset = btn.dataset.preset;
      syncSeatsToCount(setupState.playerCount, setupState.preset);
      renderSetupScreen();
    });
    el.pcPills.addEventListener('click', (e) => {
      const btn = e.target.closest('.pill-btn');
      if (btn) setPlayerCount(Number(btn.dataset.count));
    });
    el.timerBtns.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (btn) applyTurnTimerSetting(Number(btn.dataset.timer));
    });
    el.btnHsMinus.addEventListener('click', () => {
      setupState.handSizeAuto = false;
      setupState.handSize = Math.max(2, setupState.handSize - 1);
      renderSetupScreen();
    });
    el.btnHsPlus.addEventListener('click', () => {
      setupState.handSizeAuto = false;
      setupState.handSize = Math.min(Math.floor(50 / setupState.playerCount), setupState.handSize + 1);
      renderSetupScreen();
    });
    el.btnHsAuto.addEventListener('click', () => {
      setupState.handSizeAuto = true;
      setupState.handSize = Rules.getDefaultHandSize(setupState.playerCount);
      renderSetupScreen();
    });
    el.dirBtns.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (btn) { setupState.direction = btn.dataset.dir; renderSetupScreen(); }
    });
    el.ccToggleBtns.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      setupState.callCrazyEnabled = btn.dataset.cc === 'on';
      if (!setupState.callCrazyEnabled) setupState.ruleMode = 'strict';
      renderSetupScreen();
    });
    el.modeBtns.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (btn) { setupState.ruleMode = btn.dataset.mode; renderSetupScreen(); }
    });
    el.btnStart.addEventListener('click', startMatch);
    el.btnSetupRules.addEventListener('click', () => el.rulesModal.classList.remove('hidden'));

    // Minimal Top HUD
    el.btnSettings.addEventListener('click', () => {
      el.logDrawer.classList.add('hidden');
      el.scoreboardPopover.classList.add('hidden');
      el.settingsDrawer.classList.toggle('hidden');
    });
    el.btnSettingsClose.addEventListener('click', () => el.settingsDrawer.classList.add('hidden'));
    el.btnScoreboard.addEventListener('click', (e) => {
      e.stopPropagation();
      el.scoreboardPopover.classList.toggle('hidden');
    });
    el.btnSbClose.addEventListener('click', () => el.scoreboardPopover.classList.add('hidden'));
    el.btnSpeed.addEventListener('click', () => { fastSpeed = !fastSpeed; renderHUD(); });
    el.btnSound.addEventListener('click', () => { SFX.toggleMute(); renderHUD(); });

    // Settings drawer live toggles
    el.drawerScaleToggle.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (btn) applyUiScale(btn.dataset.scale);
    });
    el.drawerTimerToggle.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (btn) applyTurnTimerSetting(Number(btn.dataset.timer));
    });
    el.drawerCcToggle.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn || !gameState) return;
      gameState.callCrazyEnabled = btn.dataset.cc === 'on';
      if (!gameState.callCrazyEnabled) {
        gameState.ruleMode = 'strict';
        if (gameState.lastMove) gameState.lastMove.canChallenge = false;
      }
      renderAll();
    });
    el.drawerModeToggle.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn || !gameState) return;
      gameState.ruleMode = btn.dataset.mode;
      renderAll();
    });
    el.btnOpenRules.addEventListener('click', () => {
      el.settingsDrawer.classList.add('hidden');
      el.rulesModal.classList.remove('hidden');
    });
    el.btnOpenLog.addEventListener('click', () => {
      el.settingsDrawer.classList.add('hidden');
      el.logDrawer.classList.toggle('hidden');
    });
    el.btnLogClose.addEventListener('click', () => el.logDrawer.classList.add('hidden'));
    el.btnNewSetup.addEventListener('click', () => {
      clearTimers();
      closeDiscardPopover();
      el.settingsDrawer.classList.add('hidden');
      el.logDrawer.classList.add('hidden');
      el.scoreboardPopover.classList.add('hidden');
      el.suitModal.classList.add('hidden');
      el.sweepModal.classList.add('hidden');
      el.roundOverModal.classList.add('hidden');
      el.passCurtain.classList.add('hidden');
      el.gameScreen.classList.add('hidden');
      el.setupScreen.classList.remove('hidden');
      renderSetupScreen();
    });
    el.btnBackMenu.addEventListener('click', showTitleScreen);

    // Discard pile click-to-inspect popover
    el.discardZone.addEventListener('click', (e) => {
      e.stopPropagation();
      if (el.discardPopover.classList.contains('hidden')) openDiscardPopover();
      else closeDiscardPopover();
    });
    el.discardZone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openDiscardPopover();
      }
    });
    el.dpClose.addEventListener('click', (e) => { e.stopPropagation(); closeDiscardPopover(); });
    el.discardPopover.addEventListener('click', (e) => e.stopPropagation());

    // Click anywhere outside popovers closes them immediately
    document.addEventListener('click', (e) => {
      if (!el.discardPopover.classList.contains('hidden') && !el.discardZone.contains(e.target) && !el.discardPopover.contains(e.target)) {
        closeDiscardPopover();
      }
      if (!el.scoreboardPopover.classList.contains('hidden') && !el.btnScoreboard.contains(e.target) && !el.scoreboardPopover.contains(e.target)) {
        el.scoreboardPopover.classList.add('hidden');
      }
    });

    // Game actions
    el.drawPileBtn.addEventListener('click', handleDrawAction);
    el.btnDrawAction.addEventListener('click', handleDrawAction);
    el.btnEndTurn.addEventListener('click', handleEndTurn);
    el.btnSweepAction.addEventListener('click', () => openSweepModal());
    el.btnLastCard.addEventListener('click', handleLastCard);
    el.btnCallCrazy.addEventListener('click', () => executeCallCrazy(viewerIndex));
    el.btnFinalizeWin.addEventListener('click', () => {
      clearTimers();
      if (Rules.finalizePendingWin(gameState)) { SFX.win(); renderAll(); showRoundOverModal(); }
    });
    el.btnSortSuit.addEventListener('click', () => { handSortMode = 'suit'; renderPlayerDock(); });
    el.btnSortRank.addEventListener('click', () => { handSortMode = 'rank'; renderPlayerDock(); });

    // Suit picker & sweep modal
    el.suitModal.querySelectorAll('.suit-choice').forEach((btn) => btn.addEventListener('click', () => selectPendingSuit(btn.dataset.suit)));
    el.btnSweepClose.addEventListener('click', () => { el.sweepModal.classList.add('hidden'); sweepModalState = null; resumeTurnTimer(); });
    el.btnSweepCancel.addEventListener('click', () => { el.sweepModal.classList.add('hidden'); sweepModalState = null; resumeTurnTimer(); });
    el.btnSweepConfirm.addEventListener('click', confirmSweepModal);
    el.btnSweepPlaySingle.addEventListener('click', () => {
      if (!sweepModalState) return;
      const s7 = sweepModalState.suitOptions[sweepModalState.activeIndex].sevenCard;
      el.sweepModal.classList.add('hidden');
      sweepModalState = null;
      handleHumanCardPlay(s7, el.playerHand, true);
    });

    // Pass-and-Play & Round Over & Rules
    el.btnPassReady.addEventListener('click', () => {
      el.passCurtain.classList.add('hidden');
      viewerIndex = gameState.currentPlayerIndex;
      renderAll();
      startTurnTimer(TURN_CONFIG.NORMAL_TURN_SECONDS, 'normal');
    });
    el.btnPassCrazy.addEventListener('click', () => executeCallCrazy(Number(el.btnPassCrazy.dataset.callerIndex)));
    el.btnRoNext.addEventListener('click', handleNextRound);
    el.btnRoSetup.addEventListener('click', () => {
      el.roundOverModal.classList.add('hidden');
      el.gameScreen.classList.add('hidden');
      el.setupScreen.classList.remove('hidden');
      renderSetupScreen();
    });
    el.btnRulesClose.addEventListener('click', () => el.rulesModal.classList.add('hidden'));
    el.btnRulesOk.addEventListener('click', () => el.rulesModal.classList.add('hidden'));

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (!el.suitModal.classList.contains('hidden')) {
        const map = { '1': 'hearts', '2': 'diamonds', '3': 'clubs', '4': 'spades' };
        if (map[e.key]) selectPendingSuit(map[e.key]);
      } else if (e.key === 'Escape') {
        closeDiscardPopover();
        el.scoreboardPopover.classList.add('hidden');
        el.settingsDrawer.classList.add('hidden');
        el.logDrawer.classList.add('hidden');
        el.rulesModal.classList.add('hidden');
        if (!el.sweepModal.classList.contains('hidden')) { el.sweepModal.classList.add('hidden'); sweepModalState = null; resumeTurnTimer(); }
      }
    });

    window.addEventListener('resize', () => { if (gameState) renderPlayerDock(); });
  }

  // Apply single GAME_TITLE constant across title/setup/document
  document.title = `${GAME_TITLE} — 54-Card Poker-Table Edition`;
  if (el.titleHeading) el.titleHeading.textContent = GAME_TITLE;
  if (el.setupHeading) el.setupHeading.textContent = GAME_TITLE;
  applyUiScale(setupState.uiScale);
  applyTurnTimerSetting(setupState.turnTimerSeconds);

  renderSetupScreen();
  bindEvents();
})();
