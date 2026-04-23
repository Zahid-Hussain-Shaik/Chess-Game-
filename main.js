import { ChessEngine } from "./src/chess-engine.js";
import { pickAIMove } from "./src/ai.js";
import { ChessRenderer } from "./src/renderer.js";
import { ChessUI } from "./src/ui.js";
import { Sfx } from "./src/sfx.js";

const engine = new ChessEngine();
const sfx = new Sfx();
const ui = new ChessUI(document);
const renderer = new ChessRenderer(document.getElementById("viewport"));

let selectedSquare = null;
let legalFromSelected = [];
let isBusy = false;

function isHumansTurn() {
  if (ui.state.mode === "local") return true;
  return engine.turn() === "w";
}

function clearSelection() {
  selectedSquare = null;
  legalFromSelected = [];
  renderer.setSelectedSquare(null);
  renderer.setHighlights([]);
}

function refreshHUD() {
  const turn = engine.turn();
  const check = engine.inCheck(turn);
  ui.setTurn(turn, check);
  ui.setMoveHistory(engine.getHistorySAN());
  renderer.setTurn(turn);

  if (engine.gameOver()) {
    if (engine.inCheck(turn)) {
      const winner = turn === "w" ? "Black" : "White";
      ui.setHint(`Checkmate. ${winner} wins.`);
    } else {
      ui.setHint("Stalemate. Draw.");
    }
  }
}

async function maybeAIMove() {
  if (ui.state.mode !== "ai") return;
  if (engine.gameOver()) return;
  if (engine.turn() !== "b") return;
  if (isBusy) return;
  isBusy = true;
  ui.setThinking(true);
  clearSelection();

  await new Promise((r) => setTimeout(r, 180));

  const aiMove = pickAIMove(engine, ui.state.difficulty);
  if (!aiMove) {
    ui.setThinking(false);
    isBusy = false;
    return;
  }

  const made = engine.makeMove(aiMove);
  if (!made) {
    ui.setThinking(false);
    isBusy = false;
    return;
  }

  await renderer.animateMove(made, engine);
  ui.setThinking(false);

  if (made.captured) sfx.capture();
  else sfx.move();
  if (engine.inCheck(engine.turn())) sfx.check();

  refreshHUD();
  isBusy = false;
}

function onSquareOrPieceClicked(square) {
  if (isBusy) return;
  if (engine.gameOver()) return;

  const piece = engine.pieceAt(square);
  const turn = engine.turn();
  const canSelectPiece =
    piece && piece.color === turn && (isHumansTurn() || ui.state.mode === "local");

  if (selectedSquare === null) {
    if (canSelectPiece) {
      selectedSquare = square;
      legalFromSelected = engine.legalMovesFrom(square);
      renderer.setSelectedSquare(square);
      renderer.setHighlights(legalFromSelected.map((m) => m.to));
      ui.setHint(piece ? `Selected ${piece.color === "w" ? "White" : "Black"} ${piece.type.toUpperCase()}` : "");
    }
    return;
  }

  // Selecting another own piece
  if (canSelectPiece) {
    selectedSquare = square;
    legalFromSelected = engine.legalMovesFrom(square);
    renderer.setSelectedSquare(square);
    renderer.setHighlights(legalFromSelected.map((m) => m.to));
    return;
  }

  const candidate = legalFromSelected.find((m) => m.to === square);
  if (!candidate) {
    clearSelection();
    return;
  }

  // Promotion UI when needed
  if (candidate.promotion) {
    ui.requestPromotion(async (promo) => {
      const move = { ...candidate, promotion: promo };
      const made = engine.makeMove(move);
      if (!made) return;
      isBusy = true;
      await renderer.animateMove(made, engine);
      isBusy = false;

      if (made.captured) sfx.capture();
      else sfx.move();
      if (engine.inCheck(engine.turn())) sfx.check();

      clearSelection();
      refreshHUD();
      maybeAIMove();
    });
    return;
  }

  const made = engine.makeMove(candidate);
  if (!made) {
    clearSelection();
    return;
  }

  isBusy = true;
  clearSelection();

  renderer
    .animateMove(made, engine)
    .then(() => {
      if (made.captured) sfx.capture();
      else sfx.move();
      if (engine.inCheck(engine.turn())) sfx.check();
      refreshHUD();
      isBusy = false;
      maybeAIMove();
    })
    .catch(() => {
      refreshHUD();
      isBusy = false;
    });
}

function wireUI() {
  ui.onRestart(() => {
    if (isBusy) return;
    engine.reset();
    clearSelection();
    renderer.syncFromEngine(engine, true);
    refreshHUD();
  });

  ui.onUndo(async () => {
    if (isBusy) return;
    if (ui.state.mode === "ai") {
      const undone1 = engine.undo();
      const undone2 = engine.undo();
      if (!undone1 && !undone2) return;
    } else {
      const undone = engine.undo();
      if (!undone) return;
    }
    clearSelection();
    renderer.syncFromEngine(engine, true);
    refreshHUD();
  });

  ui.onModeChange(() => {
    clearSelection();
    refreshHUD();
    if (ui.state.mode === "ai" && engine.turn() === "b") maybeAIMove();
  });

  ui.onDifficultyChange(() => {
    clearSelection();
  });

  ui.onToggleSound((enabled) => sfx.setEnabled(enabled));
  ui.onToggleRotate((enabled) => renderer.setAutoRotate(enabled));
}

async function boot() {
  try {
    wireUI();

    await renderer.init();
    renderer.syncFromEngine(engine, true);
    renderer.addEventListener("squareclick", (e) => onSquareOrPieceClicked(e.detail.square));
    renderer.addEventListener("piececlick", (e) => onSquareOrPieceClicked(e.detail.square));

    refreshHUD();
    ui.hideLoading();
  } catch (err) {
    console.error(err);
    ui.hideLoading();
    ui.setThinking(false);
    ui.setHint(
      "3D failed to load. If your network blocks CDNs, vendor Three.js: place `vendor/three.module.js` and `vendor/OrbitControls.js`, then reload."
    );
  }
}

boot();
