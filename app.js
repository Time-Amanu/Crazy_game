/* Crazy 54-Card Game — Interactive Frontend & Animations */
(function () {
  'use strict';

  const Rules = window.CrazyRules;
  const AI = window.CrazyAI;
  const SFX = window.CrazySounds;

  const AVATAR_COLORS = ['#e11d48', '#2563eb', '#d97706', '#7c3aed', '#0891b2', '#059669'];
  const DEFAULT_BOT_NAMES = ['Nova', 'Atlas', 'Milo', 'Zara', 'Kai', 'Echo'];

  // ---------- Setup Configuration State ----------
  const setupState = {
    preset: 'solo',
    playerCount: 4,
    handSize: Rules.getDefaultHandSize(4),
    handSizeAuto: true,
    direction: 'cw',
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
        next.push({
          name: `Player ${i + 1}`,
          isHuman: true,
          difficulty: 'normal',
        });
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
  let lastHumanRevealedId = null;
  let handSortMode = 'suit';
  let fastSpeed = false;
  let aiTimer = null;
  let crazyWindowTimer = null;
  let crazyAiCheckTimer = null;
  let pendingWinTimer = null;
  let crazyBarRaf = null;
  let flashTags = {}; // { playerIndex: { text, kind } }
  let captionText = '';
  let sweepModalState = null; // { suitOptions, activeIndex, selectedIds, bottomId, topId, sevenId, isHonorCustom }
  let dragState = null;
  let isAnimating = false;

  // ---------- DOM Cache ----------
  const $ = (id) => document.getElementById(id);

  const el = {
    setupScreen: $('setup-screen'),
    gameScreen: $('game-screen'),
    eventBanner: $('event-banner'),
    toastContainer: $('toast-container'),
    fxLayer: $('fx-layer'),
    confettiCanvas: $('confetti-canvas'),
    tableStage: $('table-stage'),

    // Setup
    presetBtns: $('preset-buttons'),
    pcDisplay: $('player-count-display'),
    pcPills: $('player-count-pills'),
    btnPcMinus: $('btn-pc-minus'),
    btnPcPlus: $('btn-pc-plus'),
    hsDisplay: $('hand-size-display'),
    hsAutoBadge: $('hand-size-auto-badge'),
    btnHsMinus: $('btn-hs-minus'),
    btnHsPlus: $('btn-hs-plus'),
    btnHsAuto: $('btn-hs-auto'),
    dirBtns: $('direction-buttons'),
    modeBtns: $('mode-buttons'),
    modeHint: $('mode-hint'),
    seatList: $('seat-config-list'),
    btnStart: $('btn-start-game'),
    btnSetupRules: $('btn-setup-rules'),

    // HUD
    hudRound: $('hud-round'),
    hudMode: $('hud-mode'),
    hudDirection: $('hud-direction'),
    btnToggleMode: $('btn-toggle-mode'),
    btnSpeed: $('btn-speed'),
    btnSound: $('btn-sound'),
    btnLog: $('btn-log'),
    btnRules: $('btn-rules'),
    btnNewSetup: $('btn-new-setup'),

    // Table
    directionRing: $('direction-ring'),
    opponentsLayer: $('opponents-layer'),
    penaltyBanner: $('penalty-banner'),
    drawPileBtn: $('draw-pile-btn'),
    drawCount: $('draw-count'),
    suitMedallion: $('suit-medallion'),
    suitMedallionIcon: $('suit-medallion-icon'),
    suitMedallionLabel: $('suit-medallion-label'),
    neutralizedBadge: $('neutralized-badge'),
    openingBadge: $('opening-badge'),
    discardZone: $('discard-zone'),
    discardStack: $('discard-stack'),
    turnCaption: $('turn-caption'),

    // Dock
    activePlayerDot: $('active-player-dot'),
    humanName: $('human-name'),
    humanCardCount: $('human-card-count'),
    humanTurnStatus: $('human-turn-status'),
    btnDrawAction: $('btn-draw-action'),
    btnSweepAction: $('btn-sweep-action'),
    btnEndTurn: $('btn-end-turn'),
    btnFinalizeWin: $('btn-finalize-win'),
    btnCallCrazy: $('btn-call-crazy'),
    crazyTimerBar: $('crazy-timer-bar'),
    btnSortSuit: $('btn-sort-suit'),
    btnSortRank: $('btn-sort-rank'),
    playerHand: $('player-hand'),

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

    logDrawer: $('log-drawer'),
    logList: $('log-list'),
    btnLogClose: $('btn-log-close'),
  };

  // ---------- Utility / Timers ----------

  function clearTimers() {
    clearTimeout(aiTimer); aiTimer = null;
    clearTimeout(crazyWindowTimer); crazyWindowTimer = null;
    clearTimeout(crazyAiCheckTimer); crazyAiCheckTimer = null;
    clearTimeout(pendingWinTimer); pendingWinTimer = null;
    if (crazyBarRaf) {
      cancelAnimationFrame(crazyBarRaf);
      crazyBarRaf = null;
    }
    el.crazyTimerBar.style.transform = 'scaleX(0)';
  }

  function speedMs(ms) {
    return fastSpeed ? Math.round(ms * 0.48) : ms;
  }

  function showToast(text, kind) {
    const t = document.createElement('div');
    t.className = `toast ${kind ? 'toast-' + kind : ''}`;
    t.textContent = text;
    el.toastContainer.appendChild(t);
    setTimeout(() => {
      t.style.opacity = '0';
      t.style.transition = 'opacity 0.25s ease';
      setTimeout(() => t.remove(), 260);
    }, 2800);
  }

  let bannerTimer = null;
  function flashBanner(text, variant) {
    clearTimeout(bannerTimer);
    el.eventBanner.className = `event-banner ${variant || ''}`;
    el.eventBanner.textContent = text;
    // restart animation
    void el.eventBanner.offsetWidth;
    el.eventBanner.classList.remove('hidden');
    bannerTimer = setTimeout(() => {
      el.eventBanner.classList.add('hidden');
    }, speedMs(1350));
  }

  function shakeTable() {
    el.tableStage.classList.remove('shake');
    void el.tableStage.offsetWidth;
    el.tableStage.classList.add('shake');
    setTimeout(() => el.tableStage.classList.remove('shake'), 450);
  }

  function setFlashTag(playerIdx, text, kind) {
    flashTags[playerIdx] = { text, kind: kind || '' };
    renderOpponents();
    setTimeout(() => {
      if (flashTags[playerIdx] && flashTags[playerIdx].text === text) {
        delete flashTags[playerIdx];
        renderOpponents();
      }
    }, speedMs(1800));
  }

  // ---------- Card DOM Factory ----------

  function getCardPowerBadge(card) {
    if (Rules.isJoker(card)) return { label: 'SWITCH', cls: 'tag-switch' };
    if (card.rank === '8' || card.rank === 'J') return { label: 'SWITCH', cls: 'tag-switch' };
    if (card.rank === '5') return { label: 'SKIP', cls: 'tag-skip' };
    if (card.rank === '7') return { label: 'SWEEP', cls: 'tag-sweep' };
    if (Rules.isAceOfSpades(card)) return { label: '+5 ATK', cls: 'tag-attack' };
    if (card.rank === '2') return { label: '+2 ATK', cls: 'tag-attack' };
    return null;
  }

  function createCardElement(card, extraClass) {
    const div = document.createElement('div');
    if (Rules.isJoker(card)) {
      const colorCls = card.jokerColor === 'red' ? 'joker-red' : 'joker-black';
      div.className = `card card-joker ${colorCls} ${extraClass || ''}`;
      div.innerHTML = `
        <div class="card-corner">
          <span class="card-rank">JK</span>
          <span class="card-suit-sm">★</span>
        </div>
        <div class="card-center">
          <span class="joker-art">${card.jokerColor === 'red' ? '🃏' : '♛'}</span>
          <span class="joker-label">JOKER</span>
        </div>
        <span class="card-power-tag tag-switch">SWITCH</span>
        <div class="card-corner bottom">
          <span class="card-rank">JK</span>
          <span class="card-suit-sm">★</span>
        </div>
      `;
    } else {
      const meta = Rules.SUIT_META[card.suit];
      const badge = getCardPowerBadge(card);
      div.className = `card ${meta.color} ${extraClass || ''}`;
      div.innerHTML = `
        <div class="card-corner">
          <span class="card-rank">${card.rank}</span>
          <span class="card-suit-sm">${meta.symbol}</span>
        </div>
        <div class="card-center">
          <span class="card-suit-lg">${meta.symbol}</span>
        </div>
        ${badge ? `<span class="card-power-tag ${badge.cls}">${badge.label}</span>` : ''}
        <div class="card-corner bottom">
          <span class="card-rank">${card.rank}</span>
          <span class="card-suit-sm">${meta.symbol}</span>
        </div>
      `;
    }
    div.dataset.cardId = card.id;
    return div;
  }

  function createCardBackElement() {
    const div = document.createElement('div');
    div.className = 'card card-back';
    div.innerHTML = `<div class="card-back-inner"><span class="back-emblem">★</span></div>`;
    return div;
  }

  // ---------- Flying Card Animation ----------

  function animateFlyCard(cardOrBack, fromEl, toEl, delayMs) {
    if (!fromEl || !toEl) return;
    const startRect = fromEl.getBoundingClientRect();
    const endRect = toEl.getBoundingClientRect();
    if (startRect.width === 0 || endRect.width === 0) return;

    const fly = cardOrBack ? createCardElement(cardOrBack) : createCardBackElement();
    fly.style.position = 'fixed';
    fly.style.left = `${startRect.left + startRect.width / 2}px`;
    fly.style.top = `${startRect.top + startRect.height / 2}px`;
    fly.style.margin = '0';
    fly.style.transform = 'translate(-50%, -50%) scale(0.78)';
    fly.style.transition = 'none';
    fly.style.pointerEvents = 'none';
    fly.style.zIndex = '82';
    el.fxLayer.appendChild(fly);

    const dur = speedMs(320);
    setTimeout(() => {
      fly.style.transition = `transform ${dur}ms cubic-bezier(0.22, 1, 0.36, 1), left ${dur}ms cubic-bezier(0.22, 1, 0.36, 1), top ${dur}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${Math.round(dur * 0.4)}ms ease`;
      fly.style.left = `${endRect.left + endRect.width / 2}px`;
      fly.style.top = `${endRect.top + endRect.height / 2}px`;
      fly.style.transform = `translate(-50%, -50%) rotate(${(Math.random() * 14 - 7).toFixed(1)}deg) scale(1)`;
      setTimeout(() => {
        fly.style.opacity = '0';
        setTimeout(() => fly.remove(), 140);
      }, dur - 40);
    }, delayMs || 15);
  }

  function getSeatAnchorEl(playerIdx) {
    if (playerIdx === viewerIndex) return el.playerHand;
    return el.opponentsLayer.querySelector(`[data-player-index="${playerIdx}"]`);
  }

  // ---------- Confetti Celebration ----------

  let confettiAnim = null;
  function launchConfetti() {
    const canvas = el.confettiCanvas;
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const colors = ['#f2cf84', '#10b981', '#22d3ee', '#fb7185', '#a78bfa', '#ffffff'];
    const particles = Array.from({ length: 120 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * canvas.height * 0.4,
      r: 4 + Math.random() * 6,
      vx: (Math.random() - 0.5) * 4,
      vy: 2.5 + Math.random() * 4.5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.16,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));

    const start = performance.now();
    function frame(now) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const elapsed = now - start;
      let alive = 0;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.06;
        p.rot += p.vrot;
        if (p.y < canvas.height + 30) alive++;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r * 0.6);
        ctx.restore();
      }
      if (alive > 0 && elapsed < 4200) {
        confettiAnim = requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    if (confettiAnim) cancelAnimationFrame(confettiAnim);
    confettiAnim = requestAnimationFrame(frame);
  }

  // ---------- SETUP SCREEN UI ----------

  function renderSetupScreen() {
    el.pcDisplay.textContent = setupState.playerCount;
    el.pcPills.querySelectorAll('.pill-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.count) === setupState.playerCount);
    });

    el.hsDisplay.textContent = setupState.handSize;
    el.hsAutoBadge.classList.toggle('hidden', !setupState.handSizeAuto);

    el.presetBtns.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.preset === setupState.preset);
    });
    el.dirBtns.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.dir === setupState.direction);
    });
    el.modeBtns.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === setupState.ruleMode);
    });
    el.modeHint.textContent =
      setupState.ruleMode === 'strict'
        ? 'Highlights legal cards & prevents illegal plays.'
        : 'Any card can be played! Call Crazy! to catch cheaters (+5 penalty).';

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
      nameInput.addEventListener('input', () => {
        seat.name = nameInput.value.trim() || `Player ${idx + 1}`;
      });

      const roleSelect = document.createElement('select');
      roleSelect.className = 'seat-select';
      roleSelect.innerHTML = `
        <option value="human" ${seat.isHuman ? 'selected' : ''}>Human</option>
        <option value="ai" ${!seat.isHuman ? 'selected' : ''}>AI Bot</option>
      `;
      roleSelect.addEventListener('change', () => {
        seat.isHuman = roleSelect.value === 'human';
        renderSetupScreen();
      });

      const diffSelect = document.createElement('select');
      diffSelect.className = 'seat-select';
      diffSelect.style.visibility = seat.isHuman ? 'hidden' : 'visible';
      diffSelect.innerHTML = `
        <option value="easy" ${seat.difficulty === 'easy' ? 'selected' : ''}>Easy</option>
        <option value="normal" ${seat.difficulty === 'normal' ? 'selected' : ''}>Normal</option>
        <option value="smart" ${seat.difficulty === 'smart' ? 'selected' : ''}>Smart</option>
      `;
      diffSelect.addEventListener('change', () => {
        seat.difficulty = diffSelect.value;
      });

      row.appendChild(dot);
      row.appendChild(nameInput);
      row.appendChild(roleSelect);
      row.appendChild(diffSelect);
      el.seatList.appendChild(row);
    });
  }

  function setPlayerCount(count) {
    const clamped = Math.max(2, Math.min(6, count));
    setupState.playerCount = clamped;
    if (setupState.handSizeAuto) {
      setupState.handSize = Rules.getDefaultHandSize(clamped);
    } else {
      const maxAllowed = Math.floor(50 / clamped);
      setupState.handSize = Math.min(setupState.handSize, maxAllowed);
    }
    syncSeatsToCount(clamped);
    renderSetupScreen();
  }

  function startMatch() {
    SFX.unlock();
    SFX.shuffle();
    clearTimers();
    flashTags = {};

    // Ensure at least 1 human player exists? Allow even all-AI spectate if someone wants!
    const playersCfg = setupState.seats.map((s, i) => ({
      id: `p${i}`,
      name: s.name || `Player ${i + 1}`,
      isHuman: s.isHuman,
      difficulty: s.difficulty,
    }));

    gameState = Rules.createGameState({
      players: playersCfg,
      handSize: setupState.handSize,
      direction: setupState.direction,
      ruleMode: setupState.ruleMode,
    });

    const firstHuman = gameState.players.findIndex((p) => p.isHuman);
    viewerIndex = firstHuman >= 0 ? firstHuman : 0;
    lastHumanRevealedId = null;

    captionText = gameState.log[0]?.text || 'Match started!';
    el.setupScreen.classList.add('hidden');
    el.gameScreen.classList.remove('hidden');
    el.roundOverModal.classList.add('hidden');

    renderAll();
    onTurnEntered();
  }

  // ---------- RENDERING ----------

  function getHumanPlayerCount() {
    return gameState.players.filter((p) => p.isHuman).length;
  }

  function isMultiHuman() {
    return getHumanPlayerCount() >= 2;
  }

  function renderAll() {
    if (!gameState) return;
    renderHUD();
    renderOpponents();
    renderCenter();
    renderPlayerDock();
    renderLog();
  }

  function renderHUD() {
    el.hudRound.textContent = `Round ${gameState.roundNumber}`;
    el.hudMode.textContent = gameState.ruleMode === 'honor' ? 'HONOR MODE' : 'STRICT';
    el.hudMode.className = `hud-pill ${gameState.ruleMode === 'honor' ? 'mode-honor' : 'mode-strict'}`;
    el.hudDirection.textContent = gameState.direction === 'cw' ? '↻ CW' : '↺ CCW';
    el.directionRing.className = `direction-ring ${gameState.direction}`;
    el.btnSpeed.textContent = fastSpeed ? '2× Speed' : '1× Speed';
    el.btnSound.textContent = SFX.isMuted() ? '🔇 Muted' : '🔊 Sound';
    el.btnSortSuit.classList.toggle('active', handSortMode === 'suit');
    el.btnSortRank.classList.toggle('active', handSortMode === 'rank');
  }

  function computeSeatCoords(totalOpponents) {
    // Returns [{x%, y%}] arranged around top/sides of the oval table
    // Spread nicely clockwise from left-bottom to right-bottom
    const layouts = {
      1: [{ x: 50, y: 15 }],
      2: [{ x: 20, y: 26 }, { x: 80, y: 26 }],
      3: [{ x: 12, y: 48 }, { x: 50, y: 14 }, { x: 88, y: 48 }],
      4: [{ x: 12, y: 52 }, { x: 28, y: 16 }, { x: 72, y: 16 }, { x: 88, y: 52 }],
      5: [{ x: 11, y: 54 }, { x: 20, y: 19 }, { x: 50, y: 12 }, { x: 80, y: 19 }, { x: 89, y: 54 }],
    };
    return layouts[totalOpponents] || layouts[3];
  }

  function renderOpponents() {
    el.opponentsLayer.innerHTML = '';
    const n = gameState.players.length;
    const opps = [];
    // Order seats clockwise visually starting from viewerIndex's left
    for (let step = 1; step < n; step++) {
      const idx = (viewerIndex + step) % n;
      opps.push(idx);
    }
    const coords = computeSeatCoords(opps.length);

    opps.forEach((pIdx, slotIdx) => {
      const p = gameState.players[pIdx];
      const pos = coords[slotIdx];
      const seat = document.createElement('div');
      const isActive = pIdx === gameState.currentPlayerIndex && gameState.phase !== 'round_over';
      const isLow = p.hand.length <= 2 && p.hand.length > 0;
      seat.className = `opp-seat ${isActive ? 'is-active' : ''} ${isLow ? 'is-low' : ''}`;
      seat.style.left = `${pos.x}%`;
      seat.style.top = `${pos.y}%`;
      seat.dataset.playerIndex = pIdx;

      const badge = document.createElement('div');
      badge.className = 'opp-badge';

      const avatar = document.createElement('div');
      avatar.className = 'opp-avatar';
      avatar.style.background = AVATAR_COLORS[p.colorIndex % AVATAR_COLORS.length];
      avatar.textContent = p.name.slice(0, 1).toUpperCase();

      const nameWrap = document.createElement('div');
      nameWrap.className = 'opp-name-wrap';
      const nameEl = document.createElement('span');
      nameEl.className = 'opp-name';
      nameEl.textContent = p.name;
      const roleEl = document.createElement('span');
      roleEl.className = 'opp-role';
      roleEl.textContent = p.isHuman ? 'Human' : `${p.difficulty} AI`;
      nameWrap.appendChild(nameEl);
      nameWrap.appendChild(roleEl);

      const count = document.createElement('span');
      count.className = 'count-badge';
      count.textContent = p.hand.length;

      badge.appendChild(avatar);
      badge.appendChild(nameWrap);
      badge.appendChild(count);
      seat.appendChild(badge);

      // Mini card backs fan
      const fan = document.createElement('div');
      fan.className = 'opp-fan';
      const showCount = Math.min(p.hand.length, 8);
      for (let i = 0; i < showCount; i++) {
        const mb = document.createElement('div');
        mb.className = 'mini-back';
        fan.appendChild(mb);
      }
      if (p.hand.length > 8) {
        const more = document.createElement('span');
        more.className = 'mini-more';
        more.textContent = `+${p.hand.length - 8}`;
        fan.appendChild(more);
      }
      seat.appendChild(fan);

      // Optional flash tag (SKIPPED, +5, DRAW 1, BUSTED)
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
    // Draw pile
    el.drawCount.textContent = gameState.drawPile.length;
    const isHumanTurn =
      gameState.players[viewerIndex]?.isHuman &&
      gameState.currentPlayerIndex === viewerIndex &&
      gameState.phase === 'playing' &&
      gameState.pendingWinIndex === null;
    el.drawPileBtn.classList.toggle('can-draw', isHumanTurn);

    // Penalty banner
    if (gameState.pendingPenalty && gameState.pendingPenalty.amount > 0) {
      const pen = gameState.pendingPenalty;
      el.penaltyBanner.classList.remove('hidden');
      el.penaltyBanner.querySelector('.penalty-amount').textContent = `+${pen.amount}`;
      el.penaltyBanner.querySelector('.penalty-desc').textContent = pen.requiresTwoOfSpades
        ? 'INCOMING! Counter ONLY with 2♠'
        : 'INCOMING! Counter with any 2';
    } else {
      el.penaltyBanner.classList.add('hidden');
    }

    // Active Suit Medallion
    const suit = gameState.activeSuit;
    if (suit && Rules.SUIT_META[suit]) {
      const meta = Rules.SUIT_META[suit];
      el.suitMedallion.className = `suit-medallion suit-${suit}`;
      el.suitMedallionIcon.textContent = meta.symbol;
      el.suitMedallionLabel.textContent = meta.label;
      if (prevRenderedSuit && prevRenderedSuit !== suit) {
        el.suitMedallion.classList.add('pop');
        setTimeout(() => el.suitMedallion.classList.remove('pop'), 400);
      }
    } else {
      el.suitMedallion.className = 'suit-medallion suit-none';
      el.suitMedallionIcon.textContent = '★';
      el.suitMedallionLabel.textContent = 'Open';
    }
    prevRenderedSuit = suit;

    // Status badges
    el.neutralizedBadge.classList.toggle(
      'hidden',
      !(gameState.lastCardIsSwitcher && !gameState.isOpeningPlayPending && gameState.discardPile.length > 0)
    );
    el.openingBadge.classList.toggle('hidden', !gameState.isOpeningPlayPending);

    // Discard stack (show last 3 cards subtly fanned)
    el.discardStack.innerHTML = '';
    if (!gameState.discardPile.length) {
      const empty = document.createElement('div');
      empty.className = 'discard-empty';
      empty.textContent = 'Play Opening Card (No Joker)';
      el.discardStack.appendChild(empty);
    } else {
      const slice = gameState.discardPile.slice(-3);
      slice.forEach((card, i) => {
        const cEl = createCardElement(card);
        const offset = slice.length - 1 - i;
        const rot = offset === 0 ? 0 : offset === 1 ? -6 : 5;
        const dx = offset === 0 ? 0 : offset === 1 ? -5 : 6;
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

    el.humanName.textContent = viewer.name;
    el.humanCardCount.textContent = viewer.hand.length;
    el.activePlayerDot.classList.toggle('active', isMyTurn);

    if (gameState.pendingWinIndex !== null) {
      el.humanTurnStatus.textContent = 'Pending Win';
      el.humanTurnStatus.className = 'turn-status-pill';
    } else if (isMyTurn) {
      el.humanTurnStatus.textContent = gameState.pendingPenalty
        ? `Face +${gameState.pendingPenalty.amount}!`
        : gameState.hasDrawnThisTurn
          ? 'Play Drawn or End'
          : 'Your Turn';
      el.humanTurnStatus.className = 'turn-status-pill';
    } else {
      const activeP = gameState.players[gameState.currentPlayerIndex];
      el.humanTurnStatus.textContent =
        gameState.phase === 'round_over'
          ? 'Round Over'
          : `${activeP?.name || '...'}’s Turn`;
      el.humanTurnStatus.className = 'turn-status-pill waiting';
    }

    // Action buttons
    if (gameState.pendingPenalty && gameState.pendingPenalty.amount > 0 && isMyTurn) {
      el.btnDrawAction.textContent = `Draw +${gameState.pendingPenalty.amount} Penalty`;
      el.btnDrawAction.classList.add('btn-danger-pulse');
      el.btnDrawAction.disabled = false;
    } else {
      el.btnDrawAction.textContent = 'Draw Card';
      el.btnDrawAction.classList.remove('btn-danger-pulse');
      el.btnDrawAction.disabled = !isMyTurn || gameState.hasDrawnThisTurn;
    }

    // 7-Sweep Combo button
    const sweepOptions = isMyTurn ? Rules.getAvailableSweepOptions(gameState, viewerIndex) : [];
    const hasUsefulSweep = sweepOptions.some((o) => o.hasExtras || o.type === 'rank_bridge');
    const honorHasSeven =
      isMyTurn &&
      gameState.ruleMode === 'honor' &&
      !gameState.pendingPenalty &&
      viewer.hand.some((c) => Rules.isSeven(c));
    el.btnSweepAction.classList.toggle('hidden', !(hasUsefulSweep || honorHasSeven));

    // End Turn button
    const showEndTurn =
      isMyTurn &&
      !gameState.pendingPenalty &&
      (gameState.hasDrawnThisTurn || gameState.ruleMode === 'honor');
    el.btnEndTurn.classList.toggle('hidden', !showEndTurn);
    el.btnEndTurn.textContent = gameState.hasDrawnThisTurn ? 'End Turn' : 'Pass Turn';

    // Finalize Pending Win button (in Honor Mode when human emptied hand)
    el.btnFinalizeWin.classList.toggle(
      'hidden',
      !(gameState.pendingWinIndex === viewerIndex && viewer.isHuman)
    );

    // Call Crazy! button (available in Honor Mode whenever lastMove can be challenged & viewer != offender)
    const canCallCrazy =
      gameState.ruleMode === 'honor' &&
      gameState.lastMove &&
      gameState.lastMove.canChallenge &&
      !gameState.lastMove.resolved &&
      gameState.lastMove.playerIndex !== viewerIndex &&
      viewer.isHuman;
    el.btnCallCrazy.classList.toggle('hidden', !canCallCrazy);

    // Render hand cards
    const sorted = Rules.sortHand(viewer.hand, handSortMode);
    const sweepReadyIds = new Set();
    for (const opt of sweepOptions) {
      if (opt.hasExtras || opt.type === 'rank_bridge') {
        sweepReadyIds.add(opt.sevenCard.id);
      }
    }

    // Dynamic overlap so hand stays clean at 6, 10, 16+ cards
    const count = sorted.length;
    const availW = Math.max(320, window.innerWidth - 64);
    const cardW = window.innerWidth <= 820 ? 68 : 84;
    let overlap = -22;
    if (count > 1) {
      const needed = count * cardW;
      if (needed > availW) {
        overlap = Math.max(-cardW + 28, Math.floor((availW - cardW) / (count - 1) - cardW));
      } else if (count <= 7) {
        overlap = 8;
      } else if (count <= 10) {
        overlap = -10;
      }
    }
    el.playerHand.style.setProperty('--hand-overlap', `${overlap}px`);

    el.playerHand.innerHTML = '';
    sorted.forEach((card, i) => {
      const classes = [];
      if (isMyTurn) {
        if (gameState.ruleMode === 'honor') {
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

      const startX = e.clientX;
      const startY = e.clientY;
      let dragging = false;
      let ghost = null;

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!dragging && Math.hypot(dx, dy) > 10) {
          dragging = true;
          dragState = { card, cardEl };
          cardEl.classList.add('dragging');
          ghost = createCardElement(card, 'drag-ghost');
          document.body.appendChild(ghost);
        }
        if (dragging && ghost) {
          ghost.style.left = `${ev.clientX}px`;
          ghost.style.top = `${ev.clientY}px`;
          const dropRect = el.discardZone.getBoundingClientRect();
          const over =
            ev.clientX >= dropRect.left - 24 &&
            ev.clientX <= dropRect.right + 24 &&
            ev.clientY >= dropRect.top - 24 &&
            ev.clientY <= dropRect.bottom + 24;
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
          const dropRect = el.discardZone.getBoundingClientRect();
          const droppedOnDiscard =
            ev.clientX >= dropRect.left - 30 &&
            ev.clientX <= dropRect.right + 30 &&
            ev.clientY >= dropRect.top - 30 &&
            ev.clientY <= dropRect.bottom + 30;
          dragState = null;
          if (droppedOnDiscard) {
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
    // Check if clicking a 7 with sweep options (on click, open sweep modal; on drag directly, play single card or sweep if rank-bridge required)
    if (!wasDragged && Rules.isSeven(card)) {
      const options = Rules.getAvailableSweepOptions(gameState, viewerIndex);
      const matchOpt = options.find((o) => o.suit === card.suit);
      if (matchOpt && (matchOpt.hasExtras || matchOpt.type === 'rank_bridge')) {
        openSweepModal(card.suit);
        return;
      }
      if (gameState.ruleMode === 'honor' && !gameState.pendingPenalty && gameState.players[viewerIndex].hand.length > 1) {
        // In Honor Mode, offer the sweep builder on click of a 7 so player can try legal or bluff sweeps
        openSweepModal(card.suit);
        return;
      }
    }

    const fromEl = cardEl || el.playerHand;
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
    playMoveFX(viewerIndex, card, res, fromEl);

    if (res.needsSuitPicker) {
      renderAll();
      openSuitPicker();
      return;
    }

    afterMoveResolved(viewerIndex, res);
  }

  function playMoveFX(pIdx, cardOrCards, res, fromEl) {
    const src = fromEl || getSeatAnchorEl(pIdx);
    const cards = Array.isArray(cardOrCards) ? cardOrCards : [cardOrCards];
    const topCard = cards[cards.length - 1];

    if (res.cards && res.cards.length > 1) {
      SFX.sweep(res.cards.length);
      cards.slice(0, 5).forEach((c, i) => animateFlyCard(c, src, el.discardZone, i * 65));
      flashBanner(`7-SWEEP! (${res.cards.length} Cards)`, 'sweep');
    } else {
      animateFlyCard(topCard, src, el.discardZone, 0);
      if (Rules.isAceOfSpades(topCard)) {
        SFX.attack();
        shakeTable();
        flashBanner('ACE OF SPADES! +5', 'danger');
      } else if (Rules.isTwo(topCard) && gameState.pendingPenalty) {
        SFX.attack();
        shakeTable();
        flashBanner(`STACKED! +${gameState.pendingPenalty.amount}`, 'danger');
      } else if (Rules.isFive(topCard) && !res.won) {
        SFX.skip();
        flashBanner('SKIPPED!', '');
        if (res.skippedPlayerIndex !== null && res.skippedPlayerIndex !== undefined) {
          setFlashTag(res.skippedPlayerIndex, 'SKIPPED!', 'tag-skip');
        }
      } else if (Rules.isSwitcher(topCard)) {
        SFX.switcher();
        if (res.neutralizedSwitcher) {
          flashBanner('SWITCHER NEUTRALIZED', '');
        }
      } else {
        SFX.playCard();
      }
    }

    captionText = gameState.log[0]?.text || '';
  }

  function afterMoveResolved(actorIdx, res) {
    renderAll();

    if (res.won && gameState.phase === 'round_over') {
      SFX.win();
      showRoundOverModal();
      return;
    }

    // Honor Mode pending win window (offender emptied hand illegally)
    if (res.pendingWin && gameState.pendingWinIndex !== null) {
      const actorIsHuman = gameState.players[actorIdx].isHuman;
      if (actorIsHuman) {
        scheduleAICrazyCheck(actorIdx, true);
      }
      pendingWinTimer = setTimeout(() => {
        if (gameState.pendingWinIndex !== null) {
          Rules.finalizePendingWin(gameState);
          SFX.win();
          renderAll();
          showRoundOverModal();
        }
      }, speedMs(3500));
      return;
    }

    // In Honor Mode, if a human made a move (legal or illegal), let AIs optionally Call Crazy!
    if (gameState.ruleMode === 'honor' && gameState.players[actorIdx].isHuman) {
      scheduleAICrazyCheck(actorIdx, false);
    }

    onTurnEntered();
  }

  function scheduleAICrazyCheck(offenderIdx, isPendingWin) {
    if (!gameState || gameState.ruleMode !== 'honor') return;
    if (!gameState.lastMove || !gameState.lastMove.wasIllegal) return;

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
      if (isPendingWin && gameState.pendingWinIndex !== null) {
        // Nobody caught them!
      }
    }, speedMs(isPendingWin ? 1400 : 1150));
  }

  // ---------- Suit Picker Modal ----------

  function openSuitPicker() {
    const viewer = gameState.players[gameState.suitPickerContext.playerIndex];
    const counts = { hearts: 0, diamonds: 0, clubs: 0, spades: 0 };
    for (const c of viewer.hand) {
      if (c.suit) counts[c.suit]++;
    }
    Rules.SUITS.forEach((s) => {
      $(`sc-count-${s}`).textContent = `${counts[s]} in hand`;
    });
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
    flashBanner(`SUIT → ${meta.symbol} ${meta.label.toUpperCase()}`, '');
    captionText = gameState.log[0]?.text || '';
    renderAll();

    if (gameState.ruleMode === 'honor' && gameState.players[actorIdx].isHuman) {
      scheduleAICrazyCheck(actorIdx, false);
    }
    onTurnEntered();
  }

  // ---------- 7-Sweep Combo Builder Modal ----------

  function openSweepModal(preferredSuit) {
    const viewer = gameState.players[viewerIndex];
    const options = Rules.getAvailableSweepOptions(gameState, viewerIndex);

    let isHonorCustom = false;
    let suitOptions = options.slice();

    if (!suitOptions.length && gameState.ruleMode === 'honor') {
      isHonorCustom = true;
      const sevens = viewer.hand.filter(Rules.isSeven);
      const seen = new Set();
      for (const s7 of sevens) {
        if (seen.has(s7.suit)) continue;
        seen.add(s7.suit);
        suitOptions.push({
          suit: s7.suit,
          sevenCard: s7,
          type: 'honor_custom',
          suitCards: viewer.hand.filter((c) => !Rules.isJoker(c) && c.suit === s7.suit),
          bonusSwitchers: viewer.hand.filter((c) => Rules.isSwitcher(c) && (Rules.isJoker(c) || c.suit !== s7.suit)),
          validBottomIds: viewer.hand.map((c) => c.id),
          bridgeCards: [],
        });
      }
    }

    if (!suitOptions.length) {
      showToast('No 7-Sweep combo available right now.', 'warn');
      return;
    }

    let activeIndex = 0;
    if (preferredSuit) {
      const idx = suitOptions.findIndex((o) => o.suit === preferredSuit);
      if (idx >= 0) activeIndex = idx;
    }

    sweepModalState = {
      suitOptions,
      activeIndex,
      selectedIds: new Set(),
      bottomId: null,
      topId: null,
      isHonorCustom,
    };

    initSweepSelectionForActiveOption();
    el.sweepModal.classList.remove('hidden');
    renderSweepModal();
  }

  function initSweepSelectionForActiveOption() {
    const opt = sweepModalState.suitOptions[sweepModalState.activeIndex];
    const selected = new Set();
    // Auto-select all cards of the sweep suit
    opt.suitCards.forEach((c) => selected.add(c.id));
    // Auto-select bottom card (prefer non-power card from validBottomIds)
    const validBottoms = opt.suitCards.filter((c) => opt.validBottomIds.includes(c.id));
    const sortedBottoms = validBottoms.slice().sort((a, b) => {
      const score = (c) =>
        Rules.isAceOfSpades(c) ? 5 :
        Rules.isSwitcher(c) ? 4 :
        Rules.isFive(c) ? 3 :
        Rules.isTwo(c) ? 2 :
        Rules.isSeven(c) ? 1 : 0;
      return score(a) - score(b);
    });
    const bottomId = sortedBottoms[0]?.id || opt.sevenCard.id;

    // Auto-pick top card (prefer power card like A♠, 5, 2, otherwise last suit card != bottom)
    const topCandidates = opt.suitCards.filter((c) => c.id !== bottomId);
    let topId = bottomId;
    if (topCandidates.length) {
      const powerTop =
        topCandidates.find(Rules.isAceOfSpades) ||
        topCandidates.find(Rules.isFive) ||
        topCandidates.find(Rules.isTwo) ||
        topCandidates[topCandidates.length - 1];
      topId = powerTop.id;
    }

    sweepModalState.selectedIds = selected;
    sweepModalState.bottomId = bottomId;
    sweepModalState.topId = topId;
  }

  function renderSweepModal() {
    const st = sweepModalState;
    const opt = st.suitOptions[st.activeIndex];
    const viewer = gameState.players[viewerIndex];
    const topTable = Rules.getTopCard(gameState);

    // Tabs if multiple 7s
    el.sweepSuitTabs.innerHTML = '';
    if (st.suitOptions.length > 1) {
      st.suitOptions.forEach((o, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `sweep-tab ${i === st.activeIndex ? 'active' : ''}`;
        const m = Rules.SUIT_META[o.suit];
        btn.textContent = `7${m.symbol} ${m.label}`;
        btn.addEventListener('click', () => {
          st.activeIndex = i;
          initSweepSelectionForActiveOption();
          renderSweepModal();
        });
        el.sweepSuitTabs.appendChild(btn);
      });
    }

    el.sweepTableTop.textContent = topTable ? Rules.formatCard(topTable) : 'Empty (Opening)';
    el.sweepTableSuit.textContent = gameState.activeSuit
      ? `${Rules.SUIT_META[gameState.activeSuit].symbol} ${Rules.SUIT_META[gameState.activeSuit].label}`
      : 'Any (No Joker)';

    const typeLabels = {
      standard: 'Standard Sweep',
      rank_bridge: 'Rank-Bridge Sweep',
      opening: 'Opening Sweep',
      honor_custom: 'Honor Mode (Unrestricted)',
    };
    el.sweepTypeBadge.textContent = typeLabels[opt.type] || 'Sweep';

    // Ensure bottomId & topId stay inside selectedIds
    if (!st.selectedIds.has(st.bottomId)) {
      const fallback = Array.from(st.selectedIds).find((id) => opt.validBottomIds.includes(id));
      st.bottomId = fallback || Array.from(st.selectedIds)[0] || null;
    }
    if (!st.selectedIds.has(st.topId) || (st.selectedIds.size > 1 && st.topId === st.bottomId)) {
      const alt = Array.from(st.selectedIds).find((id) => id !== st.bottomId);
      st.topId = alt || st.bottomId;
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
          // In Strict Mode keep the required 7 selected
          if (gameState.ruleMode === 'strict' && card.id === opt.sevenCard.id) {
            showToast('The 7 card must stay in a 7-Sweep!', 'warn');
            return;
          }
          st.selectedIds.delete(card.id);
        } else {
          st.selectedIds.add(card.id);
        }
        renderSweepModal();
      });
      container.appendChild(cEl);
    };

    // Suit cards grid
    el.sweepSuitCards.innerHTML = '';
    Rules.sortHand(opt.suitCards, 'rank').forEach((c) => renderToggleCard(c, el.sweepSuitCards));

    // Bonus Switchers grid
    el.sweepBonusCards.innerHTML = '';
    if (opt.bonusSwitchers.length) {
      el.sweepBonusSection.classList.remove('hidden');
      opt.bonusSwitchers.forEach((c) => renderToggleCard(c, el.sweepBonusCards));
    } else {
      el.sweepBonusSection.classList.add('hidden');
    }

    // Honor mode other cards
    const shownIds = new Set([...opt.suitCards, ...opt.bonusSwitchers].map((c) => c.id));
    const others = viewer.hand.filter((c) => !shownIds.has(c.id));
    if (gameState.ruleMode === 'honor' && others.length) {
      el.sweepHonorSection.classList.remove('hidden');
      el.sweepOtherCards.innerHTML = '';
      Rules.sortHand(others, 'suit').forEach((c) => renderToggleCard(c, el.sweepOtherCards));
    } else {
      el.sweepHonorSection.classList.add('hidden');
    }

    const selectedCards = viewer.hand.filter((c) => st.selectedIds.has(c.id));

    // Bottom card pills
    el.sweepBottomPicker.innerHTML = '';
    selectedCards.forEach((c) => {
      const allowedBottom =
        gameState.ruleMode === 'honor' || opt.validBottomIds.includes(c.id);
      if (!allowedBottom) return;
      const pill = document.createElement('button');
      pill.type = 'button';
      const isRed = c.suit && Rules.SUIT_META[c.suit].color === 'red';
      pill.className = `order-pill ${isRed ? 'red' : ''} ${c.id === st.bottomId ? 'active-bottom' : ''}`;
      pill.textContent = Rules.formatCard(c);
      pill.addEventListener('click', () => {
        st.bottomId = c.id;
        if (st.topId === c.id && st.selectedIds.size > 1) {
          st.topId = selectedCards.find((x) => x.id !== c.id).id;
        }
        renderSweepModal();
      });
      el.sweepBottomPicker.appendChild(pill);
    });

    // Top card pills
    el.sweepTopPicker.innerHTML = '';
    selectedCards.forEach((c) => {
      if (selectedCards.length > 1 && c.id === st.bottomId) return;
      const pill = document.createElement('button');
      pill.type = 'button';
      const isRed = c.suit && Rules.SUIT_META[c.suit].color === 'red';
      pill.className = `order-pill ${isRed ? 'red' : ''} ${c.id === st.topId ? 'active-top' : ''}`;
      pill.textContent = Rules.formatCard(c);
      pill.addEventListener('click', () => {
        st.topId = c.id;
        renderSweepModal();
      });
      el.sweepTopPicker.appendChild(pill);
    });

    // Effect preview for chosen top card
    const topCard = selectedCards.find((c) => c.id === st.topId);
    if (topCard) {
      let msg = `Top card: ${Rules.formatCardWords(topCard)}`;
      if (Rules.isAceOfSpades(topCard)) msg += ' → Triggers +5 ATTACK! (Only 2♠ counters)';
      else if (Rules.isTwo(topCard)) msg += ' → Triggers +2 ATTACK stack!';
      else if (Rules.isFive(topCard)) msg += ' → Triggers SKIP next player!';
      else if (Rules.isSwitcher(topCard)) msg += ' → Opens Suit Picker!';
      else msg += ` → Sets active suit to ${Rules.SUIT_META[topCard.suit].label}.`;
      el.sweepEffectPreview.textContent = msg;
    } else {
      el.sweepEffectPreview.textContent = '';
    }

    // Validation message
    const cardIds = selectedCards.map((c) => c.id);
    const check = Rules.validateSweep(gameState, viewerIndex, cardIds, st.bottomId, st.topId);
    if (!check.legal && gameState.ruleMode === 'strict') {
      el.sweepValidationMsg.classList.remove('hidden');
      el.sweepValidationMsg.textContent = check.reason;
      el.btnSweepConfirm.disabled = true;
    } else if (!check.legal && gameState.ruleMode === 'honor') {
      el.sweepValidationMsg.classList.remove('hidden');
      el.sweepValidationMsg.textContent = `Honor Mode warning: this sweep can be caught by Call Crazy!`;
      el.btnSweepConfirm.disabled = false;
    } else {
      el.sweepValidationMsg.classList.add('hidden');
      el.btnSweepConfirm.disabled = false;
    }

    el.btnSweepConfirm.textContent = `Play Sweep (${selectedCards.length} card${selectedCards.length === 1 ? '' : 's'})`;

    // Enable "Play 7 Only" only if playing that 7 alone is allowed in current mode
    const singleSevenCheck = Rules.evaluateSingleCardPlay(gameState, viewerIndex, opt.sevenCard);
    el.btnSweepPlaySingle.disabled = gameState.ruleMode === 'strict' && !singleSevenCheck.legal;
    el.btnSweepPlaySingle.title = singleSevenCheck.legal ? '' : singleSevenCheck.reason;
  }

  function confirmSweepModal() {
    if (!sweepModalState) return;
    const st = sweepModalState;
    const cardIds = Array.from(st.selectedIds);
    const viewer = gameState.players[viewerIndex];
    const cards = viewer.hand.filter((c) => st.selectedIds.has(c.id));

    const res = Rules.playSweep(gameState, viewerIndex, cardIds, st.bottomId, st.topId);
    if (!res.ok) {
      SFX.illegalShake();
      showToast(res.error, 'error');
      return;
    }

    el.sweepModal.classList.add('hidden');
    sweepModalState = null;
    clearTimers();
    playMoveFX(viewerIndex, res.cards || cards, res, el.playerHand);

    if (res.needsSuitPicker) {
      renderAll();
      openSuitPicker();
      return;
    }

    afterMoveResolved(viewerIndex, res);
  }

  function playSevenOnlyFromModal() {
    if (!sweepModalState) return;
    const opt = sweepModalState.suitOptions[sweepModalState.activeIndex];
    el.sweepModal.classList.add('hidden');
    sweepModalState = null;
    handleHumanCardPlay(opt.sevenCard, el.playerHand, true);
  }

  // ---------- Draw / End Turn / Call Crazy ----------

  function handleDrawAction() {
    SFX.unlock();
    const viewer = gameState.players[viewerIndex];
    if (
      !viewer?.isHuman ||
      gameState.currentPlayerIndex !== viewerIndex ||
      gameState.phase !== 'playing' ||
      gameState.pendingWinIndex !== null
    ) {
      return;
    }

    clearTimers();

    if (gameState.pendingPenalty && gameState.pendingPenalty.amount > 0) {
      const amount = gameState.pendingPenalty.amount;
      const res = Rules.acceptPenalty(gameState, viewerIndex);
      if (!res.ok) return;
      SFX.attack();
      shakeTable();
      for (let i = 0; i < Math.min(res.amount, 5); i++) {
        animateFlyCard(null, el.drawPileBtn, el.playerHand, i * 60);
      }
      if (res.reshuffled) triggerReshuffleFX();
      flashBanner(`DREW +${res.amount} PENALTY`, 'danger');
      captionText = gameState.log[0]?.text || '';
      renderAll();
      onTurnEntered();
      return;
    }

    const res = Rules.drawCard(gameState, viewerIndex);
    if (!res.ok) {
      showToast(res.error, 'warn');
      return;
    }

    SFX.drawCard();
    animateFlyCard(null, el.drawPileBtn, el.playerHand, 0);
    if (res.reshuffled) triggerReshuffleFX();

    if (res.card) {
      if (res.playable) {
        showToast(`Drew ${Rules.formatCardWords(res.card)} — playable! Click it to play or End Turn.`, 'success');
      } else if (res.autoEnded) {
        showToast(`Drew ${Rules.formatCardWords(res.card)} — not playable. Turn ended.`, 'warn');
      }
    }

    captionText = gameState.log[0]?.text || '';
    renderAll();
    if (res.autoEnded) onTurnEntered();
  }

  function handleEndTurn() {
    SFX.unlock();
    const res = Rules.endTurn(gameState, viewerIndex);
    if (!res.ok) {
      SFX.illegalShake();
      showToast(res.error, 'error');
      return;
    }
    clearTimers();
    captionText = gameState.log[0]?.text || '';
    renderAll();
    if (res.wasIllegal && gameState.ruleMode === 'honor') {
      scheduleAICrazyCheck(viewerIndex, false);
    }
    onTurnEntered();
  }

  function executeCallCrazy(callerIdx) {
    clearTimers();
    const res = Rules.callCrazy(gameState, callerIdx);
    if (!res.ok) {
      showToast(res.error, 'warn');
      return;
    }

    el.passCurtain.classList.add('hidden');

    if (res.caught) {
      SFX.crazyBust();
      shakeTable();
      flashBanner(`BUSTED! ${res.offenderName} +${res.penaltyCount}`, 'danger');
      setFlashTag(res.offenderIndex, `+${res.penaltyCount} BUSTED`, 'tag-skip');
      for (let i = 0; i < Math.min(res.penaltyCount, 5); i++) {
        animateFlyCard(null, el.drawPileBtn, getSeatAnchorEl(res.offenderIndex), i * 65);
      }
      if (res.reshuffled) triggerReshuffleFX();
      showToast(`${res.callerName} called CRAZY! ${res.offenderName}'s illegal move (${res.reason}) was reversed + 5 penalty cards.`, 'error');
    } else {
      SFX.illegalShake();
      showToast(`${res.callerName} called CRAZY on ${res.offenderName} — false alarm! Move was legal.`, 'warn');
      if (gameState.phase === 'round_over') {
        renderAll();
        showRoundOverModal();
        return;
      }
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
    showToast('Draw pile reshuffled from discards!', 'success');
  }

  // ---------- Turn Orchestration (AI + Pass & Play) ----------

  function onTurnEntered() {
    if (!gameState || gameState.phase !== 'playing' || gameState.pendingWinIndex !== null) return;

    const curIdx = gameState.currentPlayerIndex;
    const curPlayer = gameState.players[curIdx];

    if (curPlayer.isHuman) {
      // Handle pass-and-play privacy curtain if switching to a different human
      if (isMultiHuman() && curIdx !== viewerIndex) {
        showPassCurtain(curIdx);
        return;
      }
      viewerIndex = curIdx;
      renderAll();
      return;
    }

    // AI Turn!
    // In Honor Mode, if the previous move is still challengeable by a human, give a clear countdown window
    const challengeableByHuman =
      gameState.ruleMode === 'honor' &&
      gameState.lastMove &&
      gameState.lastMove.canChallenge &&
      !gameState.lastMove.resolved &&
      gameState.lastMove.playerIndex !== viewerIndex &&
      gameState.players[viewerIndex]?.isHuman;

    const thinkDelay = challengeableByHuman ? speedMs(2800) : speedMs(820);

    if (challengeableByHuman) {
      startCrazyCountdownBar(thinkDelay);
    }

    aiTimer = setTimeout(() => {
      runAITurn(curIdx);
    }, thinkDelay);
  }

  function startCrazyCountdownBar(durationMs) {
    const start = performance.now();
    if (crazyBarRaf) cancelAnimationFrame(crazyBarRaf);
    function tick(now) {
      const pct = Math.max(0, 1 - (now - start) / durationMs);
      el.crazyTimerBar.style.transform = `scaleX(${pct})`;
      if (pct > 0 && gameState?.lastMove?.canChallenge) {
        crazyBarRaf = requestAnimationFrame(tick);
      } else {
        el.crazyTimerBar.style.transform = 'scaleX(0)';
      }
    }
    crazyBarRaf = requestAnimationFrame(tick);
  }

  function runAITurn(aiIdx) {
    if (!gameState || gameState.phase !== 'playing' || gameState.currentPlayerIndex !== aiIdx) return;

    const decision = AI.decideMove(gameState, aiIdx);
    const aiPlayer = gameState.players[aiIdx];
    const seatEl = getSeatAnchorEl(aiIdx);

    if (decision.type === 'accept_penalty') {
      const res = Rules.acceptPenalty(gameState, aiIdx);
      if (res.ok) {
        SFX.attack();
        shakeTable();
        setFlashTag(aiIdx, `DREW +${res.amount}`, 'tag-skip');
        for (let i = 0; i < Math.min(res.amount, 5); i++) {
          animateFlyCard(null, el.drawPileBtn, seatEl, i * 65);
        }
        if (res.reshuffled) triggerReshuffleFX();
        captionText = gameState.log[0]?.text || '';
      }
      renderAll();
      onTurnEntered();
      return;
    }

    if (decision.type === 'draw') {
      const res = Rules.drawCard(gameState, aiIdx);
      if (res.ok) {
        SFX.drawCard();
        animateFlyCard(null, el.drawPileBtn, seatEl, 0);
        setFlashTag(aiIdx, 'DREW 1', 'tag-draw');
        if (res.reshuffled) triggerReshuffleFX();
        captionText = gameState.log[0]?.text || '';
        renderAll();
        if (!res.autoEnded && res.playable) {
          // Pause briefly then AI plays the newly drawn card!
          aiTimer = setTimeout(() => runAITurn(aiIdx), speedMs(650));
          return;
        }
      }
      onTurnEntered();
      return;
    }

    if (decision.type === 'end_turn') {
      Rules.endTurn(gameState, aiIdx);
      captionText = gameState.log[0]?.text || '';
      renderAll();
      onTurnEntered();
      return;
    }

    if (decision.type === 'sweep') {
      const res = Rules.playSweep(
        gameState,
        aiIdx,
        decision.cardIds,
        decision.bottomCardId,
        decision.topCardId,
        decision.chosenSuit
      );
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

    // Fallback safeguard: draw
    Rules.drawCard(gameState, aiIdx);
    renderAll();
    onTurnEntered();
  }

  // ---------- Pass-and-Play Curtain ----------

  function showPassCurtain(nextHumanIdx) {
    const nextP = gameState.players[nextHumanIdx];
    el.passTitle.textContent = `Pass device to ${nextP.name}`;
    el.passSub.textContent = gameState.pendingPenalty
      ? `Warning: +${gameState.pendingPenalty.amount} draw penalty incoming!`
      : `Tap below when ready to reveal your hand (${nextP.hand.length} cards).`;
    el.passLastMove.textContent = captionText || 'Waiting to begin turn...';

    const canCall =
      gameState.ruleMode === 'honor' &&
      gameState.lastMove &&
      gameState.lastMove.canChallenge &&
      !gameState.lastMove.resolved &&
      gameState.lastMove.playerIndex !== nextHumanIdx;
    el.btnPassCrazy.classList.toggle('hidden', !canCall);
    el.btnPassCrazy.dataset.callerIndex = String(nextHumanIdx);

    el.passCurtain.classList.remove('hidden');
  }

  // ---------- Round Over Modal ----------

  function showRoundOverModal() {
    const winner = gameState.players[gameState.winnerIndex];
    el.roTitle.textContent = `${winner.name} Wins Round ${gameState.roundNumber}!`;
    el.roSub.textContent = `Emptied their hand first. Round wins: ${winner.roundsWon}`;

    const ranked = gameState.players
      .slice()
      .sort((a, b) => a.hand.length - b.hand.length || b.roundsWon - a.roundsWon);
    el.roScoreboard.innerHTML = '';
    ranked.forEach((p) => {
      const row = document.createElement('div');
      row.className = `score-row ${p.id === winner.id ? 'winner' : ''}`;
      row.innerHTML = `
        <span>${p.id === winner.id ? '🏆 ' : ''}${p.name}</span>
        <span>${p.hand.length} card${p.hand.length === 1 ? '' : 's'} left · <strong>${p.roundsWon}</strong> win${p.roundsWon === 1 ? '' : 's'}</span>
      `;
      el.roScoreboard.appendChild(row);
    });

    const extraTotal = gameState.handSize + 1;
    el.roNextNote.textContent = `Next Round Rule: ${winner.name} receives +1 extra card (${extraTotal} cards) and starts the round by playing any card of their choice (except a Joker).`;

    el.roundOverModal.classList.remove('hidden');
    launchConfetti();
  }

  function handleNextRound() {
    SFX.unlock();
    SFX.shuffle();
    clearTimers();
    flashTags = {};
    el.roundOverModal.classList.add('hidden');
    Rules.startNextRound(gameState);

    const starterIdx = gameState.currentPlayerIndex;
    if (gameState.players[starterIdx].isHuman && isMultiHuman()) {
      viewerIndex = starterIdx;
    } else if (!gameState.players[viewerIndex]?.isHuman) {
      const firstH = gameState.players.findIndex((p) => p.isHuman);
      if (firstH >= 0) viewerIndex = firstH;
    }

    captionText = gameState.log[0]?.text || '';
    renderAll();
    onTurnEntered();
  }

  // ---------- Event Binding ----------

  function bindEvents() {
    // Setup controls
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
    el.btnPcMinus.addEventListener('click', () => setPlayerCount(setupState.playerCount - 1));
    el.btnPcPlus.addEventListener('click', () => setPlayerCount(setupState.playerCount + 1));

    el.btnHsMinus.addEventListener('click', () => {
      setupState.handSizeAuto = false;
      setupState.handSize = Math.max(2, setupState.handSize - 1);
      renderSetupScreen();
    });
    el.btnHsPlus.addEventListener('click', () => {
      setupState.handSizeAuto = false;
      const maxH = Math.floor(50 / setupState.playerCount);
      setupState.handSize = Math.min(maxH, setupState.handSize + 1);
      renderSetupScreen();
    });
    el.btnHsAuto.addEventListener('click', () => {
      setupState.handSizeAuto = true;
      setupState.handSize = Rules.getDefaultHandSize(setupState.playerCount);
      renderSetupScreen();
    });

    el.dirBtns.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      setupState.direction = btn.dataset.dir;
      renderSetupScreen();
    });

    el.modeBtns.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      setupState.ruleMode = btn.dataset.mode;
      renderSetupScreen();
    });

    el.btnStart.addEventListener('click', startMatch);
    el.btnSetupRules.addEventListener('click', () => el.rulesModal.classList.remove('hidden'));

    // Top HUD
    el.btnToggleMode.addEventListener('click', () => {
      if (!gameState) return;
      gameState.ruleMode = gameState.ruleMode === 'strict' ? 'honor' : 'strict';
      showToast(
        gameState.ruleMode === 'honor'
          ? 'Switched to Honor Mode ("Call Crazy!")'
          : 'Switched to Strict Mode',
        'success'
      );
      renderAll();
    });

    el.btnSpeed.addEventListener('click', () => {
      fastSpeed = !fastSpeed;
      renderHUD();
    });
    el.btnSound.addEventListener('click', () => {
      SFX.toggleMute();
      renderHUD();
    });
    el.btnLog.addEventListener('click', () => el.logDrawer.classList.toggle('hidden'));
    el.btnLogClose.addEventListener('click', () => el.logDrawer.classList.add('hidden'));
    el.btnRules.addEventListener('click', () => el.rulesModal.classList.remove('hidden'));
    el.btnRulesClose.addEventListener('click', () => el.rulesModal.classList.add('hidden'));
    el.btnRulesOk.addEventListener('click', () => el.rulesModal.classList.add('hidden'));
    el.btnNewSetup.addEventListener('click', () => {
      clearTimers();
      el.suitModal.classList.add('hidden');
      el.sweepModal.classList.add('hidden');
      el.roundOverModal.classList.add('hidden');
      el.passCurtain.classList.add('hidden');
      el.logDrawer.classList.add('hidden');
      el.gameScreen.classList.add('hidden');
      el.setupScreen.classList.remove('hidden');
      renderSetupScreen();
    });

    // Game controls
    el.drawPileBtn.addEventListener('click', handleDrawAction);
    el.btnDrawAction.addEventListener('click', handleDrawAction);
    el.btnEndTurn.addEventListener('click', handleEndTurn);
    el.btnSweepAction.addEventListener('click', () => openSweepModal());
    el.btnCallCrazy.addEventListener('click', () => executeCallCrazy(viewerIndex));
    el.btnFinalizeWin.addEventListener('click', () => {
      clearTimers();
      if (Rules.finalizePendingWin(gameState)) {
        SFX.win();
        renderAll();
        showRoundOverModal();
      }
    });

    el.btnSortSuit.addEventListener('click', () => {
      handSortMode = 'suit';
      renderHUD();
      renderPlayerDock();
    });
    el.btnSortRank.addEventListener('click', () => {
      handSortMode = 'rank';
      renderHUD();
      renderPlayerDock();
    });

    // Suit picker
    el.suitModal.querySelectorAll('.suit-choice').forEach((btn) => {
      btn.addEventListener('click', () => selectPendingSuit(btn.dataset.suit));
    });

    // Sweep modal
    el.btnSweepClose.addEventListener('click', () => {
      el.sweepModal.classList.add('hidden');
      sweepModalState = null;
    });
    el.btnSweepCancel.addEventListener('click', () => {
      el.sweepModal.classList.add('hidden');
      sweepModalState = null;
    });
    el.btnSweepConfirm.addEventListener('click', confirmSweepModal);
    el.btnSweepPlaySingle.addEventListener('click', playSevenOnlyFromModal);

    // Pass-and-Play curtain
    el.btnPassReady.addEventListener('click', () => {
      el.passCurtain.classList.add('hidden');
      viewerIndex = gameState.currentPlayerIndex;
      renderAll();
    });
    el.btnPassCrazy.addEventListener('click', () => {
      const caller = Number(el.btnPassCrazy.dataset.callerIndex);
      executeCallCrazy(caller);
    });

    // Round Over modal
    el.btnRoNext.addEventListener('click', handleNextRound);
    el.btnRoSetup.addEventListener('click', () => {
      el.roundOverModal.classList.add('hidden');
      el.gameScreen.classList.add('hidden');
      el.setupScreen.classList.remove('hidden');
      renderSetupScreen();
    });

    // Keyboard shortcuts (1-4 for Suit Picker, Escape closes rules/sweep/log)
    window.addEventListener('keydown', (e) => {
      if (!el.suitModal.classList.contains('hidden')) {
        const map = { '1': 'hearts', '2': 'diamonds', '3': 'clubs', '4': 'spades' };
        if (map[e.key]) selectPendingSuit(map[e.key]);
      } else if (e.key === 'Escape') {
        if (!el.rulesModal.classList.contains('hidden')) el.rulesModal.classList.add('hidden');
        else if (!el.sweepModal.classList.contains('hidden')) {
          el.sweepModal.classList.add('hidden');
          sweepModalState = null;
        } else if (!el.logDrawer.classList.contains('hidden')) el.logDrawer.classList.add('hidden');
      }
    });

    window.addEventListener('resize', () => {
      if (gameState) renderPlayerDock();
    });
  }

  // ---------- Boot ----------
  renderSetupScreen();
  bindEvents();
})();
