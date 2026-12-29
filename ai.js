/* Crazy 54-Card Game — AI Opponent Engine (Browser + Node.js compatible) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./rules.js'));
  } else {
    root.CrazyAI = factory(root.CrazyRules);
  }
})(typeof self !== 'undefined' ? self : this, function (Rules) {
  'use strict';

  function countSuits(hand, excludeIds) {
    const counts = { hearts: 0, diamonds: 0, clubs: 0, spades: 0 };
    const ex = excludeIds || new Set();
    for (const c of hand) {
      if (ex.has(c.id)) continue;
      if (!c.suit) continue;
      // Weight non-switchers slightly higher since switchers are flexible anyway
      counts[c.suit] += Rules.isSwitcher(c) ? 0.5 : 1.0;
    }
    return counts;
  }

  function pickBestSuit(hand, excludeIds, rng) {
    const rand = rng || Math.random;
    const counts = countSuits(hand, excludeIds);
    let bestSuit = Rules.SUITS[0];
    let bestScore = -1;
    const ties = [];
    for (const suit of Rules.SUITS) {
      const score = counts[suit];
      if (score > bestScore) {
        bestScore = score;
        bestSuit = suit;
        ties.length = 0;
        ties.push(suit);
      } else if (score === bestScore) {
        ties.push(suit);
      }
    }
    if (ties.length > 1) {
      return ties[Math.floor(rand() * ties.length)];
    }
    return bestSuit;
  }

  function chooseSweepTopCard(state, playerIndex, cards, bottomCard, nextPlayerCards) {
    // Prefer putting an attack or skip card on top (especially when next player is low on cards)
    const remainingIds = new Set(cards.map((c) => c.id));
    const counts = countSuits(state.players[playerIndex].hand, remainingIds);

    const eligibleTops = cards.length === 1 ? cards : cards.filter((c) => c.id !== bottomCard.id);
    let best = eligibleTops[0];
    let bestScore = -Infinity;

    for (const c of eligibleTops) {
      let score = 0;
      if (Rules.isAceOfSpades(c)) {
        score += nextPlayerCards <= 3 ? 120 : 85;
      } else if (Rules.isFive(c)) {
        score += state.players.length === 2 ? 95 : nextPlayerCards <= 3 ? 90 : 55;
      } else if (Rules.isTwo(c)) {
        score += nextPlayerCards <= 3 ? 80 : 45;
      } else if (Rules.isSwitcher(c)) {
        // Putting a Switcher on top gives full suit control — very strong if we have cards left!
        score += state.players[playerIndex].hand.length - cards.length > 0 ? 70 : 10;
      } else if (c.suit) {
        score += (counts[c.suit] || 0) * 15;
      }
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  }

  function decideSweepMove(state, playerIndex, difficulty, rng) {
    const rand = rng || Math.random;
    const options = Rules.getAvailableSweepOptions(state, playerIndex);
    if (!options.length) return null;

    // Filter to options that actually have extra cards to sweep (or rank-bridge)
    const meaningful = options.filter((o) => o.hasExtras || o.type === 'rank_bridge');
    if (!meaningful.length) return null;

    // Easy AI skips sweeps half the time
    if (difficulty === 'easy' && rand() < 0.5) return null;

    const player = state.players[playerIndex];
    const nextIdx = Rules.getNextPlayerIndex(state, playerIndex, 1);
    const nextCount = state.players[nextIdx].hand.length;
    const bustLimit = Rules.getBustLimit(state.players.length);
    const bustWarning = !!(bustLimit && player.hand.length >= bustLimit);

    let bestPlan = null;
    let bestValue = -1;

    for (const opt of meaningful) {
      const selected = opt.suitCards.slice();
      // Should AI dump bonus switchers too?
      const includeSwitchers = bustWarning
        ? true
        : difficulty === 'easy'
          ? rand() < 0.4
          : selected.length + opt.bonusSwitchers.length === player.hand.length || // winning sweep!
            player.hand.length <= 5 ||
            nextCount <= 2 ||
            difficulty === 'normal'; // Smart may hold 1 switcher if hand is huge, otherwise dump
      if (includeSwitchers) {
        for (const sw of opt.bonusSwitchers) selected.push(sw);
      } else if (difficulty === 'smart' && opt.bonusSwitchers.length > 0) {
        // Dump all non-Joker switchers or keep 1 Joker if hand is still large
        for (const sw of opt.bonusSwitchers) {
          if (!Rules.isJoker(sw)) selected.push(sw);
        }
      }

      // Ensure at least 1 valid bottom card exists
      const validBottoms = selected.filter((c) => opt.validBottomIds.includes(c.id));
      if (!validBottoms.length) continue;

      // Pick bottom card: avoid wasting an A♠, 5, 2, or Switcher on bottom if another card works
      const sortedBottoms = validBottoms.slice().sort((a, b) => {
        const val = (c) =>
          Rules.isAceOfSpades(c) ? 5 :
          Rules.isSwitcher(c) ? 4 :
          Rules.isFive(c) ? 3 :
          Rules.isTwo(c) ? 2 :
          Rules.isSeven(c) ? 1 : 0;
        return val(a) - val(b);
      });
      const bottomCard = sortedBottoms[0];
      const topCard = chooseSweepTopCard(state, playerIndex, selected, bottomCard, nextCount);

      let value = selected.length * 20;
      if (selected.length === player.hand.length) value += 500;
      if (Rules.isAceOfSpades(topCard) || Rules.isFive(topCard) || Rules.isTwo(topCard)) value += 15;

      if (value > bestValue) {
        bestValue = value;
        const chosenSuit = Rules.isSwitcher(topCard)
          ? pickBestSuit(player.hand, new Set(selected.map((c) => c.id)), rand)
          : null;
        bestPlan = {
          type: 'sweep',
          cardIds: selected.map((c) => c.id),
          bottomCardId: bottomCard.id,
          topCardId: topCard.id,
          chosenSuit,
        };
      }
    }

    return bestPlan;
  }

  function decideMove(state, playerIndex, rng) {
    const rand = rng || Math.random;
    const player = state.players[playerIndex];
    const difficulty = player.difficulty || 'normal';
    const nextIdx = Rules.getNextPlayerIndex(state, playerIndex, 1);
    const nextCount = state.players[nextIdx].hand.length;

    // Case 1: Active draw penalty stack (+2 / +5 / +7...)
    if (state.pendingPenalty && state.pendingPenalty.amount > 0) {
      const legalCounters = Rules.getLegalCards(state, playerIndex);
      if (!legalCounters.length) {
        return { type: 'accept_penalty' };
      }
      // Prefer non-spade 2 over 2♠ so we save 2♠ for Ace of Spades!
      const sorted = legalCounters.slice().sort((a, b) => {
        if (Rules.isTwoOfSpades(a) && !Rules.isTwoOfSpades(b)) return 1;
        if (!Rules.isTwoOfSpades(a) && Rules.isTwoOfSpades(b)) return -1;
        return 0;
      });
      return { type: 'play', cardId: sorted[0].id };
    }

    // Case 2: Already drew a card this turn
    if (state.hasDrawnThisTurn && state.lastDrawnCardId) {
      const drawn = player.hand.find((c) => c.id === state.lastDrawnCardId);
      if (drawn && Rules.evaluateSingleCardPlay(state, playerIndex, drawn).legal) {
        const bustLimit = Rules.getBustLimit(state.players.length);
        const mustPlayToSurvive = bustLimit && player.hand.length >= bustLimit;
        // Easy AI occasionally passes on playing drawn card (unless facing bust!)
        if (difficulty === 'easy' && !mustPlayToSurvive && rand() < 0.2) {
          return { type: 'end_turn' };
        }
        const chosenSuit = Rules.isSwitcher(drawn) && !state.lastCardIsSwitcher
          ? pickBestSuit(player.hand, new Set([drawn.id]), rand)
          : null;
        return { type: 'play', cardId: drawn.id, chosenSuit };
      }
      return { type: 'end_turn' };
    }

    // Case 3: Check for strong 7-Sweep combo first
    const sweepPlan = decideSweepMove(state, playerIndex, difficulty, rand);
    if (sweepPlan) {
      return sweepPlan;
    }

    // Case 4: Single legal cards
    const legal = Rules.getLegalCards(state, playerIndex);
    if (!legal.length) {
      return { type: 'draw' };
    }

    if (difficulty === 'easy') {
      const pick = legal[Math.floor(rand() * legal.length)];
      const chosenSuit = Rules.isSwitcher(pick) && !(state.lastCardIsSwitcher && !state.isOpeningPlayPending)
        ? Rules.SUITS[Math.floor(rand() * 4)]
        : null;
      return { type: 'play', cardId: pick.id, chosenSuit };
    }

    // Smart / Normal scoring
    const top = Rules.getTopCard(state);
    const isOpening = state.isOpeningPlayPending || !top;

    let bestCard = legal[0];
    let bestScore = -Infinity;

    for (const card of legal) {
      let score = 0;

      // Always win immediately if only 1 card left
      if (player.hand.length === 1) {
        score += 1000;
      }

      const suitCounts = countSuits(player.hand, new Set([card.id]));
      const mySuitCount = card.suit ? suitCounts[card.suit] : 0;

      if (Rules.isAceOfSpades(card)) {
        score += nextCount <= 2 ? 150 : nextCount <= 4 ? 95 : 55;
      } else if (Rules.isFive(card)) {
        if (state.players.length === 2) score += 110; // immediate extra turn!
        else score += nextCount <= 2 ? 120 : 60;
      } else if (Rules.isTwo(card)) {
        // Save 2♠ slightly on smart mode to counter future A♠
        const savePenalty = difficulty === 'smart' && Rules.isTwoOfSpades(card) && nextCount > 2 ? -25 : 0;
        score += (nextCount <= 2 ? 115 : 50) + savePenalty;
      } else if (Rules.isSwitcher(card)) {
        if (!isOpening && state.lastCardIsSwitcher) {
          // Neutralized switcher — generally avoid wasting a wild card
          score -= 40;
        } else if (legal.some((c) => !Rules.isSwitcher(c))) {
          // Save wild Switcher if we have non-wild legal cards (unless opponent is at 1 card!)
          score += nextCount === 1 ? 65 : -18;
        } else {
          score += 5;
        }
        // Jokers are slightly more valuable to hold than 8/J when hand is large
        if (Rules.isJoker(card)) score -= 8;
      } else {
        // Normal card: prefer matching our most populous suit
        score += 20 + mySuitCount * 12;
        // Bonus for changing suit by rank into a stronger suit
        if (!isOpening && card.suit !== state.activeSuit) {
          score += (mySuitCount - (suitCounts[state.activeSuit] || 0)) * 10;
        }
        // Don't throw away a 7 that matches no extra cards vs using a plain card
        if (Rules.isSeven(card)) score -= 12;
      }

      // Slight randomness for natural play
      score += rand() * (difficulty === 'smart' ? 4 : 12);

      if (score > bestScore) {
        bestScore = score;
        bestCard = card;
      }
    }

    const willNeedSuit =
      Rules.isSwitcher(bestCard) && (isOpening || !state.lastCardIsSwitcher);
    const chosenSuit = willNeedSuit
      ? pickBestSuit(player.hand, new Set([bestCard.id]), rand)
      : null;

    return { type: 'play', cardId: bestCard.id, chosenSuit };
  }

  /**
   * Decides whether an AI catches an illegal move or missed Last Card when Call Crazy is ON.
   */
  function shouldAICallCrazy(state, aiIndex, rng) {
    const rand = rng || Math.random;
    if (!state.callCrazyEnabled) return false;
    const move = state.lastMove;
    if (!move || !move.canChallenge || move.resolved) return false;
    if (move.playerIndex === aiIndex) return false;
    const hasViolation =
      (state.ruleMode === 'honor' && move.wasIllegal) || move.missedLastCard;
    if (!hasViolation) return false;
    const diff = state.players[aiIndex].difficulty || 'normal';
    const chance = diff === 'smart' ? 0.85 : diff === 'normal' ? 0.6 : 0.3;
    return rand() < chance;
  }

  /**
   * Decides whether an AI remembers to call "Last Card!" when dropping to 1 card.
   */
  function shouldAIDeclareLastCard(state, aiIndex, rng) {
    const rand = rng || Math.random;
    if (!state.callCrazyEnabled) return false;
    const diff = state.players[aiIndex].difficulty || 'normal';
    const chance = diff === 'smart' ? 0.9 : diff === 'normal' ? 0.72 : 0.45;
    return rand() < chance;
  }

  return {
    decideMove,
    pickBestSuit,
    shouldAICallCrazy,
    shouldAIDeclareLastCard,
  };
});
