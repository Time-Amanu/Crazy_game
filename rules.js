/* Crazy 54-Card Game — Pure Rules Engine (Browser + Node.js compatible) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CrazyRules = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'];
  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

  const SUIT_META = {
    hearts: { symbol: '♥', label: 'Hearts', color: 'red' },
    diamonds: { symbol: '♦', label: 'Diamonds', color: 'red' },
    clubs: { symbol: '♣', label: 'Clubs', color: 'black' },
    spades: { symbol: '♠', label: 'Spades', color: 'black' },
  };

  const SUIT_ORDER = { spades: 0, hearts: 1, clubs: 2, diamonds: 3 };
  const RANK_ORDER = {
    A: 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7,
    '8': 8, '9': 9, '10': 10, J: 11, Q: 12, K: 13, JOKER: 14,
  };

  // ---------- Card Helpers ----------

  function isJoker(card) {
    return !!card && card.rank === 'JOKER';
  }

  function isSwitcher(card) {
    return !!card && (card.rank === '8' || card.rank === 'J' || card.rank === 'JOKER');
  }

  function isAceOfSpades(card) {
    return !!card && card.rank === 'A' && card.suit === 'spades';
  }

  function isTwo(card) {
    return !!card && card.rank === '2';
  }

  function isTwoOfSpades(card) {
    return !!card && card.rank === '2' && card.suit === 'spades';
  }

  function isFive(card) {
    return !!card && card.rank === '5';
  }

  function isSeven(card) {
    return !!card && card.rank === '7';
  }

  function isAttack(card) {
    return isTwo(card) || isAceOfSpades(card);
  }

  function getDefaultHandSize(playerCount) {
    if (playerCount <= 2) return 10;
    if (playerCount <= 4) return 8;
    return 6;
  }

  function getBustLimit(playerCount) {
    if (playerCount >= 5) return 13;
    if (playerCount === 4) return 16;
    if (playerCount === 3) return 19;
    return null; // 2-player head-to-head has no hand-limit bust
  }

  function formatCard(card) {
    if (!card) return 'None';
    if (isJoker(card)) return card.jokerColor === 'red' ? 'Red Joker' : 'Black Joker';
    return `${card.rank}${SUIT_META[card.suit].symbol}`;
  }

  function formatCardWords(card) {
    if (!card) return 'None';
    if (isJoker(card)) return card.jokerColor === 'red' ? 'Red Joker' : 'Black Joker';
    return `${card.rank} of ${SUIT_META[card.suit].label}`;
  }

  function sortHand(hand, mode) {
    const copy = hand.slice();
    if (mode === 'rank') {
      copy.sort((a, b) => {
        const rd = RANK_ORDER[a.rank] - RANK_ORDER[b.rank];
        if (rd !== 0) return rd;
        if (isJoker(a) && isJoker(b)) return (a.jokerColor || '').localeCompare(b.jokerColor || '');
        return (SUIT_ORDER[a.suit] ?? 9) - (SUIT_ORDER[b.suit] ?? 9);
      });
    } else {
      // suit
      copy.sort((a, b) => {
        const sa = isJoker(a) ? 9 : SUIT_ORDER[a.suit];
        const sb = isJoker(b) ? 9 : SUIT_ORDER[b.suit];
        if (sa !== sb) return sa - sb;
        if (isJoker(a) && isJoker(b)) return (a.jokerColor || '').localeCompare(b.jokerColor || '');
        return RANK_ORDER[a.rank] - RANK_ORDER[b.rank];
      });
    }
    return copy;
  }

  // ---------- Deck & Crypto Fisher-Yates Shuffle ----------

  function cryptoRandom() {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return buf[0] / 0x100000000;
    }
    return Math.random();
  }

  function createDeck() {
    const deck = [];
    let id = 1;
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        deck.push({
          id: `c${id++}`,
          suit,
          rank,
          jokerColor: null,
        });
      }
    }
    deck.push({ id: `c${id++}`, suit: null, rank: 'JOKER', jokerColor: 'red' });
    deck.push({ id: `c${id++}`, suit: null, rank: 'JOKER', jokerColor: 'black' });
    return deck;
  }

  function fisherYatesPass(array, rand) {
    const arr = array.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function shuffle(array, rng) {
    const rand = rng || cryptoRandom;
    // Double-pass Fisher-Yates shuffle for true unpredictability with zero clustering
    return fisherYatesPass(fisherYatesPass(array, rand), rand);
  }

  function getActivePlayerCount(state) {
    return state.players.filter((p) => !p.eliminated).length;
  }

  function getTopCard(state) {
    if (!state.discardPile.length) return null;
    return state.discardPile[state.discardPile.length - 1];
  }

  function getNextPlayerIndex(state, fromIndex, steps) {
    const n = state.players.length;
    const s = steps === undefined ? 1 : steps;
    const dir = state.direction === 'ccw' ? -1 : 1;
    let idx = fromIndex;
    let remaining = s;
    let guard = 0;
    while (remaining > 0 && guard < n * 4) {
      idx = (((idx + dir) % n) + n) % n;
      if (!state.players[idx] || !state.players[idx].eliminated) {
        remaining--;
      }
      guard++;
    }
    return idx;
  }

  function checkAndTriggerBustWarning(state, playerIndex) {
    const limit = getBustLimit(state.players.length);
    const p = state.players[playerIndex];
    if (!limit || !p || p.eliminated) return false;
    if (p.hand.length >= limit) {
      if (state.bustGracePlayerIndex !== playerIndex) {
        state.bustGracePlayerIndex = playerIndex;
        addLog(
          state,
          `BUST WARNING: ${p.name} has ${p.hand.length} cards (limit ${limit}) — must drop below ${limit} this turn or bust!`,
          'penalty'
        );
      }
      return true;
    }
    if (state.bustGracePlayerIndex === playerIndex) {
      state.bustGracePlayerIndex = null;
    }
    return false;
  }

  /**
   * Resolves end-of-turn bust check for a player who just finished acting.
   * Returns { busted: boolean, rank: number | null, lastPlayerStanding: boolean }.
   */
  function resolveEndOfTurnBust(state, playerIndex, rng) {
    const limit = getBustLimit(state.players.length);
    const p = state.players[playerIndex];
    if (!limit || !p || p.eliminated) {
      return { busted: false, rank: null, lastPlayerStanding: false };
    }
    if (p.hand.length < limit) {
      if (state.bustGracePlayerIndex === playerIndex) {
        state.bustGracePlayerIndex = null;
        addLog(state, `${p.name} escaped the bust limit (${p.hand.length}/${limit})!`, 'system');
      }
      return { busted: false, rank: null, lastPlayerStanding: false };
    }

    // BUST! Rank last among currently active players and shuffle hand back into draw pile
    const activeBefore = getActivePlayerCount(state);
    p.eliminated = true;
    p.bustRank = activeBefore;
    p.declaredLastCard = false;
    state.bustGracePlayerIndex = null;

    const returned = p.hand.splice(0, p.hand.length);
    if (returned.length > 0) {
      state.drawPile = shuffle(state.drawPile.concat(returned), rng);
    }

    addLog(
      state,
      `${p.name} BUSTED with ${returned.length} cards (limit ${limit}) — ranked #${activeBefore}! Hand shuffled back into draw pile.`,
      'crazy'
    );

    const remaining = state.players.filter((pl) => !pl.eliminated);
    if (remaining.length === 1) {
      const winnerIdx = state.players.indexOf(remaining[0]);
      state.phase = 'round_over';
      state.winnerIndex = winnerIdx;
      state.pendingWinIndex = null;
      state.previousWinnerIndex = winnerIdx;
      state.players[winnerIdx].roundsWon += 1;
      addLog(state, `${state.players[winnerIdx].name} is the last player standing and WINS Round ${state.roundNumber}!`, 'win');
      return { busted: true, rank: activeBefore, lastPlayerStanding: true };
    }

    return { busted: true, rank: activeBefore, lastPlayerStanding: false };
  }

  function ensureDrawPile(state, rng) {
    if (state.drawPile.length > 0) return false;
    if (state.discardPile.length <= 1) return false;
    const top = state.discardPile.pop();
    const recycled = state.discardPile.splice(0, state.discardPile.length);
    state.drawPile = shuffle(recycled, rng);
    state.discardPile.push(top);
    state.reshuffleCount = (state.reshuffleCount || 0) + 1;
    addLog(state, `Draw pile exhausted — reshuffled ${state.drawPile.length} discard cards into draw pile.`, 'system');
    return true;
  }

  function drawOneFromPile(state, rng) {
    let reshuffled = false;
    if (state.drawPile.length === 0) {
      reshuffled = ensureDrawPile(state, rng);
    }
    if (state.drawPile.length === 0) {
      return { card: null, reshuffled };
    }
    return { card: state.drawPile.pop(), reshuffled };
  }

  function addLog(state, text, type) {
    state.log.unshift({
      id: ++state.logSeq,
      text,
      type: type || 'info',
      round: state.roundNumber,
    });
    if (state.log.length > 60) state.log.length = 60;
  }

  // ---------- Deep Snapshot for Honor Mode Reversal ----------

  function cloneCard(c) {
    return c ? { id: c.id, suit: c.suit, rank: c.rank, jokerColor: c.jokerColor } : null;
  }

  function captureCoreSnapshot(state) {
    return {
      players: state.players.map((p) => ({
        id: p.id,
        hand: p.hand.map(cloneCard),
        roundsWon: p.roundsWon,
        eliminated: p.eliminated,
        bustRank: p.bustRank,
      })),
      drawPile: state.drawPile.map(cloneCard),
      discardPile: state.discardPile.map(cloneCard),
      activeSuit: state.activeSuit,
      lastCardIsSwitcher: state.lastCardIsSwitcher,
      pendingPenalty: state.pendingPenalty ? { ...state.pendingPenalty } : null,
      currentPlayerIndex: state.currentPlayerIndex,
      hasDrawnThisTurn: state.hasDrawnThisTurn,
      lastDrawnCardId: state.lastDrawnCardId,
      isOpeningPlayPending: state.isOpeningPlayPending,
      bustGracePlayerIndex: state.bustGracePlayerIndex,
      direction: state.direction,
      phase: state.phase,
      winnerIndex: state.winnerIndex,
      pendingWinIndex: state.pendingWinIndex,
      reshuffleCount: state.reshuffleCount,
    };
  }

  function restoreCoreSnapshot(state, snap) {
    for (let i = 0; i < snap.players.length; i++) {
      state.players[i].hand = snap.players[i].hand.map(cloneCard);
      state.players[i].roundsWon = snap.players[i].roundsWon;
      state.players[i].eliminated = !!snap.players[i].eliminated;
      state.players[i].bustRank = snap.players[i].bustRank ?? null;
    }
    state.drawPile = snap.drawPile.map(cloneCard);
    state.discardPile = snap.discardPile.map(cloneCard);
    state.activeSuit = snap.activeSuit;
    state.lastCardIsSwitcher = snap.lastCardIsSwitcher;
    state.pendingPenalty = snap.pendingPenalty ? { ...snap.pendingPenalty } : null;
    state.currentPlayerIndex = snap.currentPlayerIndex;
    state.hasDrawnThisTurn = snap.hasDrawnThisTurn;
    state.lastDrawnCardId = snap.lastDrawnCardId;
    state.isOpeningPlayPending = snap.isOpeningPlayPending;
    state.bustGracePlayerIndex = snap.bustGracePlayerIndex ?? null;
    state.direction = snap.direction;
    state.phase = snap.phase;
    state.winnerIndex = snap.winnerIndex;
    state.pendingWinIndex = snap.pendingWinIndex;
    state.reshuffleCount = snap.reshuffleCount;
  }

  // ---------- Game & Round Setup ----------

  function createGameState(config, rng) {
    const players = config.players.map((p, idx) => ({
      id: p.id || `p${idx}`,
      name: p.name || `Player ${idx + 1}`,
      isHuman: !!p.isHuman,
      difficulty: p.difficulty || 'normal',
      hand: [],
      roundsWon: 0,
      totalPenaltyPoints: 0,
      declaredLastCard: false,
      eliminated: false,
      bustRank: null,
      colorIndex: idx,
    }));

    const handSize = Math.max(
      1,
      Math.min(Math.floor(50 / players.length), config.handSize || getDefaultHandSize(players.length))
    );

    const callCrazyEnabled = !!config.callCrazyEnabled;

    const state = {
      players,
      handSize,
      direction: config.direction === 'ccw' ? 'ccw' : 'cw',
      callCrazyEnabled,
      ruleMode: callCrazyEnabled && config.ruleMode === 'honor' ? 'honor' : 'strict',
      roundNumber: 0,
      previousWinnerIndex: null,
      drawPile: [],
      discardPile: [],
      lastDrop: null, // { playerIndex, playerName, actionType, cards, bottomId, topId }
      activeSuit: null,
      lastCardIsSwitcher: false,
      pendingPenalty: null, // { amount: number, requiresTwoOfSpades: boolean }
      currentPlayerIndex: 0,
      hasDrawnThisTurn: false,
      postDrawAfterPenalty: false,
      lastDrawnCardId: null,
      isOpeningPlayPending: false,
      bustGracePlayerIndex: null,
      phase: 'playing', // 'playing' | 'awaiting_suit' | 'round_over'
      suitPickerContext: null, // { playerIndex, cardId, sweepInfo }
      winnerIndex: null,
      pendingWinIndex: null, // used in Honor mode when winner's last move can still be challenged
      lastMove: null, // { id, playerIndex, actionType, cards, wasIllegal, missedLastCard, reason, snapshotBefore, canChallenge, resolved }
      moveSeq: 0,
      log: [],
      logSeq: 0,
      reshuffleCount: 0,
    };

    setupRound(state, rng);
    return state;
  }

  function setupRound(state, rng) {
    state.roundNumber += 1;
    state.drawPile = shuffle(createDeck(), rng);
    state.discardPile = [];
    state.lastDrop = null;
    state.activeSuit = null;
    state.lastCardIsSwitcher = false;
    state.pendingPenalty = null;
    state.hasDrawnThisTurn = false;
    state.postDrawAfterPenalty = false;
    state.lastDrawnCardId = null;
    state.bustGracePlayerIndex = null;
    state.phase = 'playing';
    state.suitPickerContext = null;
    state.winnerIndex = null;
    state.pendingWinIndex = null;
    state.lastMove = null;
    state.reshuffleCount = 0;

    for (const p of state.players) {
      p.hand = [];
      p.declaredLastCard = false;
      p.eliminated = false;
      p.bustRank = null;
    }

    // Deal base hand size (round-robin feels authentic)
    for (let c = 0; c < state.handSize; c++) {
      for (let i = 0; i < state.players.length; i++) {
        const card = state.drawPile.pop();
        if (card) state.players[i].hand.push(card);
      }
    }

    if (state.roundNumber === 1 || state.previousWinnerIndex === null) {
      // Game 1: flip 1 non-Joker card from draw pile to start discard pile
      let starter = state.drawPile.pop();
      let jokerReinserted = 0;
      while (starter && isJoker(starter)) {
        jokerReinserted++;
        // Shuffle Joker back into draw pile
        state.drawPile.push(starter);
        state.drawPile = shuffle(state.drawPile, rng);
        starter = state.drawPile.pop();
      }
      state.discardPile.push(starter);
      state.lastDrop = {
        playerIndex: -1,
        playerName: 'Opening Flip',
        actionType: 'flip',
        cards: [cloneCard(starter)],
        bottomId: starter.id,
        topId: starter.id,
      };
      state.activeSuit = starter.suit;
      state.lastCardIsSwitcher = isSwitcher(starter);
      state.isOpeningPlayPending = false;
      state.currentPlayerIndex = 0;

      if (jokerReinserted > 0) {
        addLog(
          state,
          `Round 1 started! Flipped ${jokerReinserted} Joker${jokerReinserted > 1 ? 's' : ''} (shuffled back in). Opening card: ${formatCard(starter)}.`,
          'round'
        );
      } else {
        addLog(state, `Round 1 started! Opening card flipped: ${formatCard(starter)}.`, 'round');
      }
      if (state.lastCardIsSwitcher) {
        addLog(state, `Opening card ${formatCard(starter)} is a Switcher — next Switcher played directly on it will be neutralized.`, 'system');
      }
    } else {
      // Consecutive round: previous winner receives 1 extra card and plays any card (except Joker)
      const winnerIdx = state.previousWinnerIndex;
      const extraCard = state.drawPile.pop();
      if (extraCard) state.players[winnerIdx].hand.push(extraCard);

      state.currentPlayerIndex = winnerIdx;
      state.isOpeningPlayPending = true;
      state.activeSuit = null;
      state.lastCardIsSwitcher = false;
      addLog(
        state,
        `Round ${state.roundNumber} started! ${state.players[winnerIdx].name} gets +1 extra card (${state.players[winnerIdx].hand.length} total) and opens with any card except a Joker.`,
        'round'
      );
    }

    return state;
  }

  function startNextRound(state, rng) {
    return setupRound(state, rng);
  }

  // ---------- Legality Engine ----------

  function evaluateSingleCardPlay(state, playerIndex, card) {
    const player = state.players[playerIndex];
    if (!player || !card) {
      return { legal: false, reason: 'Invalid card.' };
    }
    if (playerIndex !== state.currentPlayerIndex) {
      return { legal: false, reason: 'Not your turn.' };
    }
    if (state.phase !== 'playing') {
      return { legal: false, reason: 'Waiting for current action to finish.' };
    }

    // If player already drew this turn, in Strict Mode they may only play the newly drawn card
    if (state.hasDrawnThisTurn && state.lastDrawnCardId && card.id !== state.lastDrawnCardId) {
      return { legal: false, reason: 'After drawing, you may only play the newly drawn card or end your turn.' };
    }

    // Case 1: Opening play of consecutive round (discard pile is empty)
    if (state.isOpeningPlayPending || !getTopCard(state)) {
      if (isJoker(card)) {
        return { legal: false, reason: 'A Joker cannot be played as the very first card of a round.' };
      }
      return { legal: true, reason: 'Legal opening card.' };
    }

    // Case 2: Active draw penalty stack (+2 / +5 / +7...)
    if (state.pendingPenalty && state.pendingPenalty.amount > 0) {
      if (state.pendingPenalty.requiresTwoOfSpades) {
        if (isTwoOfSpades(card)) {
          return { legal: true, reason: '2♠ counters Ace of Spades (+7 stack)!' };
        }
        return {
          legal: false,
          reason: `Must counter Ace of Spades (+${state.pendingPenalty.amount}) ONLY with 2♠, or draw the penalty.`,
        };
      }
      if (isTwo(card)) {
        return { legal: true, reason: `Counters penalty stack (+${state.pendingPenalty.amount + 2})!` };
      }
      return {
        legal: false,
        reason: `Must counter +${state.pendingPenalty.amount} penalty with a 2, or draw the penalty.`,
      };
    }

    // Case 3: Normal play
    const top = getTopCard(state);
    if (isSwitcher(card)) {
      if (state.lastCardIsSwitcher) {
        return { legal: true, reason: 'Legal (Switcher neutralized — active suit stays the same).' };
      }
      return { legal: true, reason: 'Wild Switcher — choose the new active suit.' };
    }

    if (card.suit === state.activeSuit) {
      return { legal: true, reason: `Matches active suit (${SUIT_META[state.activeSuit].label}).` };
    }
    if (top && card.rank === top.rank) {
      return { legal: true, reason: `Matches rank (${top.rank}) — changes active suit to ${SUIT_META[card.suit].label}.` };
    }

    return {
      legal: false,
      reason: `Does not match active suit (${SUIT_META[state.activeSuit]?.label || '?'}) or rank (${top?.rank || '?'}).`,
    };
  }

  function canCardMatchTableForBottom(state, card) {
    if (state.isOpeningPlayPending || !getTopCard(state)) {
      return !isJoker(card);
    }
    if (state.pendingPenalty && state.pendingPenalty.amount > 0) {
      return false; // 7-sweeps cannot counter an active penalty stack
    }
    const top = getTopCard(state);
    if (card.suit === state.activeSuit) return true;
    if (top && card.rank === top.rank) return true;
    return false;
  }

  /**
   * Returns all available 7-sweep options for the current player.
   * Each option: { suit, sevenCard, type: 'opening'|'standard'|'rank_bridge',
   *   suitCards, bonusSwitchers, validBottomIds, bridgeCards }
   */
  function getAvailableSweepOptions(state, playerIndex) {
    if (playerIndex !== state.currentPlayerIndex || state.phase !== 'playing') return [];
    if (state.pendingPenalty && state.pendingPenalty.amount > 0) return [];
    if (state.hasDrawnThisTurn) {
      // After drawing, player may only initiate a sweep if the newly drawn card itself is a 7?
      // Rule: "If the newly drawn card is playable, you may play it immediately."
      // Allow sweep ONLY if the newly drawn card is a 7 that can trigger a sweep (and only using that 7).
      const drawn = state.players[playerIndex].hand.find((c) => c.id === state.lastDrawnCardId);
      if (!drawn || !isSeven(drawn)) return [];
    }

    const player = state.players[playerIndex];
    const hand = player.hand;
    const top = getTopCard(state);
    const isOpening = state.isOpeningPlayPending || !top;

    // Collect 7s in hand grouped by suit (Wait: if hasDrawnThisTurn, only consider drawn 7)
    const sevens = hand.filter((c) => {
      if (!isSeven(c)) return false;
      if (state.hasDrawnThisTurn && c.id !== state.lastDrawnCardId) return false;
      return true;
    });

    if (!sevens.length) return [];

    const options = [];
    const seenSuits = new Set();

    for (const sevenCard of sevens) {
      const suit = sevenCard.suit;
      if (seenSuits.has(suit)) continue;
      seenSuits.add(suit);

      const suitCards = hand.filter((c) => !isJoker(c) && c.suit === suit);
      const bonusSwitchers = hand.filter(
        (c) => isSwitcher(c) && (isJoker(c) || c.suit !== suit)
      );

      // Determine sweep legality & valid bottom cards
      let type = null;
      let validBottomIds = [];
      let bridgeCards = [];

      if (isOpening) {
        type = 'opening';
        // Any non-joker card in the suit can be bottom of opening sweep
        validBottomIds = suitCards.map((c) => c.id);
      } else if (suit === state.activeSuit) {
        type = 'standard';
        // Any card of this suit legally matches the active suit on bottom!
        validBottomIds = suitCards.map((c) => c.id);
      } else if (top && !isJoker(top)) {
        // Rank-bridge check: any card of this 7's suit matching top discard rank
        bridgeCards = suitCards.filter((c) => c.rank === top.rank);
        if (bridgeCards.length > 0) {
          type = 'rank_bridge';
          // In a rank-bridge sweep, bottom card MUST be a bridge card (unless player drew the 7, in which case they can't start a bridge sweep using a pre-existing bridge card)
          if (state.hasDrawnThisTurn) {
            continue;
          }
          validBottomIds = bridgeCards.map((c) => c.id);
        } else {
          continue;
        }
      } else {
        continue;
      }

      // Only show as a sweep combo option if there's actually at least 1 other card to sweep
      // (either another card of that suit or a bonus switcher).
      options.push({
        suit,
        sevenCard,
        type,
        suitCards,
        bonusSwitchers,
        validBottomIds,
        bridgeCards,
        hasExtras: suitCards.length > 1 || bonusSwitchers.length > 0,
      });
    }

    return options;
  }

  /**
   * Validates a 7-sweep combo play strictly.
   * cardIds: ordered array of card IDs? We take { cardIds, bottomCardId, topCardId }.
   */
  function validateSweep(state, playerIndex, cardIds, bottomCardId, topCardId) {
    const player = state.players[playerIndex];
    if (!player) return { legal: false, reason: 'Invalid player.' };
    if (playerIndex !== state.currentPlayerIndex) return { legal: false, reason: 'Not your turn.' };
    if (state.phase !== 'playing') return { legal: false, reason: 'Cannot play right now.' };
    if (state.pendingPenalty && state.pendingPenalty.amount > 0) {
      return { legal: false, reason: 'Cannot use a 7-Sweep to counter an active draw penalty stack.' };
    }

    if (!Array.isArray(cardIds) || cardIds.length < 1) {
      return { legal: false, reason: 'Select at least 1 card.' };
    }

    const uniqueIds = new Set(cardIds);
    if (uniqueIds.size !== cardIds.length) {
      return { legal: false, reason: 'Duplicate cards in sweep.' };
    }

    const cards = [];
    for (const id of cardIds) {
      const c = player.hand.find((h) => h.id === id);
      if (!c) return { legal: false, reason: 'Card not found in hand.' };
      cards.push(c);
    }

    const bottomCard = cards.find((c) => c.id === bottomCardId);
    const topCard = cards.find((c) => c.id === topCardId);
    if (!bottomCard || !topCard) {
      return { legal: false, reason: 'Must specify valid bottom and top cards from your selection.' };
    }
    if (cards.length > 1 && bottomCard.id === topCard.id) {
      return { legal: false, reason: 'Bottom card and top card must be different when playing multiple cards.' };
    }

    // Must contain at least one 7
    const sevens = cards.filter(isSeven);
    if (sevens.length === 0) {
      return { legal: false, reason: 'A sweep combo must include a 7.' };
    }

    // Check which suit is being swept:
    // Must have a 7 whose suit matches all non-switcher cards in the selection
    const top = getTopCard(state);
    const isOpening = state.isOpeningPlayPending || !top;

    // Candidate sweep suits come from the 7s in the selection
    let matchedSuit = null;
    let matchReason = '';

    for (const sCard of sevens) {
      const suit = sCard.suit;
      // Every non-switcher card in the sweep must share this suit
      const nonSwitchersMatch = cards.every((c) => isSwitcher(c) || c.suit === suit);
      if (!nonSwitchersMatch) continue;

      // Bottom card must not be a Joker on opening, and must legally match the table
      if (isOpening) {
        if (isJoker(bottomCard)) continue;
        // On opening, any card of the sweep suit (or non-joker switcher? keep bottom to suit card)
        if (bottomCard.suit !== suit) continue;
        matchedSuit = suit;
        matchReason = `Opening 7-Sweep (${SUIT_META[suit].label}).`;
        break;
      }

      if (bottomCard.suit === suit && suit === state.activeSuit) {
        matchedSuit = suit;
        matchReason = `Standard 7-Sweep (${SUIT_META[suit].label}).`;
        break;
      }

      // Rank-bridge: bottom card matches top rank AND is of the 7's suit
      if (bottomCard.suit === suit && top && !isJoker(top) && bottomCard.rank === top.rank) {
        matchedSuit = suit;
        matchReason = `Rank-Bridge 7-Sweep (${formatCard(bottomCard)} bridges ${top.rank} → ${SUIT_META[suit].label}).`;
        break;
      }
    }

    if (!matchedSuit) {
      return {
        legal: false,
        reason: 'Invalid 7-Sweep: bottom card must match the table (active suit or top rank bridge) and all non-switcher cards must share the 7’s suit.',
      };
    }

    return { legal: true, reason: matchReason, sweepSuit: matchedSuit };
  }

  function hasAnyLegalMove(state, playerIndex) {
    const player = state.players[playerIndex];
    if (!player) return false;
    for (const c of player.hand) {
      if (evaluateSingleCardPlay(state, playerIndex, c).legal) return true;
    }
    return false;
  }

  function getLegalCards(state, playerIndex) {
    const player = state.players[playerIndex];
    if (!player) return [];
    return player.hand.filter((c) => evaluateSingleCardPlay(state, playerIndex, c).legal);
  }

  // ---------- Action Helpers ----------

  function applyWinOrPending(state, playerIndex, wasIllegalMove) {
    const player = state.players[playerIndex];
    if (player.hand.length > 0) return false;

    if (state.ruleMode === 'honor' && wasIllegalMove) {
      // Hold win so other players can Call Crazy!
      state.pendingWinIndex = playerIndex;
      addLog(state, `${player.name} emptied their hand! (Challengeable via "Call Crazy!" until finalized.)`, 'warning');
      return true;
    }

    // Finalize win immediately
    state.phase = 'round_over';
    state.winnerIndex = playerIndex;
    state.pendingWinIndex = null;
    state.previousWinnerIndex = playerIndex;
    player.roundsWon += 1;

    // Tally remaining cards for fun stats
    for (let i = 0; i < state.players.length; i++) {
      if (i !== playerIndex) {
        state.players[i].totalPenaltyPoints += state.players[i].hand.length;
      }
    }

    addLog(state, `${player.name} emptied their hand and WINS Round ${state.roundNumber}!`, 'win');
    return true;
  }

  function finalizePendingWin(state) {
    if (state.pendingWinIndex === null || state.phase === 'round_over') return false;
    const idx = state.pendingWinIndex;
    state.pendingWinIndex = null;
    state.phase = 'round_over';
    state.winnerIndex = idx;
    state.previousWinnerIndex = idx;
    state.players[idx].roundsWon += 1;
    for (let i = 0; i < state.players.length; i++) {
      if (i !== idx) {
        state.players[i].totalPenaltyPoints += state.players[i].hand.length;
      }
    }
    addLog(state, `${state.players[idx].name}'s win is finalized!`, 'win');
    return true;
  }

  function recordMoveForChallenge(state, playerIndex, actionType, cards, wasIllegal, reason, snapshotBefore) {
    const player = state.players[playerIndex];
    const landedOnOne = player && player.hand.length === 1;
    const missedLastCard = !!(state.callCrazyEnabled && landedOnOne && !player.declaredLastCard);
    if (!landedOnOne && player) {
      player.declaredLastCard = false;
    }

    const canChallenge = !!(
      state.callCrazyEnabled &&
      (state.ruleMode === 'honor' || missedLastCard)
    );

    state.lastMove = {
      id: ++state.moveSeq,
      playerIndex,
      playerName: player ? player.name : '',
      actionType,
      cards: cards ? cards.map(cloneCard) : [],
      wasIllegal: !!wasIllegal,
      missedLastCard,
      reason: reason || (missedLastCard ? 'Forgot to call "Last Card"!' : ''),
      snapshotBefore,
      canChallenge,
      resolved: false,
    };

    if (cards && cards.length > 0 && (actionType === 'play' || actionType === 'sweep')) {
      state.lastDrop = {
        playerIndex,
        playerName: player ? player.name : '',
        actionType,
        cards: cards.map(cloneCard),
        bottomId: cards[0].id,
        topId: cards[cards.length - 1].id,
      };
    }
  }

  function declareLastCard(state, playerIndex) {
    const player = state.players[playerIndex];
    if (!player) return { ok: false, error: 'Invalid player.' };
    if (!state.callCrazyEnabled) {
      return { ok: false, error: 'Call Crazy rule is turned OFF.' };
    }
    if (player.hand.length !== 2 && player.hand.length !== 1) {
      return { ok: false, error: 'You can only call Last Card with 2 cards (before playing) or 1 card!' };
    }
    player.declaredLastCard = true;
    // If they already played down to 1 and haven't been caught yet, clear the violation!
    if (
      state.lastMove &&
      state.lastMove.playerIndex === playerIndex &&
      state.lastMove.missedLastCard &&
      !state.lastMove.resolved
    ) {
      state.lastMove.missedLastCard = false;
      if (!state.lastMove.wasIllegal && state.ruleMode === 'strict') {
        state.lastMove.canChallenge = false;
      }
    }
    addLog(state, `${player.name} called "LAST CARD!"`, 'power');
    return { ok: true };
  }

  function clearMoveChallenge(state) {
    if (state.lastMove) {
      state.lastMove.canChallenge = false;
    }
  }

  function applyCardPowerOnTop(state, playerIndex, topCard, opts) {
    // Returns { needsSuitPicker: boolean, skippedPlayerIndex: number | null, effectText: string, nextIndex: number }
    const isNeutralizedSwitcher = opts && opts.neutralizedSwitcher;
    const cameFromSweep = opts && opts.fromSweep;

    // 1. Switcher (8, J, Joker)
    if (isSwitcher(topCard)) {
      if (isNeutralizedSwitcher) {
        // Keep previous activeSuit unchanged; lastCardIsSwitcher stays true
        state.lastCardIsSwitcher = true;
        const nextIndex = getNextPlayerIndex(state, playerIndex, 1);
        return {
          needsSuitPicker: false,
          skippedPlayerIndex: null,
          effectText: 'Switcher neutralized (back-to-back)! Suit unchanged.',
          nextIndex,
        };
      }
      // Active switcher — player chooses suit
      state.lastCardIsSwitcher = true;
      return {
        needsSuitPicker: true,
        skippedPlayerIndex: null,
        effectText: 'Choose a new active suit!',
        nextIndex: playerIndex,
      };
    }

    // Non-switcher card resets lastCardIsSwitcher
    state.lastCardIsSwitcher = false;
    state.activeSuit = topCard.suit;

    // 2. 5 (Skip)
    if (isFive(topCard)) {
      const skippedIdx = getNextPlayerIndex(state, playerIndex, 1);
      const nextIndex = getNextPlayerIndex(state, playerIndex, 2);
      return {
        needsSuitPicker: false,
        skippedPlayerIndex: skippedIdx,
        effectText: `${state.players[skippedIdx].name} is SKIPPED!`,
        nextIndex,
      };
    }

    // 3. Ace of Spades (+5)
    if (isAceOfSpades(topCard)) {
      state.pendingPenalty = { amount: 5, requiresTwoOfSpades: true };
      const nextIndex = getNextPlayerIndex(state, playerIndex, 1);
      return {
        needsSuitPicker: false,
        skippedPlayerIndex: null,
        effectText: `Ace of Spades! +5 penalty incoming (only 2♠ counters)!`,
        nextIndex,
      };
    }

    // 4. 2 (+2 / stack)
    if (isTwo(topCard)) {
      if (state.pendingPenalty && state.pendingPenalty.amount > 0) {
        state.pendingPenalty = {
          amount: state.pendingPenalty.amount + 2,
          requiresTwoOfSpades: false,
        };
      } else {
        state.pendingPenalty = { amount: 2, requiresTwoOfSpades: false };
      }
      const nextIndex = getNextPlayerIndex(state, playerIndex, 1);
      return {
        needsSuitPicker: false,
        skippedPlayerIndex: null,
        effectText: `Draw stack escalated to +${state.pendingPenalty.amount}!`,
        nextIndex,
      };
    }

    const nextIndex = getNextPlayerIndex(state, playerIndex, 1);
    return {
      needsSuitPicker: false,
      skippedPlayerIndex: null,
      effectText: cameFromSweep ? `Active suit is now ${SUIT_META[state.activeSuit].label}.` : '',
      nextIndex,
    };
  }

  // ---------- Public Actions ----------

  /**
   * Plays a single card.
   * chosenSuit (optional): if AI or caller already knows the suit for an active Switcher.
   */
  function playSingleCard(state, playerIndex, cardId, chosenSuit) {
    const player = state.players[playerIndex];
    if (!player) return { ok: false, error: 'Invalid player.' };
    if (playerIndex !== state.currentPlayerIndex || state.phase !== 'playing') {
      return { ok: false, error: 'Not your turn.' };
    }

    const cardIdx = player.hand.findIndex((c) => c.id === cardId);
    if (cardIdx === -1) return { ok: false, error: 'Card not in hand.' };

    const card = player.hand[cardIdx];
    const check = evaluateSingleCardPlay(state, playerIndex, card);

    const isHonor = state.callCrazyEnabled && state.ruleMode === 'honor';
    if (!check.legal && !isHonor) {
      return { ok: false, error: check.reason, illegal: true };
    }

    // In Honor Mode, if this move completes the previous player's turn window, clear prior challenge only when THIS turn finishes!
    const snapshotBefore = captureCoreSnapshot(state);
    const wasIllegal = !check.legal;
    const prevTopWasSwitcher = state.lastCardIsSwitcher;
    const wasOpening = state.isOpeningPlayPending || !getTopCard(state);
    const hadPenalty = state.pendingPenalty && state.pendingPenalty.amount > 0;

    // Remove card from hand & push onto discard pile
    player.hand.splice(cardIdx, 1);
    state.discardPile.push(card);
    state.isOpeningPlayPending = false;
    state.hasDrawnThisTurn = false;
    state.lastDrawnCardId = null;

    // Determine power effects
    let neutralizedSwitcher = false;
    if (isSwitcher(card) && !wasOpening && !hadPenalty && prevTopWasSwitcher) {
      neutralizedSwitcher = true;
    }
    // If an illegal card was played during a penalty stack, keep penalty cleared only? Actually no: if someone illegally plays a 4 on +2 in Honor mode, treat it as played (until Call Crazy reverses it!), clearing penalty if they aren't caught — OR keep activeSuit updated naturally.
    if (hadPenalty && !isTwo(card) && !isTwoOfSpades(card)) {
      state.pendingPenalty = null;
    }

    const effect = applyCardPowerOnTop(state, playerIndex, card, {
      neutralizedSwitcher,
      fromSweep: false,
    });

    // If player emptied hand, don't bother asking for a suit picker!
    if (player.hand.length === 0) {
      state.activeSuit = isJoker(card) ? (chosenSuit || state.activeSuit || 'spades') : card.suit;
      addLog(
        state,
        `${player.name} played ${formatCard(card)}${wasIllegal ? '' : ''}.`,
        'play'
      );
      recordMoveForChallenge(state, playerIndex, 'play', [card], wasIllegal, check.reason, snapshotBefore);
      const won = applyWinOrPending(state, playerIndex, wasIllegal);
      return {
        ok: true,
        cards: [card],
        wasIllegal,
        needsSuitPicker: false,
        won,
        pendingWin: state.pendingWinIndex !== null,
        effectText: effect.effectText,
        skippedPlayerIndex: null,
      };
    }

    if (effect.needsSuitPicker) {
      if (chosenSuit && SUITS.includes(chosenSuit)) {
        state.activeSuit = chosenSuit;
        state.currentPlayerIndex = getNextPlayerIndex(state, playerIndex, 1);
        addLog(
          state,
          `${player.name} played ${formatCard(card)} and switched suit to ${SUIT_META[chosenSuit].symbol} ${SUIT_META[chosenSuit].label}!`,
          'power'
        );
        recordMoveForChallenge(state, playerIndex, 'play', [card], wasIllegal, check.reason, snapshotBefore);
        return {
          ok: true,
          cards: [card],
          wasIllegal,
          needsSuitPicker: false,
          chosenSuit,
          effectText: `Switched suit to ${SUIT_META[chosenSuit].label}!`,
          skippedPlayerIndex: null,
        };
      }

      // Pause for interactive suit selection
      state.phase = 'awaiting_suit';
      state.suitPickerContext = {
        playerIndex,
        card,
        wasIllegal,
        illegalReason: check.reason,
        snapshotBefore,
        actionType: 'play',
        allCards: [card],
      };
      return {
        ok: true,
        cards: [card],
        wasIllegal,
        needsSuitPicker: true,
        effectText: 'Choose a new active suit!',
        skippedPlayerIndex: null,
      };
    }

    // Advance turn (check end-of-turn bust grace period first!)
    const bustRes = resolveEndOfTurnBust(state, playerIndex);
    if (bustRes.lastPlayerStanding) {
      recordMoveForChallenge(state, playerIndex, 'play', [card], wasIllegal, check.reason, snapshotBefore);
      return {
        ok: true,
        cards: [card],
        wasIllegal,
        needsSuitPicker: false,
        won: true,
        busted: bustRes.busted,
        bustRank: bustRes.rank,
        effectText: effect.effectText,
        skippedPlayerIndex: null,
      };
    }

    state.currentPlayerIndex = effect.nextIndex;
    const msg = neutralizedSwitcher
      ? `${player.name} played ${formatCard(card)} on a Switcher — neutralized! Suit stays ${SUIT_META[state.activeSuit]?.label || '?'}.`
      : `${player.name} played ${formatCard(card)}.${effect.effectText ? ' ' + effect.effectText : ''}`;
    addLog(state, msg, isAttack(card) || isFive(card) ? 'power' : 'play');

    recordMoveForChallenge(state, playerIndex, 'play', [card], wasIllegal, check.reason, snapshotBefore);

    return {
      ok: true,
      cards: [card],
      wasIllegal,
      needsSuitPicker: false,
      neutralizedSwitcher,
      busted: bustRes.busted,
      bustRank: bustRes.rank,
      effectText: effect.effectText,
      skippedPlayerIndex: effect.skippedPlayerIndex,
    };
  }

  /**
   * Plays a 7-Sweep combo.
   * bottomCardId is placed on the discard pile first (matching the table),
   * middle cards next, and topCardId on top (setting active rank/suit & triggering power).
   */
  function playSweep(state, playerIndex, cardIds, bottomCardId, topCardId, chosenSuit) {
    const player = state.players[playerIndex];
    if (!player) return { ok: false, error: 'Invalid player.' };
    if (playerIndex !== state.currentPlayerIndex || state.phase !== 'playing') {
      return { ok: false, error: 'Not your turn.' };
    }

    const check = validateSweep(state, playerIndex, cardIds, bottomCardId, topCardId);
    const isHonor = state.callCrazyEnabled && state.ruleMode === 'honor';
    if (!check.legal && !isHonor) {
      return { ok: false, error: check.reason, illegal: true };
    }

    const snapshotBefore = captureCoreSnapshot(state);
    const wasIllegal = !check.legal;

    // Order the cards: bottom first, then middle, then top
    const idSet = new Set(cardIds);
    const selectedCards = cardIds
      .map((id) => player.hand.find((c) => c.id === id))
      .filter(Boolean);
    if (!selectedCards.length) return { ok: false, error: 'No valid cards selected.' };

    const bottomCard = selectedCards.find((c) => c.id === bottomCardId) || selectedCards[0];
    const topCard = selectedCards.find((c) => c.id === topCardId) || selectedCards[selectedCards.length - 1];
    const middleCards = selectedCards.filter((c) => c.id !== bottomCard.id && c.id !== topCard.id);

    const ordered =
      selectedCards.length === 1
        ? [selectedCards[0]]
        : [bottomCard, ...middleCards, topCard];

    // Remove from hand and place onto discard pile in order
    player.hand = player.hand.filter((c) => !idSet.has(c.id));
    for (const c of ordered) {
      state.discardPile.push(c);
    }

    state.isOpeningPlayPending = false;
    state.hasDrawnThisTurn = false;
    state.lastDrawnCardId = null;

    if (state.pendingPenalty && state.pendingPenalty.amount > 0 && !isTwo(topCard) && !isTwoOfSpades(topCard)) {
      state.pendingPenalty = null;
    }

    // Apply power of ONLY the top card (a sweep starting with a non-switcher bottom card is not back-to-back)
    const bottomWasOnlyCardAndSwitcher = ordered.length === 1 && isSwitcher(topCard) && state.lastCardIsSwitcher;
    const effect = applyCardPowerOnTop(state, playerIndex, topCard, {
      neutralizedSwitcher: bottomWasOnlyCardAndSwitcher,
      fromSweep: true,
    });

    const summary = ordered.map(formatCard).join(' → ');

    if (player.hand.length === 0) {
      state.activeSuit = isJoker(topCard) ? (chosenSuit || check.sweepSuit || state.activeSuit || 'spades') : topCard.suit;
      addLog(state, `${player.name} unleashed a ${ordered.length}-card 7-SWEEP: ${summary}!`, 'sweep');
      recordMoveForChallenge(state, playerIndex, 'sweep', ordered, wasIllegal, check.reason, snapshotBefore);
      const won = applyWinOrPending(state, playerIndex, wasIllegal);
      return {
        ok: true,
        cards: ordered,
        wasIllegal,
        needsSuitPicker: false,
        won,
        pendingWin: state.pendingWinIndex !== null,
        effectText: effect.effectText,
        skippedPlayerIndex: null,
      };
    }

    if (effect.needsSuitPicker) {
      if (chosenSuit && SUITS.includes(chosenSuit)) {
        state.activeSuit = chosenSuit;
        state.currentPlayerIndex = getNextPlayerIndex(state, playerIndex, 1);
        addLog(
          state,
          `${player.name} played a ${ordered.length}-card 7-SWEEP (${summary}) and switched suit to ${SUIT_META[chosenSuit].symbol} ${SUIT_META[chosenSuit].label}!`,
          'sweep'
        );
        recordMoveForChallenge(state, playerIndex, 'sweep', ordered, wasIllegal, check.reason, snapshotBefore);
        return {
          ok: true,
          cards: ordered,
          wasIllegal,
          needsSuitPicker: false,
          chosenSuit,
          effectText: `7-Sweep! Suit switched to ${SUIT_META[chosenSuit].label}!`,
          skippedPlayerIndex: null,
        };
      }

      state.phase = 'awaiting_suit';
      state.suitPickerContext = {
        playerIndex,
        card: topCard,
        wasIllegal,
        illegalReason: check.reason,
        snapshotBefore,
        actionType: 'sweep',
        allCards: ordered,
      };
      return {
        ok: true,
        cards: ordered,
        wasIllegal,
        needsSuitPicker: true,
        effectText: '7-Sweep top card is a Switcher — pick the new active suit!',
        skippedPlayerIndex: null,
      };
    }

    const bustRes = resolveEndOfTurnBust(state, playerIndex);
    if (bustRes.lastPlayerStanding) {
      recordMoveForChallenge(state, playerIndex, 'sweep', ordered, wasIllegal, check.reason, snapshotBefore);
      return {
        ok: true,
        cards: ordered,
        wasIllegal,
        needsSuitPicker: false,
        won: true,
        busted: bustRes.busted,
        bustRank: bustRes.rank,
        effectText: effect.effectText,
        skippedPlayerIndex: null,
      };
    }

    state.currentPlayerIndex = effect.nextIndex;
    addLog(
      state,
      `${player.name} played a ${ordered.length}-card 7-SWEEP (${summary})!${effect.effectText ? ' ' + effect.effectText : ''}`,
      'sweep'
    );
    recordMoveForChallenge(state, playerIndex, 'sweep', ordered, wasIllegal, check.reason, snapshotBefore);

    return {
      ok: true,
      cards: ordered,
      wasIllegal,
      needsSuitPicker: false,
      busted: bustRes.busted,
      bustRank: bustRes.rank,
      effectText: effect.effectText,
      skippedPlayerIndex: effect.skippedPlayerIndex,
    };
  }

  /**
   * Completes the suit-picker step after an active Switcher (or sweep ending on Switcher).
   */
  function choosePendingSuit(state, suit) {
    if (state.phase !== 'awaiting_suit' || !state.suitPickerContext) {
      return { ok: false, error: 'Not awaiting suit selection.' };
    }
    if (!SUITS.includes(suit)) {
      return { ok: false, error: 'Invalid suit.' };
    }

    const ctx = state.suitPickerContext;
    const player = state.players[ctx.playerIndex];
    state.activeSuit = suit;
    state.phase = 'playing';
    state.suitPickerContext = null;

    const bustRes = resolveEndOfTurnBust(state, ctx.playerIndex);
    if (!bustRes.lastPlayerStanding) {
      state.currentPlayerIndex = getNextPlayerIndex(state, ctx.playerIndex, 1);
    }

    if (ctx.actionType === 'sweep') {
      const summary = ctx.allCards.map(formatCard).join(' → ');
      addLog(
        state,
        `${player.name} played a ${ctx.allCards.length}-card 7-SWEEP (${summary}) and switched suit to ${SUIT_META[suit].symbol} ${SUIT_META[suit].label}!`,
        'sweep'
      );
    } else {
      addLog(
        state,
        `${player.name} played ${formatCard(ctx.card)} and switched suit to ${SUIT_META[suit].symbol} ${SUIT_META[suit].label}!`,
        'power'
      );
    }

    recordMoveForChallenge(
      state,
      ctx.playerIndex,
      ctx.actionType,
      ctx.allCards,
      ctx.wasIllegal,
      ctx.illegalReason,
      ctx.snapshotBefore
    );

    return {
      ok: true,
      suit,
      effectText: `Active suit changed to ${SUIT_META[suit].label}!`,
    };
  }

  /**
   * Draw 1 card on a normal turn (cannot draw during penalty — use acceptPenalty instead).
   */
  function drawCard(state, playerIndex, rng, opts) {
    const deferAutoEnd = !!(opts && opts.deferAutoEnd);
    const player = state.players[playerIndex];
    if (!player || playerIndex !== state.currentPlayerIndex || state.phase !== 'playing') {
      return { ok: false, error: 'Not your turn.' };
    }
    if (state.pendingPenalty && state.pendingPenalty.amount > 0) {
      return acceptPenalty(state, playerIndex, rng);
    }
    if (state.hasDrawnThisTurn) {
      return { ok: false, error: 'You already drew a card this turn.' };
    }

    const { card, reshuffled } = drawOneFromPile(state, rng);
    if (!card) {
      addLog(state, `${player.name} tried to draw, but no cards remain — turn ends.`, 'system');
      state.currentPlayerIndex = getNextPlayerIndex(state, playerIndex, 1);
      return { ok: true, card: null, playable: false, autoEnded: true, reshuffled };
    }

    player.hand.push(card);
    player.declaredLastCard = false;
    state.hasDrawnThisTurn = true;
    state.lastDrawnCardId = card.id;

    // Drawing counts as completing the previous player's challenge window!
    clearMoveChallenge(state);

    const playCheck = evaluateSingleCardPlay(state, playerIndex, card);
    const playable = playCheck.legal;

    addLog(state, `${player.name} drew 1 card.`, 'draw');

    if (!playable && state.ruleMode === 'strict' && !deferAutoEnd) {
      // Auto end turn after drawing an unplayable card (check bust grace period!)
      state.hasDrawnThisTurn = false;
      state.postDrawAfterPenalty = false;
      state.lastDrawnCardId = null;
      const bustRes = resolveEndOfTurnBust(state, playerIndex, rng);
      if (!bustRes.lastPlayerStanding) {
        state.currentPlayerIndex = getNextPlayerIndex(state, playerIndex, 1);
      }
      return {
        ok: true,
        card,
        playable: false,
        autoEnded: true,
        reshuffled,
        busted: bustRes.busted,
        bustRank: bustRes.rank,
        won: bustRes.lastPlayerStanding,
      };
    }

    const bustWarning = checkAndTriggerBustWarning(state, playerIndex);
    return { ok: true, card, playable, autoEnded: false, reshuffled, bustWarning };
  }

  /**
   * Forces a timeout draw + immediate turn end (used when NORMAL_TURN_SECONDS hits 0).
   */
  function forceTimeoutDrawAndEnd(state, playerIndex, rng) {
    const player = state.players[playerIndex];
    if (!player || playerIndex !== state.currentPlayerIndex || state.phase !== 'playing') {
      return { ok: false, error: 'Not your turn.' };
    }
    clearMoveChallenge(state);
    let drawnCount = 0;
    let reshuffledAny = false;
    if (state.pendingPenalty && state.pendingPenalty.amount > 0) {
      const amount = state.pendingPenalty.amount;
      for (let i = 0; i < amount; i++) {
        const { card, reshuffled } = drawOneFromPile(state, rng);
        if (reshuffled) reshuffledAny = true;
        if (!card) break;
        player.hand.push(card);
        drawnCount++;
      }
      state.pendingPenalty = null;
    } else if (!state.hasDrawnThisTurn) {
      const { card, reshuffled } = drawOneFromPile(state, rng);
      if (reshuffled) reshuffledAny = true;
      if (card) {
        player.hand.push(card);
        drawnCount = 1;
      }
    }
    if (player.hand.length > 1) player.declaredLastCard = false;
    state.hasDrawnThisTurn = false;
    state.postDrawAfterPenalty = false;
    state.lastDrawnCardId = null;

    const bustRes = resolveEndOfTurnBust(state, playerIndex, rng);
    if (!bustRes.lastPlayerStanding) {
      state.currentPlayerIndex = getNextPlayerIndex(state, playerIndex, 1);
    }
    addLog(
      state,
      `${player.name} ran out of time — drew ${drawnCount} card${drawnCount === 1 ? '' : 's'} and turn ended.`,
      'system'
    );
    return {
      ok: true,
      drawnCount,
      reshuffled: reshuffledAny,
      busted: bustRes.busted,
      bustRank: bustRes.rank,
      won: bustRes.lastPlayerStanding,
    };
  }

  /**
   * Accepts an active draw penalty (+2, +4, +5, +7, ...).
   * OVERRIDE: Stack resets to 0 and turn does NOT end — player continues with a normal turn!
   */
  function acceptPenalty(state, playerIndex, rng) {
    const player = state.players[playerIndex];
    if (!player || playerIndex !== state.currentPlayerIndex || state.phase !== 'playing') {
      return { ok: false, error: 'Not your turn.' };
    }
    if (!state.pendingPenalty || state.pendingPenalty.amount <= 0) {
      return { ok: false, error: 'No pending penalty stack.' };
    }

    clearMoveChallenge(state);

    const amount = state.pendingPenalty.amount;
    const drawnCards = [];
    let reshuffledAny = false;

    for (let i = 0; i < amount; i++) {
      const { card, reshuffled } = drawOneFromPile(state, rng);
      if (reshuffled) reshuffledAny = true;
      if (!card) break;
      player.hand.push(card);
      drawnCards.push(card);
    }
    if (player.hand.length > 1) player.declaredLastCard = false;

    state.pendingPenalty = null;
    // Turn does NOT end! Player may now take a normal turn (play a legal card, draw 1 normal card, or Skip Turn)
    state.hasDrawnThisTurn = false;
    state.postDrawAfterPenalty = true;
    state.lastDrawnCardId = null;

    const bustWarning = checkAndTriggerBustWarning(state, playerIndex);

    addLog(
      state,
      `${player.name} drew ${drawnCards.length} penalty card${drawnCards.length === 1 ? '' : 's'} — stack cleared, now takes a normal turn!`,
      'penalty'
    );

    return { ok: true, drawnCards, amount: drawnCards.length, reshuffled: reshuffledAny, bustWarning };
  }

  /**
   * Ends the current player's turn.
   * In Strict Mode, allowed only after drawing 1 card.
   * In Honor Mode, passing without drawing is allowed but recorded as ILLEGAL (catchable by Call Crazy!).
   */
  function endTurn(state, playerIndex) {
    const player = state.players[playerIndex];
    if (!player || playerIndex !== state.currentPlayerIndex || state.phase !== 'playing') {
      return { ok: false, error: 'Not your turn.' };
    }

    if (state.pendingPenalty && state.pendingPenalty.amount > 0) {
      return { ok: false, error: 'You must counter or accept the draw penalty.' };
    }

    if (!state.hasDrawnThisTurn && !state.postDrawAfterPenalty) {
      if (!(state.callCrazyEnabled && state.ruleMode === 'honor')) {
        return { ok: false, error: 'You cannot skip your turn without drawing a card.' };
      }
      // Honor Mode illegal skip!
      const snapshotBefore = captureCoreSnapshot(state);
      state.currentPlayerIndex = getNextPlayerIndex(state, playerIndex, 1);
      addLog(state, `${player.name} passed without drawing a card.`, 'play');
      recordMoveForChallenge(
        state,
        playerIndex,
        'illegal_skip',
        [],
        true,
        'Skipped turn without drawing a card.',
        snapshotBefore
      );
      return { ok: true, wasIllegal: true };
    }

    state.hasDrawnThisTurn = false;
    state.postDrawAfterPenalty = false;
    state.lastDrawnCardId = null;
    const bustRes = resolveEndOfTurnBust(state, playerIndex);
    if (!bustRes.lastPlayerStanding) {
      state.currentPlayerIndex = getNextPlayerIndex(state, playerIndex, 1);
    }
    addLog(state, `${player.name} ended their turn.`, 'info');
    return {
      ok: true,
      wasIllegal: false,
      busted: bustRes.busted,
      bustRank: bustRes.rank,
      won: bustRes.lastPlayerStanding,
    };
  }

  /**
   * "Call Crazy!" — works when callCrazyEnabled is ON.
   * - In Strict Mode: catches missed "Last Card!" callouts (+5 penalty cards).
   * - In Honor Mode: catches illegal moves (reversed + 5 penalty cards + turn skipped)
   *   AND missed "Last Card!" callouts (+5 penalty cards).
   */
  function callCrazy(state, callerIndex, rng) {
    if (!state.callCrazyEnabled) {
      return { ok: false, error: 'Call Crazy rule is turned OFF.' };
    }
    const move = state.lastMove;
    if (!move || !move.canChallenge || move.resolved) {
      return { ok: false, error: 'No recent move can be challenged right now.' };
    }
    if (callerIndex === move.playerIndex) {
      return { ok: false, error: 'You cannot call Crazy on your own move.' };
    }

    const caller = state.players[callerIndex];
    const offender = state.players[move.playerIndex];
    move.resolved = true;
    move.canChallenge = false;

    // 1. Illegal move violation (Honor Mode only)
    if (state.ruleMode === 'honor' && move.wasIllegal) {
      restoreCoreSnapshot(state, move.snapshotBefore);
      state.pendingWinIndex = null;
      state.phase = 'playing';

      const penaltyCards = [];
      let reshuffledAny = false;
      for (let i = 0; i < 5; i++) {
        const { card, reshuffled } = drawOneFromPile(state, rng);
        if (reshuffled) reshuffledAny = true;
        if (!card) break;
        state.players[move.playerIndex].hand.push(card);
        penaltyCards.push(card);
      }

      state.players[move.playerIndex].declaredLastCard = false;
      state.hasDrawnThisTurn = false;
      state.lastDrawnCardId = null;
      state.currentPlayerIndex = getNextPlayerIndex(state, move.playerIndex, 1);

      addLog(
        state,
        `CRAZY CALLED by ${caller.name}! ${offender.name} busted (${move.reason}) — move reversed + drew ${penaltyCards.length} penalty cards!`,
        'crazy'
      );

      return {
        ok: true,
        caught: true,
        violationType: 'illegal_move',
        callerName: caller.name,
        offenderIndex: move.playerIndex,
        offenderName: offender.name,
        reason: move.reason,
        penaltyCount: penaltyCards.length,
        reshuffled: reshuffledAny,
      };
    }

    // 2. Missed "Last Card!" violation (both Strict & Honor when callCrazyEnabled is ON)
    if (move.missedLastCard && offender.hand.length === 1 && !offender.declaredLastCard) {
      const penaltyCards = [];
      let reshuffledAny = false;
      for (let i = 0; i < 5; i++) {
        const { card, reshuffled } = drawOneFromPile(state, rng);
        if (reshuffled) reshuffledAny = true;
        if (!card) break;
        offender.hand.push(card);
        penaltyCards.push(card);
      }
      offender.declaredLastCard = false;
      addLog(
        state,
        `CRAZY CALLED by ${caller.name}! ${offender.name} forgot "Last Card!" — drew ${penaltyCards.length} penalty cards!`,
        'crazy'
      );
      return {
        ok: true,
        caught: true,
        violationType: 'last_card',
        callerName: caller.name,
        offenderIndex: move.playerIndex,
        offenderName: offender.name,
        reason: 'Forgot to call "Last Card!"',
        penaltyCount: penaltyCards.length,
        reshuffled: reshuffledAny,
      };
    }

    addLog(state, `${caller.name} called CRAZY on ${offender.name} — false alarm! Move was legal.`, 'system');
    if (state.pendingWinIndex !== null) {
      finalizePendingWin(state);
    }
    return { ok: true, caught: false, callerName: caller.name, offenderName: offender.name };
  }

  return {
    SUITS,
    RANKS,
    SUIT_META,
    isJoker,
    isSwitcher,
    isAceOfSpades,
    isTwo,
    isTwoOfSpades,
    isFive,
    isSeven,
    isAttack,
    getDefaultHandSize,
    getBustLimit,
    formatCard,
    formatCardWords,
    sortHand,
    createDeck,
    shuffle,
    getTopCard,
    getNextPlayerIndex,
    getActivePlayerCount,
    checkAndTriggerBustWarning,
    resolveEndOfTurnBust,
    ensureDrawPile,
    createGameState,
    setupRound,
    startNextRound,
    evaluateSingleCardPlay,
    canCardMatchTableForBottom,
    getAvailableSweepOptions,
    validateSweep,
    hasAnyLegalMove,
    getLegalCards,
    playSingleCard,
    playSweep,
    choosePendingSuit,
    drawCard,
    forceTimeoutDrawAndEnd,
    acceptPenalty,
    endTurn,
    callCrazy,
    declareLastCard,
    finalizePendingWin,
    clearMoveChallenge,
    addLog,
  };
});
