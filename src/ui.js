export class ChessUI {
  constructor(doc) {
    this.doc = doc;
    this.state = {
      mode: "ai",
      difficulty: "medium",
      sound: true,
      rotate: false,
    };

    this.turnText = doc.getElementById("turnText");
    this.turnDot = doc.getElementById("turnDot");
    this.checkText = doc.getElementById("checkText");
    this.moveList = doc.getElementById("moveList");
    this.loading = doc.getElementById("loading");
    this.thinking = doc.getElementById("thinking");
    this.hint = doc.getElementById("hint");

    this.modeSelect = doc.getElementById("modeSelect");
    this.difficultySelect = doc.getElementById("difficultySelect");
    this.restartBtn = doc.getElementById("restartBtn");
    this.undoBtn = doc.getElementById("undoBtn");
    this.toggleSoundBtn = doc.getElementById("toggleSoundBtn");
    this.toggleRotateBtn = doc.getElementById("toggleRotateBtn");

    this.promoModal = doc.getElementById("promotionModal");
    this.promoButtons = Array.from(this.promoModal.querySelectorAll("button.promo"));
    this._promoCb = null;

    this._restartCb = () => {};
    this._undoCb = () => {};
    this._modeCb = () => {};
    this._difficultyCb = () => {};
    this._soundCb = () => {};
    this._rotateCb = () => {};

    this._wire();

    // Initial toggle visuals
    this.toggleSoundBtn.classList.toggle("ghost", !this.state.sound);
    this.toggleRotateBtn.classList.toggle("ghost", !this.state.rotate);
  }

  _wire() {
    this.modeSelect.addEventListener("change", () => {
      this.state.mode = this.modeSelect.value;
      this.difficultySelect.disabled = this.state.mode !== "ai";
      this._modeCb(this.state.mode);
      this.setHint(this.state.mode === "ai" ? "You play White. AI plays Black." : "Local 2-player mode enabled.");
    });
    this.difficultySelect.addEventListener("change", () => {
      this.state.difficulty = this.difficultySelect.value;
      this._difficultyCb(this.state.difficulty);
    });
    this.restartBtn.addEventListener("click", () => this._restartCb());
    this.undoBtn.addEventListener("click", () => this._undoCb());

    this.toggleSoundBtn.addEventListener("click", () => {
      this.state.sound = !this.state.sound;
      this.toggleSoundBtn.classList.toggle("ghost", !this.state.sound);
      this.toggleSoundBtn.textContent = this.state.sound ? "SFX" : "SFX OFF";
      this._soundCb(this.state.sound);
    });

    this.toggleRotateBtn.addEventListener("click", () => {
      this.state.rotate = !this.state.rotate;
      this.toggleRotateBtn.classList.toggle("ghost", !this.state.rotate);
      this.toggleRotateBtn.textContent = this.state.rotate ? "Rotate ON" : "Rotate";
      this._rotateCb(this.state.rotate);
    });

    const onPromo = (ev) => {
      const btn = ev.currentTarget;
      const piece = btn.dataset.piece;
      const cb = this._promoCb;
      this._promoCb = null;
      this.promoModal.classList.add("hidden");
      if (cb) cb(piece);
    };
    this.promoButtons.forEach((b) => b.addEventListener("click", onPromo));
  }

  hideLoading() {
    this.loading.classList.add("hidden");
  }

  setThinking(on) {
    this.thinking.classList.toggle("hidden", !on);
  }

  setHint(text) {
    if (!text) {
      this.hint.textContent = "Select a piece to see legal moves.";
      return;
    }
    this.hint.textContent = text;
  }

  setTurn(turn, inCheck) {
    const isWhite = turn === "w";
    this.turnText.textContent = `${isWhite ? "White" : "Black"} to move`;
    this.turnDot.style.background = isWhite ? "#e7ecff" : "#0b1020";
    this.turnDot.style.boxShadow = isWhite
      ? "0 0 0 3px rgba(255,255,255,.08), 0 0 14px rgba(255,255,255,.20)"
      : "0 0 0 3px rgba(255,255,255,.06), 0 0 14px rgba(108,231,255,.14)";
    this.checkText.textContent = inCheck ? "CHECK" : "";
  }

  setMoveHistory(historySAN) {
    this.moveList.innerHTML = "";
    const moves = historySAN || [];
    const fullMoves = [];
    for (let i = 0; i < moves.length; i += 2) {
      fullMoves.push({ w: moves[i] || "", b: moves[i + 1] || "" });
    }

    for (let i = 0; i < fullMoves.length; i++) {
      const li = this.doc.createElement("li");
      const idx = this.doc.createElement("div");
      idx.className = "idx";
      idx.textContent = `${i + 1}.`;
      const w = this.doc.createElement("div");
      w.className = "w";
      w.textContent = fullMoves[i].w || "…";
      const b = this.doc.createElement("div");
      b.className = "b";
      b.textContent = fullMoves[i].b || "…";
      li.appendChild(idx);
      li.appendChild(w);
      li.appendChild(b);
      this.moveList.appendChild(li);
    }

    this.moveList.scrollTop = this.moveList.scrollHeight;
  }

  requestPromotion(cb) {
    this._promoCb = cb;
    this.promoModal.classList.remove("hidden");
  }

  onRestart(cb) {
    this._restartCb = cb;
  }
  onUndo(cb) {
    this._undoCb = cb;
  }
  onModeChange(cb) {
    this._modeCb = cb;
  }
  onDifficultyChange(cb) {
    this._difficultyCb = cb;
  }
  onToggleSound(cb) {
    this._soundCb = cb;
    this._soundCb(this.state.sound);
  }
  onToggleRotate(cb) {
    this._rotateCb = cb;
  }
}
