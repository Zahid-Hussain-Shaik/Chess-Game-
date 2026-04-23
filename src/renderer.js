import { loadThree } from "./three-loader.js";

const SQ = 1;
const BOARD_Y = 0;
const PIECE_Y = 0.12;

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function squareToWorld(idx, THREE) {
  const file = idx % 8;
  const rank = Math.floor(idx / 8);
  const x = (file - 3.5) * SQ;
  const z = (rank - 3.5) * SQ;
  return new THREE.Vector3(x, PIECE_Y, z);
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function makePieceGeometry(type, THREE) {
  // Lightweight stylized pieces using lathe + primitives (fast, no external models).
  const segs = 22;
  const lathe = (pts) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), segs);

  const base = lathe([
    [0.0, 0.0],
    [0.55, 0.0],
    [0.6, 0.08],
    [0.48, 0.16],
    [0.46, 0.22],
    [0.28, 0.28],
    [0.22, 0.35],
    [0.22, 0.42],
    [0.0, 0.45],
  ]);

  const top = (() => {
    switch (type) {
      case "p":
        return lathe([
          [0.0, 0.45],
          [0.22, 0.45],
          [0.24, 0.68],
          [0.18, 0.82],
          [0.0, 0.86],
        ]);
      case "r":
        return lathe([
          [0.0, 0.45],
          [0.24, 0.45],
          [0.3, 0.62],
          [0.3, 0.78],
          [0.22, 0.82],
          [0.0, 0.86],
        ]);
      case "n": {
        // A "helmet" knight: cylinder + wedge crest (not a horse head, but clearly distinct).
        const g = new THREE.CylinderGeometry(0.26, 0.22, 0.46, 18, 1);
        g.translate(0, 0.68, 0);
        const crest = new THREE.BoxGeometry(0.16, 0.34, 0.32);
        crest.translate(0.02, 0.82, 0.02);
        crest.rotateY(0.25);
        return mergeGeometries([g, crest], THREE);
      }
      case "b":
        return lathe([
          [0.0, 0.45],
          [0.22, 0.45],
          [0.3, 0.62],
          [0.2, 0.9],
          [0.0, 0.98],
        ]);
      case "q":
        return lathe([
          [0.0, 0.45],
          [0.24, 0.45],
          [0.34, 0.62],
          [0.22, 0.9],
          [0.0, 0.98],
        ]);
      case "k":
        return lathe([
          [0.0, 0.45],
          [0.26, 0.45],
          [0.34, 0.62],
          [0.24, 0.88],
          [0.0, 1.02],
        ]);
      default:
        return lathe([
          [0.0, 0.45],
          [0.24, 0.45],
          [0.24, 0.9],
          [0.0, 0.94],
        ]);
    }
  })();

  let geom = mergeGeometries([base, top], THREE);

  if (type === "r") {
    const crown = new THREE.TorusGeometry(0.24, 0.04, 10, 28);
    crown.rotateX(Math.PI / 2);
    crown.translate(0, 0.86, 0);
    geom = mergeGeometries([geom, crown], THREE);
  }
  if (type === "q") {
    const crown = new THREE.TorusGeometry(0.22, 0.045, 10, 28);
    crown.rotateX(Math.PI / 2);
    crown.translate(0, 0.98, 0);
    const jewel = new THREE.SphereGeometry(0.06, 14, 12);
    jewel.translate(0, 1.05, 0);
    geom = mergeGeometries([geom, crown, jewel], THREE);
  }
  if (type === "k") {
    const bar1 = new THREE.BoxGeometry(0.08, 0.3, 0.08);
    bar1.translate(0, 1.12, 0);
    const bar2 = new THREE.BoxGeometry(0.22, 0.08, 0.08);
    bar2.translate(0, 1.2, 0);
    geom = mergeGeometries([geom, bar1, bar2], THREE);
  }
  geom.computeVertexNormals();
  geom.translate(0, BOARD_Y, 0);
  return geom;
}

function mergeGeometries(geoms, THREE) {
  // Tiny local merge utility (avoids importing BufferGeometryUtils from CDN).
  const merged = new THREE.BufferGeometry();
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  let indexOffset = 0;
  for (const g of geoms) {
    const geom = g.index ? g : g.toNonIndexed();
    const pos = geom.attributes.position.array;
    const nor = geom.attributes.normal ? geom.attributes.normal.array : null;
    const uv = geom.attributes.uv ? geom.attributes.uv.array : null;

    for (let i = 0; i < pos.length; i++) positions.push(pos[i]);
    if (nor) for (let i = 0; i < nor.length; i++) normals.push(nor[i]);
    if (uv) for (let i = 0; i < uv.length; i++) uvs.push(uv[i]);

    const idx = geom.index ? geom.index.array : null;
    if (idx) {
      for (let i = 0; i < idx.length; i++) indices.push(idx[i] + indexOffset);
      indexOffset += geom.attributes.position.count;
    } else {
      // Non-indexed already
      for (let i = 0; i < geom.attributes.position.count; i++) indices.push(i + indexOffset);
      indexOffset += geom.attributes.position.count;
    }
  }

  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  if (normals.length) merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  if (uvs.length) merged.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  return merged;
}

export class ChessRenderer extends EventTarget {
  constructor(container) {
    super();
    this.container = container;

    this.THREE = null;
    this.OrbitControls = null;

    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;

    this.root = null;
    this.boardGroup = null;
    this.pieceGroup = null;
    this.highlightGroup = null;
    this.selectRing = null;

    this.raycaster = null;
    this.pointer = { x: 0, y: 0 };
    this.pointerDirty = false;

    this.hovered = null;
    this.selectedSquare = null;
    this.highlightSquares = [];
    this.squareMesh = null;

    this.squareToPiece = new Array(64).fill(null);
    this.turn = "w";
    this.autoRotate = false;
    this.targetRotation = 0;
    this.rotationVel = 0;

    this.geomCache = new Map();

    this._raf = 0;
    this._lastT = performance.now();
    this._needsRender = true;
  }

  async init() {
    const { THREE, OrbitControls } = await loadThree();
    this.THREE = THREE;
    this.OrbitControls = OrbitControls;

    const w = this.container.clientWidth;
    const h = this.container.clientHeight;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x070a12, 0.045);

    this.camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 60);
    this.camera.position.set(7.2, 8.2, -7.6);
    this.camera.lookAt(0, 0.7, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.rotateSpeed = 0.6;
    this.controls.panSpeed = 0.55;
    this.controls.minDistance = 7.5;
    this.controls.maxDistance = 16;
    this.controls.minPolarAngle = 0.45;
    this.controls.maxPolarAngle = 1.18;
    this.controls.target.set(0, 0.6, 0);
    this.controls.update();

    this.root = new THREE.Group();
    this.boardGroup = new THREE.Group();
    this.pieceGroup = new THREE.Group();
    this.highlightGroup = new THREE.Group();
    this.raycaster = new THREE.Raycaster();

    this._buildScene();
    this._wireInput();
    this._wireResize();

    this._loop();
  }

  setAutoRotate(enabled) {
    this.autoRotate = !!enabled;
    this._needsRender = true;
  }

  setTurn(turn) {
    this.turn = turn;
    if (!this.autoRotate) return;
    this.targetRotation = turn === "w" ? 0 : Math.PI;
    this._needsRender = true;
  }

  setSelectedSquare(idx) {
    this.selectedSquare = idx;
    if (idx === null) {
      this.selectRing.visible = false;
      return;
    }
    const p = squareToWorld(idx, this.THREE);
    this.selectRing.position.set(p.x, 0.11, p.z);
    this.selectRing.visible = true;
    this._needsRender = true;
  }

  setHighlights(squares) {
    this.highlightSquares = squares || [];
    for (let i = 0; i < this.highlightGroup.children.length; i++) {
      this.highlightGroup.children[i].visible = false;
    }
    for (let i = 0; i < this.highlightSquares.length; i++) {
      const idx = this.highlightSquares[i];
      const ring = this.highlightGroup.children[i];
      if (!ring) break;
      const p = squareToWorld(idx, this.THREE);
      ring.position.set(p.x, 0.105, p.z);
      ring.visible = true;
    }
    this._needsRender = true;
  }

  syncFromEngine(engine, immediate = false) {
    // Rebuild pieces from engine state
    for (const m of [...this.squareToPiece]) {
      if (!m) continue;
      this.pieceGroup.remove(m);
      if (m.material) m.material.dispose();
    }
    this.squareToPiece.fill(null);

    for (let i = 0; i < 64; i++) {
      const p = engine.board[i];
      if (!p) continue;
      const mesh = this._createPieceMesh(p.type, p.color);
      const pos = squareToWorld(i, this.THREE);
      mesh.position.copy(pos);
      mesh.userData.square = i;
      mesh.userData.type = p.type;
      mesh.userData.color = p.color;
      this.pieceGroup.add(mesh);
      this.squareToPiece[i] = mesh;
    }

    this.targetRotation = engine.turn() === "w" ? 0 : Math.PI;
    if (immediate) {
      this.boardGroup.rotation.y = this.targetRotation;
    }

    this._needsRender = true;
  }

  async animateMove(made, engine) {
    const from = made.from;
    const to = made.to;
    const movingMesh = this.squareToPiece[from];
    if (!movingMesh) {
      this.syncFromEngine(engine, true);
      return;
    }

    // Capture
    let capturedMesh = null;
    if (made.flags?.enPassant) {
      const dir = movingMesh.userData.color === "w" ? -8 : 8;
      const capSq = to + dir;
      capturedMesh = this.squareToPiece[capSq];
      this.squareToPiece[capSq] = null;
    } else if (this.squareToPiece[to]) {
      capturedMesh = this.squareToPiece[to];
      this.squareToPiece[to] = null;
    }

    // Update mapping early to allow hover to behave
    this.squareToPiece[from] = null;
    this.squareToPiece[to] = movingMesh;
    movingMesh.userData.square = to;

    const start = movingMesh.position.clone();
    const end = squareToWorld(to, this.THREE);
    const startT = performance.now();
    const dur = clamp(260 + start.distanceTo(end) * 70, 260, 520);

    const doCastle = made.flags?.castle;
    const rookAnim = doCastle ? this._castleRookAnim(made, engine) : null;

    // Promotion: swap geometry at end
    const promoteTo = made.flags?.promotion;

    return await new Promise((resolve) => {
      const tick = () => {
        const t = (performance.now() - startT) / dur;
        const tt = easeInOutCubic(clamp(t, 0, 1));
        movingMesh.position.lerpVectors(start, end, tt);
        movingMesh.position.y = PIECE_Y + Math.sin(tt * Math.PI) * 0.12;
        movingMesh.rotation.y = (1 - tt) * 0.06;

        if (capturedMesh) {
          const f = 1 - tt;
          capturedMesh.scale.setScalar(0.6 + f * 0.4);
          capturedMesh.position.y = PIECE_Y + (1 - f) * 0.45;
          capturedMesh.material.opacity = f;
          capturedMesh.material.transparent = true;
        }

        if (rookAnim) rookAnim(tt);

        this._needsRender = true;
        if (t < 1) {
          requestAnimationFrame(tick);
          return;
        }

        // finalize
        movingMesh.position.copy(end);
        movingMesh.position.y = PIECE_Y;
        movingMesh.rotation.y = 0;

        if (capturedMesh) {
          this.pieceGroup.remove(capturedMesh);
          if (capturedMesh.material) capturedMesh.material.dispose();
        }

        if (promoteTo) {
          movingMesh.geometry = this._getGeometry(promoteTo);
          movingMesh.userData.type = promoteTo;
        }

        // Ensure full sync for edge cases (castling rook / promotion mapping)
        this.syncFromEngine(engine, false);
        resolve();
      };
      requestAnimationFrame(tick);
    });
  }

  _castleRookAnim(made, engine) {
    // Determine rook from/to based on final engine state
    const color = engine.turn() === "w" ? "b" : "w"; // after move, engine.turn() already flipped
    const isWhite = color === "w";
    const rookFrom =
      made.flags.castle === "K" ? (isWhite ? idx("h1") : idx("h8")) : isWhite ? idx("a1") : idx("a8");
    const rookTo =
      made.flags.castle === "K" ? (isWhite ? idx("f1") : idx("f8")) : isWhite ? idx("d1") : idx("d8");

    const rookMesh = this.squareToPiece[rookFrom];
    if (!rookMesh) return null;
    this.squareToPiece[rookFrom] = null;
    this.squareToPiece[rookTo] = rookMesh;
    rookMesh.userData.square = rookTo;

    const start = rookMesh.position.clone();
    const end = squareToWorld(rookTo, this.THREE);
    return (tt) => {
      rookMesh.position.lerpVectors(start, end, easeInOutCubic(tt));
      rookMesh.position.y = PIECE_Y;
    };
  }

  _buildScene() {
    const THREE = this.THREE;
    const ambient = new THREE.AmbientLight(0x8aa6ff, 0.45);
    this.scene.add(ambient);

    const dir = new THREE.DirectionalLight(0xffffff, 1.0);
    dir.position.set(6, 10, -4);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.near = 2;
    dir.shadow.camera.far = 28;
    dir.shadow.camera.left = -8;
    dir.shadow.camera.right = 8;
    dir.shadow.camera.top = 8;
    dir.shadow.camera.bottom = -8;
    dir.shadow.bias = -0.0008;
    this.scene.add(dir);

    const rim = new THREE.DirectionalLight(0x6ce7ff, 0.35);
    rim.position.set(-8, 6, 8);
    this.scene.add(rim);

    // Subtle floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 80),
      new THREE.MeshStandardMaterial({ color: 0x05070d, roughness: 0.95, metalness: 0.0 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.35;
    floor.receiveShadow = true;
    this.scene.add(floor);

    this.scene.add(this.root);
    this.root.add(this.boardGroup);
    this.boardGroup.add(this.pieceGroup);
    this.boardGroup.add(this.highlightGroup);

    this._buildBoard();
    this._buildHighlights();

    // Subtle bloom-like fake: emissive rim platform
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(5.2, 5.4, 0.22, 64),
      new THREE.MeshStandardMaterial({
        color: 0x0b1020,
        emissive: new THREE.Color(0x0b1a2c),
        emissiveIntensity: 0.7,
        roughness: 0.6,
        metalness: 0.4,
      })
    );
    plate.position.y = -0.12;
    plate.receiveShadow = true;
    this.boardGroup.add(plate);
  }

  _buildBoard() {
    const THREE = this.THREE;
    const geom = new THREE.BoxGeometry(SQ, 0.12, SQ);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0.15,
      vertexColors: true,
    });
    const mesh = new THREE.InstancedMesh(geom, mat, 64);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    const dummy = new THREE.Object3D();
    const light = new THREE.Color("#cbd5ff");
    const dark = new THREE.Color("#1a2547");
    const border = new THREE.Color("#0c1224");

    for (let i = 0; i < 64; i++) {
      const file = i % 8;
      const rank = Math.floor(i / 8);
      dummy.position.set((file - 3.5) * SQ, 0, (rank - 3.5) * SQ);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const isLight = (file + rank) % 2 === 0;
      const c = isLight ? light.clone() : dark.clone();
      // subtle border vignette
      const dist = Math.max(Math.abs(file - 3.5), Math.abs(rank - 3.5)) / 3.5;
      c.lerp(border, dist * 0.35);
      mesh.setColorAt(i, c);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.userData.kind = "squares";
    this.squareMesh = mesh;
    this.boardGroup.add(mesh);
  }

  _buildHighlights() {
    const THREE = this.THREE;
    const ringGeo = new THREE.RingGeometry(0.18, 0.36, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x6ce7ff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const max = 32;
    for (let i = 0; i < max; i++) {
      const ring = new THREE.Mesh(ringGeo, ringMat.clone());
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      this.highlightGroup.add(ring);
    }

    const selectGeo = new THREE.RingGeometry(0.28, 0.52, 36);
    const selectMat = new THREE.MeshBasicMaterial({
      color: 0xa78bfa,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.selectRing = new THREE.Mesh(selectGeo, selectMat);
    this.selectRing.rotation.x = -Math.PI / 2;
    this.selectRing.visible = false;
    this.boardGroup.add(this.selectRing);
  }

  _createPieceMesh(type, color) {
    const THREE = this.THREE;
    const geom = this._getGeometry(type);
    const isWhite = color === "w";
    const mat = new THREE.MeshStandardMaterial({
      color: isWhite ? 0xe9f0ff : 0x0b1020,
      roughness: isWhite ? 0.25 : 0.38,
      metalness: isWhite ? 0.55 : 0.7,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0.85,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    return mesh;
  }

  _getGeometry(type) {
    if (this.geomCache.has(type)) return this.geomCache.get(type);
    const g = makePieceGeometry(type, this.THREE);
    this.geomCache.set(type, g);
    return g;
  }

  _wireInput() {
    const el = this.renderer.domElement;

    el.addEventListener("pointermove", (ev) => {
      const r = el.getBoundingClientRect();
      this.pointer.x = ((ev.clientX - r.left) / r.width) * 2 - 1;
      this.pointer.y = -(((ev.clientY - r.top) / r.height) * 2 - 1);
      this.pointerDirty = true;
    });

    el.addEventListener("pointerdown", (ev) => {
      // Let OrbitControls decide if it was a drag; we treat short clicks as selection.
      const startX = ev.clientX;
      const startY = ev.clientY;
      const startT = performance.now();

      const onUp = (up) => {
        window.removeEventListener("pointerup", onUp, true);
        const dt = performance.now() - startT;
        const dx = Math.abs(up.clientX - startX);
        const dy = Math.abs(up.clientY - startY);
        if (dt > 260 || dx + dy > 8) return;
        this._clickPick(up.clientX, up.clientY);
      };
      window.addEventListener("pointerup", onUp, true);
    });
  }

  _clickPick(clientX, clientY) {
    const el = this.renderer.domElement;
    const r = el.getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * 2 - 1;
    const y = -(((clientY - r.top) / r.height) * 2 - 1);
    this.raycaster.setFromCamera({ x, y }, this.camera);

    const hits = this.raycaster.intersectObjects([this.pieceGroup, this.squareMesh], true);
    if (!hits.length) return;
    const h = hits[0];
    const obj = h.object;

    if (obj.isMesh && obj.parent === this.pieceGroup) {
      const sq = obj.userData.square;
      this.dispatchEvent(new CustomEvent("piececlick", { detail: { square: sq } }));
      return;
    }

    if (obj.isInstancedMesh && obj.userData.kind === "squares" && typeof h.instanceId === "number") {
      this.dispatchEvent(new CustomEvent("squareclick", { detail: { square: h.instanceId } }));
    }
  }

  _wireResize() {
    const resize = () => {
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this._needsRender = true;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(this.container);
    window.addEventListener("orientationchange", resize);
  }

  _applyHover() {
    if (!this.pointerDirty) return;
    this.pointerDirty = false;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.pieceGroup.children, true);
    const hit = hits[0]?.object || null;

    if (this.hovered && this.hovered !== hit) {
      this._setEmissive(this.hovered, 0x000000);
      this.hovered = null;
      this.container.style.cursor = "default";
      this._needsRender = true;
    }
    if (hit && hit !== this.hovered) {
      this.hovered = hit;
      this._setEmissive(hit, 0x1b2b55);
      this.container.style.cursor = "pointer";
      this._needsRender = true;
    }
  }

  _setEmissive(obj, color) {
    const mesh = obj.isMesh ? obj : obj?.parent?.isMesh ? obj.parent : null;
    if (!mesh || !mesh.material) return;
    mesh.material.emissive = new this.THREE.Color(color);
  }

  _updateRotation(dt) {
    if (!this.autoRotate) return;
    const cur = this.boardGroup.rotation.y;
    let diff = this.targetRotation - cur;
    // wrap to shortest
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const accel = diff * 10.5;
    this.rotationVel += accel * dt;
    this.rotationVel *= Math.pow(0.05, dt);
    this.boardGroup.rotation.y = cur + this.rotationVel * dt;
    if (Math.abs(diff) < 0.001 && Math.abs(this.rotationVel) < 0.001) {
      this.boardGroup.rotation.y = this.targetRotation;
      this.rotationVel = 0;
    }
  }

  _loop() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this._lastT) / 1000);
    this._lastT = now;

    this.controls.update();
    this._applyHover();
    this._updateRotation(dt);

    if (this._needsRender) {
      this.renderer.render(this.scene, this.camera);
      this._needsRender = false;
    }

    this._raf = requestAnimationFrame(() => this._loop());
  }
}

function idx(coord) {
  const files = "abcdefgh";
  const ranks = "12345678";
  const f = files.indexOf(coord[0]);
  const r = ranks.indexOf(coord[1]);
  return r * 8 + f;
}
