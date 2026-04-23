const PIECE_VALUE = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

// Simple piece-square tables (white perspective, a1=0..h8=63).
const PST = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  r: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0,
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  k: [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20,
  ],
};

function mirrorIdx(idx) {
  const file = idx % 8;
  const rank = Math.floor(idx / 8);
  const mr = 7 - rank;
  return mr * 8 + file;
}

function evaluateWhite(engine) {
  let score = 0;
  for (let i = 0; i < 64; i++) {
    const p = engine.board[i];
    if (!p) continue;
    const value = PIECE_VALUE[p.type] || 0;
    const pst = PST[p.type] ? PST[p.type][p.color === "w" ? i : mirrorIdx(i)] : 0;
    const s = value + pst;
    score += p.color === "w" ? s : -s;
  }
  return score;
}

function terminalScore(engine) {
  const turn = engine.turn();
  const moves = engine.legalMoves(turn);
  if (moves.length !== 0) return null;
  if (engine.inCheck(turn)) {
    // side to move is mated
    return turn === "w" ? -100000 : 100000;
  }
  return 0; // stalemate
}

function moveHeuristic(engine, m) {
  const moving = engine.board[m.from];
  const captured = m.enPassant
    ? engine.board[m.to + (moving.color === "w" ? -8 : 8)]
    : engine.board[m.to];
  let s = 0;
  if (captured) s += 10 * (PIECE_VALUE[captured.type] || 0) - (PIECE_VALUE[moving.type] || 0);
  if (m.promotion) s += 900;
  if (m.castle) s += 30;
  return -s;
}

function orderedMoves(engine) {
  const moves = engine.legalMoves(engine.turn());
  moves.sort((a, b) => moveHeuristic(engine, a) - moveHeuristic(engine, b));
  return moves;
}

function negamax(engine, depth, alpha, beta) {
  const term = terminalScore(engine);
  if (term !== null) {
    const fromTurn = engine.turn() === "w" ? term : -term;
    return fromTurn;
  }
  if (depth === 0) {
    const evalW = evaluateWhite(engine);
    return engine.turn() === "w" ? evalW : -evalW;
  }

  let best = -Infinity;
  const moves = orderedMoves(engine);
  for (const m of moves) {
    const rec = engine._makeMoveInternal(m, true);
    const score = -negamax(engine, depth - 1, -beta, -alpha);
    engine._undoInternal(rec);

    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

function bestMove(engine, depth) {
  const moves = orderedMoves(engine);
  let best = null;
  let bestScore = -Infinity;
  let alpha = -Infinity;
  const beta = Infinity;
  for (const m of moves) {
    const rec = engine._makeMoveInternal(m, true);
    const score = -negamax(engine, depth - 1, -beta, -alpha);
    engine._undoInternal(rec);
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
    if (score > alpha) alpha = score;
  }
  return best;
}

function randomMove(engine) {
  const moves = engine.legalMoves(engine.turn());
  if (!moves.length) return null;
  // Prefer captures a bit
  const scored = moves
    .map((m) => {
      const moving = engine.board[m.from];
      const captured = m.enPassant
        ? engine.board[m.to + (moving.color === "w" ? -8 : 8)]
        : engine.board[m.to];
      const bonus = captured ? 3 : 0;
      return { m, w: 1 + bonus + (m.promotion ? 2 : 0) };
    })
    .filter(Boolean);
  const total = scored.reduce((s, x) => s + x.w, 0);
  let r = Math.random() * total;
  for (const x of scored) {
    r -= x.w;
    if (r <= 0) return x.m;
  }
  return scored[0].m;
}

export function pickAIMove(engine, difficulty) {
  if (engine.turn() !== "b") return null;
  if (difficulty === "easy") return randomMove(engine);
  if (difficulty === "medium") return bestMove(engine, 2);
  return bestMove(engine, 3);
}

