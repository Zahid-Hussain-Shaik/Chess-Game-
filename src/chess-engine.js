const FILES = "abcdefgh";
const RANKS = "12345678";

function idxToCoord(idx) {
  const file = idx % 8;
  const rank = Math.floor(idx / 8);
  return `${FILES[file]}${RANKS[rank]}`;
}

function coordToIdx(coord) {
  const file = FILES.indexOf(coord[0]);
  const rank = RANKS.indexOf(coord[1]);
  if (file < 0 || rank < 0) return -1;
  return rank * 8 + file;
}

function inBounds(file, rank) {
  return file >= 0 && file < 8 && rank >= 0 && rank < 8;
}

function colorOpp(c) {
  return c === "w" ? "b" : "w";
}

function clonePiece(p) {
  return p ? { type: p.type, color: p.color } : null;
}

function sameMove(a, b) {
  return a && b && a.from === b.from && a.to === b.to && (a.promotion || null) === (b.promotion || null);
}

export class ChessEngine {
  constructor() {
    this.reset();
  }

  reset() {
    this.board = new Array(64).fill(null);
    this._turn = "w";
    this.castling = { wK: true, wQ: true, bK: true, bQ: true };
    this.epSquare = null; // idx or null
    this.halfmoveClock = 0;
    this.fullmoveNumber = 1;
    this.kingSq = { w: coordToIdx("e1"), b: coordToIdx("e8") };
    this.historySAN = [];
    this.moveStack = [];
    this._placeInitial();
  }

  _placeInitial() {
    const place = (coord, type, color) => {
      this.board[coordToIdx(coord)] = { type, color };
    };

    // White
    ["a1", "h1"].forEach((c) => place(c, "r", "w"));
    ["b1", "g1"].forEach((c) => place(c, "n", "w"));
    ["c1", "f1"].forEach((c) => place(c, "b", "w"));
    place("d1", "q", "w");
    place("e1", "k", "w");
    for (let f = 0; f < 8; f++) place(`${FILES[f]}2`, "p", "w");

    // Black
    ["a8", "h8"].forEach((c) => place(c, "r", "b"));
    ["b8", "g8"].forEach((c) => place(c, "n", "b"));
    ["c8", "f8"].forEach((c) => place(c, "b", "b"));
    place("d8", "q", "b");
    place("e8", "k", "b");
    for (let f = 0; f < 8; f++) place(`${FILES[f]}7`, "p", "b");
  }

  turn() {
    return this._turn;
  }

  pieceAt(idx) {
    return this.board[idx] || null;
  }

  getHistorySAN() {
    return [...this.historySAN];
  }

  gameOver() {
    const color = this._turn;
    const moves = this.legalMoves(color);
    if (moves.length !== 0) return false;
    return true; // mate or stalemate
  }

  inCheck(color) {
    const king = this.kingSq[color];
    return this.isSquareAttacked(king, colorOpp(color));
  }

  isCheckmate(color) {
    if (!this.inCheck(color)) return false;
    return this.legalMoves(color).length === 0;
  }

  isStalemate(color) {
    if (this.inCheck(color)) return false;
    return this.legalMoves(color).length === 0;
  }

  legalMoves(color = this._turn) {
    const pseudo = this._pseudoMoves(color);
    const legal = [];
    for (const m of pseudo) {
      if (m.castle) {
        // Castling special legality: cannot castle out of, through, or into check.
        if (this.inCheck(color)) continue;
        const isWhite = color === "w";
        if (m.castle === "K") {
          const f = coordToIdx(isWhite ? "f1" : "f8");
          const g = coordToIdx(isWhite ? "g1" : "g8");
          if (this.isSquareAttacked(f, colorOpp(color))) continue;
          if (this.isSquareAttacked(g, colorOpp(color))) continue;
        } else {
          const d = coordToIdx(isWhite ? "d1" : "d8");
          const c = coordToIdx(isWhite ? "c1" : "c8");
          if (this.isSquareAttacked(d, colorOpp(color))) continue;
          if (this.isSquareAttacked(c, colorOpp(color))) continue;
        }
      }
      const rec = this._makeMoveInternal(m, true);
      const ok = !this.inCheck(color);
      this._undoInternal(rec);
      if (ok) legal.push(m);
    }
    return legal;
  }

  legalMovesFrom(fromIdx) {
    const p = this.board[fromIdx];
    if (!p || p.color !== this._turn) return [];
    return this.legalMoves(this._turn).filter((m) => m.from === fromIdx);
  }

  makeMove(move) {
    // Validate move against current legal moves
    const legal = this.legalMoves(this._turn);
    const found = legal.find((m) => sameMove(m, move) || (m.from === move.from && m.to === move.to && !!m.promotion && !!move.promotion));
    if (!found) return null;

    const sanBase = this._sanForMove(found, legal);
    const rec = this._makeMoveInternal({ ...found, promotion: move.promotion ?? found.promotion }, false);

    const opp = colorOpp(rec.prevTurn);
    const givesCheck = this.inCheck(opp);
    const oppMoves = this.legalMoves(opp);
    const mate = givesCheck && oppMoves.length === 0;
    const san = `${sanBase}${mate ? "#" : givesCheck ? "+" : ""}`;
    this.historySAN.push(san);
    rec.san = san;
    this.moveStack.push(rec);

    return {
      ...found,
      promotion: move.promotion ?? found.promotion ?? null,
      captured: rec.capturedPiece ? { ...rec.capturedPiece } : null,
      san,
      flags: {
        castle: rec.castle || null,
        enPassant: rec.enPassant || false,
        promotion: rec.promotion || null,
      },
    };
  }

  undo() {
    const rec = this.moveStack.pop();
    if (!rec) return null;
    this._undoInternal(rec);
    this.historySAN.pop();
    return rec;
  }

  // --- Internals ---

  _makeMoveInternal(move, dryRun) {
    const piece = this.board[move.from];
    const target = this.board[move.to];
    const prev = {
      prevTurn: this._turn,
      prevCastling: { ...this.castling },
      prevEp: this.epSquare,
      prevHalf: this.halfmoveClock,
      prevFull: this.fullmoveNumber,
      prevKingSq: { w: this.kingSq.w, b: this.kingSq.b },
      move: { ...move },
      capturedPiece: null,
      rookMove: null,
      enPassant: false,
      castle: null,
      promotion: null,
    };

    // Update clocks
    if (piece.type === "p" || target) this.halfmoveClock = 0;
    else this.halfmoveClock++;

    // Clear ep by default; set later if pawn double
    this.epSquare = null;

    // Capture (including en passant)
    let captured = target ? clonePiece(target) : null;
    if (move.enPassant) {
      const dir = piece.color === "w" ? -8 : 8;
      const capSq = move.to + dir;
      captured = clonePiece(this.board[capSq]);
      this.board[capSq] = null;
      prev.enPassant = true;
    }
    prev.capturedPiece = captured;

    // Move piece
    this.board[move.from] = null;
    const movedPiece = clonePiece(piece);

    // Promotion
    if (move.promotion && movedPiece.type === "p") {
      movedPiece.type = move.promotion;
      prev.promotion = move.promotion;
    }
    this.board[move.to] = movedPiece;

    // Update king square
    if (piece.type === "k") this.kingSq[piece.color] = move.to;

    // Castling rook move
    if (move.castle) {
      prev.castle = move.castle;
      const isWhite = piece.color === "w";
      if (move.castle === "K") {
        const rookFrom = isWhite ? coordToIdx("h1") : coordToIdx("h8");
        const rookTo = isWhite ? coordToIdx("f1") : coordToIdx("f8");
        const rookPiece = this.board[rookFrom];
        this.board[rookFrom] = null;
        this.board[rookTo] = rookPiece;
        prev.rookMove = { from: rookFrom, to: rookTo };
      } else {
        const rookFrom = isWhite ? coordToIdx("a1") : coordToIdx("a8");
        const rookTo = isWhite ? coordToIdx("d1") : coordToIdx("d8");
        const rookPiece = this.board[rookFrom];
        this.board[rookFrom] = null;
        this.board[rookTo] = rookPiece;
        prev.rookMove = { from: rookFrom, to: rookTo };
      }
    }

    // Update castling rights
    this._updateCastlingRightsOnMove(piece, move.from, move.to, target);

    // Set en passant target on pawn double
    if (piece.type === "p" && Math.abs(move.to - move.from) === 16) {
      const dir = piece.color === "w" ? 8 : -8;
      this.epSquare = move.from + dir;
    }

    // Turn + fullmove
    this._turn = colorOpp(this._turn);
    if (this._turn === "w") this.fullmoveNumber++;

    if (dryRun) return prev;
    return prev;
  }

  _undoInternal(rec) {
    const { move } = rec;
    this._turn = rec.prevTurn;
    this.castling = { ...rec.prevCastling };
    this.epSquare = rec.prevEp;
    this.halfmoveClock = rec.prevHalf;
    this.fullmoveNumber = rec.prevFull;
    this.kingSq = { ...rec.prevKingSq };

    const pieceNow = this.board[move.to];
    this.board[move.to] = null;

    // Restore rook if castling
    if (rec.rookMove) {
      const rook = this.board[rec.rookMove.to];
      this.board[rec.rookMove.to] = null;
      this.board[rec.rookMove.from] = rook;
    }

    // Restore moved piece (un-promote if needed)
    const restored = clonePiece(pieceNow);
    if (rec.promotion) restored.type = "p";
    this.board[move.from] = restored;

    // Restore captured
    if (rec.enPassant) {
      const dir = restored.color === "w" ? -8 : 8;
      const capSq = move.to + dir;
      this.board[capSq] = rec.capturedPiece ? clonePiece(rec.capturedPiece) : null;
    } else if (rec.capturedPiece) {
      this.board[move.to] = clonePiece(rec.capturedPiece);
    }
  }

  _updateCastlingRightsOnMove(piece, from, to, capturedTarget) {
    // If king moves: remove both rights
    if (piece.type === "k") {
      if (piece.color === "w") {
        this.castling.wK = false;
        this.castling.wQ = false;
      } else {
        this.castling.bK = false;
        this.castling.bQ = false;
      }
    }

    // If rook moves: remove that side right
    if (piece.type === "r") {
      if (piece.color === "w") {
        if (from === coordToIdx("h1")) this.castling.wK = false;
        if (from === coordToIdx("a1")) this.castling.wQ = false;
      } else {
        if (from === coordToIdx("h8")) this.castling.bK = false;
        if (from === coordToIdx("a8")) this.castling.bQ = false;
      }
    }

    // If rook is captured on its original square, remove right
    if (capturedTarget && capturedTarget.type === "r") {
      if (capturedTarget.color === "w") {
        if (to === coordToIdx("h1")) this.castling.wK = false;
        if (to === coordToIdx("a1")) this.castling.wQ = false;
      } else {
        if (to === coordToIdx("h8")) this.castling.bK = false;
        if (to === coordToIdx("a8")) this.castling.bQ = false;
      }
    }
  }

  _pseudoMoves(color) {
    const moves = [];
    for (let i = 0; i < 64; i++) {
      const p = this.board[i];
      if (!p || p.color !== color) continue;
      switch (p.type) {
        case "p":
          this._genPawn(i, p, moves);
          break;
        case "n":
          this._genKnight(i, p, moves);
          break;
        case "b":
          this._genSliding(i, p, moves, [
            [1, 1],
            [1, -1],
            [-1, 1],
            [-1, -1],
          ]);
          break;
        case "r":
          this._genSliding(i, p, moves, [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]);
          break;
        case "q":
          this._genSliding(i, p, moves, [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
            [1, 1],
            [1, -1],
            [-1, 1],
            [-1, -1],
          ]);
          break;
        case "k":
          this._genKing(i, p, moves);
          break;
      }
    }
    return moves;
  }

  _pushMove(moves, from, to, extra = {}) {
    moves.push({ from, to, ...extra });
  }

  _genPawn(from, p, moves) {
    const file = from % 8;
    const rank = Math.floor(from / 8);
    const dir = p.color === "w" ? 1 : -1;
    const startRank = p.color === "w" ? 1 : 6;
    const promoRank = p.color === "w" ? 7 : 0;
    const oneRank = rank + dir;
    const one = from + dir * 8;
    if (inBounds(file, oneRank) && !this.board[one]) {
      if (oneRank === promoRank) {
        ["q", "r", "b", "n"].forEach((pr) => this._pushMove(moves, from, one, { promotion: pr }));
      } else {
        this._pushMove(moves, from, one);
      }
      // double
      if (rank === startRank) {
        const two = from + dir * 16;
        if (!this.board[two]) this._pushMove(moves, from, two);
      }
    }

    // captures
    for (const df of [-1, 1]) {
      const tf = file + df;
      const tr = rank + dir;
      if (!inBounds(tf, tr)) continue;
      const to = tr * 8 + tf;
      const target = this.board[to];
      if (target && target.color !== p.color) {
        if (tr === promoRank) {
          ["q", "r", "b", "n"].forEach((pr) => this._pushMove(moves, from, to, { promotion: pr }));
        } else {
          this._pushMove(moves, from, to);
        }
      }
      // en passant
      if (this.epSquare !== null && to === this.epSquare) {
        // must be adjacent pawn
        this._pushMove(moves, from, to, { enPassant: true });
      }
    }
  }

  _genKnight(from, p, moves) {
    const file = from % 8;
    const rank = Math.floor(from / 8);
    const deltas = [
      [1, 2],
      [2, 1],
      [2, -1],
      [1, -2],
      [-1, -2],
      [-2, -1],
      [-2, 1],
      [-1, 2],
    ];
    for (const [df, dr] of deltas) {
      const tf = file + df;
      const tr = rank + dr;
      if (!inBounds(tf, tr)) continue;
      const to = tr * 8 + tf;
      const target = this.board[to];
      if (!target || target.color !== p.color) this._pushMove(moves, from, to);
    }
  }

  _genSliding(from, p, moves, dirs) {
    const file = from % 8;
    const rank = Math.floor(from / 8);
    for (const [df, dr] of dirs) {
      let tf = file + df;
      let tr = rank + dr;
      while (inBounds(tf, tr)) {
        const to = tr * 8 + tf;
        const target = this.board[to];
        if (!target) {
          this._pushMove(moves, from, to);
        } else {
          if (target.color !== p.color) this._pushMove(moves, from, to);
          break;
        }
        tf += df;
        tr += dr;
      }
    }
  }

  _genKing(from, p, moves) {
    const file = from % 8;
    const rank = Math.floor(from / 8);
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (df === 0 && dr === 0) continue;
        const tf = file + df;
        const tr = rank + dr;
        if (!inBounds(tf, tr)) continue;
        const to = tr * 8 + tf;
        const target = this.board[to];
        if (!target || target.color !== p.color) this._pushMove(moves, from, to);
      }
    }

    // castling (pseudo: squares empty; legality checked later via king-safety filter)
    if (p.color === "w" && from === coordToIdx("e1")) {
      if (this.castling.wK && !this.board[coordToIdx("f1")] && !this.board[coordToIdx("g1")]) {
        this._pushMove(moves, from, coordToIdx("g1"), { castle: "K" });
      }
      if (
        this.castling.wQ &&
        !this.board[coordToIdx("d1")] &&
        !this.board[coordToIdx("c1")] &&
        !this.board[coordToIdx("b1")]
      ) {
        this._pushMove(moves, from, coordToIdx("c1"), { castle: "Q" });
      }
    }
    if (p.color === "b" && from === coordToIdx("e8")) {
      if (this.castling.bK && !this.board[coordToIdx("f8")] && !this.board[coordToIdx("g8")]) {
        this._pushMove(moves, from, coordToIdx("g8"), { castle: "K" });
      }
      if (
        this.castling.bQ &&
        !this.board[coordToIdx("d8")] &&
        !this.board[coordToIdx("c8")] &&
        !this.board[coordToIdx("b8")]
      ) {
        this._pushMove(moves, from, coordToIdx("c8"), { castle: "Q" });
      }
    }
  }

  isSquareAttacked(squareIdx, byColor) {
    const file = squareIdx % 8;
    const rank = Math.floor(squareIdx / 8);

    // Pawns
    const pawnDir = byColor === "w" ? 1 : -1;
    for (const df of [-1, 1]) {
      const tf = file + df;
      const tr = rank - pawnDir; // attackers sit one rank behind target
      if (inBounds(tf, tr)) {
        const from = tr * 8 + tf;
        const p = this.board[from];
        if (p && p.color === byColor && p.type === "p") return true;
      }
    }

    // Knights
    const kDeltas = [
      [1, 2],
      [2, 1],
      [2, -1],
      [1, -2],
      [-1, -2],
      [-2, -1],
      [-2, 1],
      [-1, 2],
    ];
    for (const [df, dr] of kDeltas) {
      const tf = file + df;
      const tr = rank + dr;
      if (!inBounds(tf, tr)) continue;
      const from = tr * 8 + tf;
      const p = this.board[from];
      if (p && p.color === byColor && p.type === "n") return true;
    }

    // Kings (adjacent)
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (df === 0 && dr === 0) continue;
        const tf = file + df;
        const tr = rank + dr;
        if (!inBounds(tf, tr)) continue;
        const from = tr * 8 + tf;
        const p = this.board[from];
        if (p && p.color === byColor && p.type === "k") return true;
      }
    }

    // Sliding attacks
    const ray = (df, dr, types) => {
      let tf = file + df;
      let tr = rank + dr;
      while (inBounds(tf, tr)) {
        const from = tr * 8 + tf;
        const p = this.board[from];
        if (p) {
          if (p.color === byColor && types.includes(p.type)) return true;
          break;
        }
        tf += df;
        tr += dr;
      }
      return false;
    };

    // Rook/Queen
    if (ray(1, 0, ["r", "q"])) return true;
    if (ray(-1, 0, ["r", "q"])) return true;
    if (ray(0, 1, ["r", "q"])) return true;
    if (ray(0, -1, ["r", "q"])) return true;
    // Bishop/Queen
    if (ray(1, 1, ["b", "q"])) return true;
    if (ray(1, -1, ["b", "q"])) return true;
    if (ray(-1, 1, ["b", "q"])) return true;
    if (ray(-1, -1, ["b", "q"])) return true;

    return false;
  }

  _sanForMove(move, allLegalPreMove) {
    const piece = this.board[move.from];
    if (!piece) return "";

    // Castling
    if (move.castle) return move.castle === "K" ? "O-O" : "O-O-O";

    const dest = idxToCoord(move.to);
    const target = this.board[move.to];
    const isCapture = !!target || !!move.enPassant;

    const pieceLetter = piece.type === "p" ? "" : piece.type.toUpperCase();

    // Disambiguation for non-pawns
    let disamb = "";
    if (piece.type !== "p" && piece.type !== "k") {
      const sameType = allLegalPreMove.filter((m) => m.to === move.to && m.from !== move.from && this.board[m.from]?.type === piece.type);
      if (sameType.length) {
        const fromFile = FILES[move.from % 8];
        const fromRank = RANKS[Math.floor(move.from / 8)];
        const needsFile = sameType.some((m) => FILES[m.from % 8] !== fromFile);
        const needsRank = sameType.some((m) => RANKS[Math.floor(m.from / 8)] !== fromRank);
        if (needsFile) disamb += fromFile;
        if (needsRank) disamb += fromRank;
        if (!needsFile && !needsRank) disamb += fromFile; // fallback
      }
    }

    // Pawn capture includes file
    let pawnFile = "";
    if (piece.type === "p" && isCapture) pawnFile = FILES[move.from % 8];

    const captureChar = isCapture ? "x" : "";
    const promo = move.promotion ? `=${move.promotion.toUpperCase()}` : "";

    return `${pieceLetter}${disamb}${pawnFile}${captureChar}${dest}${promo}`;
  }
}
