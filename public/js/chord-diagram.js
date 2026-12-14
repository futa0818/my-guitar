/* ==============================
   My Guitar - コード図（SVG・横向き／左90度回転）
   positions: 6弦→1弦の順。-1=ミュート, 0=開放, 1以上=フレット番号
   fingers  : 6弦→1弦の順。0=指番号なし, 1〜4=指番号
============================== */

(function (global) {
  "use strict";

  const STRING_COUNT = 6;
  const FRET_COUNT = 5;

  const X0 = 26;         // ナット（指板左端）のx座標
  const FRET_GAP = 13;   // フレットの間隔（横方向）
  const Y0 = 24;         // 1弦（上端）のy座標
  const STRING_GAP = 10; // 弦の間隔（縦方向）

  function svgEl(name, attrs) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attrs || {}).forEach(([key, value]) => {
      el.setAttribute(key, value);
    });
    return el;
  }

  // 配列でもJSON文字列でも、長さ6の数値配列にそろえる
  function parseSix(value, fallback) {
    let array = value;

    if (typeof value === "string") {
      try {
        array = JSON.parse(value);
      } catch {
        array = null;
      }
    }

    if (!Array.isArray(array) || array.length !== STRING_COUNT) {
      return new Array(STRING_COUNT).fill(fallback);
    }

    return array.map(n => (Number.isInteger(n) ? n : fallback));
  }

  // DBの1行（chord_shapes）または画面用オブジェクトを正規化する
  function normalizeShape(row) {
    const baseFret = Number(row.base_fret);
    const chordName = String(row.chord_name || "");
    const displayName = String(row.display_name || row.label || chordName);

    return {
      chord_name: chordName,
      display_name: displayName,
      slot_key: typeof row.slot_key === "string" ? row.slot_key : "",
      base_fret: Number.isInteger(baseFret) && baseFret >= 1 ? baseFret : 1,
      positions: parseSix(row.positions, -1),
      fingers: parseSix(row.fingers, 0)
    };
  }

  // コード図を作って返す（反時計回り90度回転：上が1弦・下が6弦、左がナット）
  function render(shape) {
    const labelText = shape.display_name || shape.chord_name || "";
    const wrapper = document.createElement("div");
    wrapper.className = "chord-diagram";

    const svg = svgEl("svg", {
      viewBox: "0 0 105 92",
      role: "img",
      "aria-label": `${labelText} のコード図`
    });

    const gridRight = X0 + FRET_GAP * FRET_COUNT;
    const gridBottom = Y0 + STRING_GAP * (STRING_COUNT - 1);

    // コード名（上部中央に正立表示）
    const title = svgEl("text", {
      x: (X0 + gridRight) / 2,
      y: 13,
      "text-anchor": "middle",
      class: "cd-title"
    });
    title.textContent = labelText;
    svg.appendChild(title);

    // フレット線（縦線：1フレット左端は開始位置が1のときナット）
    for (let r = 0; r <= FRET_COUNT; r++) {
      const isNut = r === 0 && shape.base_fret === 1;
      svg.appendChild(svgEl("line", {
        x1: X0 + r * FRET_GAP,
        x2: X0 + r * FRET_GAP,
        y1: Y0,
        y2: gridBottom,
        class: isNut ? "cd-line cd-nut" : "cd-line"
      }));
    }

    // 弦（横線：s=0が6弦→一番下、s=5が1弦→一番上）
    for (let s = 0; s < STRING_COUNT; s++) {
      const y = gridBottom - s * STRING_GAP;
      svg.appendChild(svgEl("line", {
        x1: X0,
        x2: gridRight,
        y1: y,
        y2: y,
        class: "cd-line"
      }));
    }

    // 開始フレット番号（指板の下側・1フレット目の下に表示）
    if (shape.base_fret > 1) {
      const baseLabel = svgEl("text", {
        x: X0 + FRET_GAP / 2,
        y: gridBottom + 12,
        "text-anchor": "middle",
        class: "cd-base"
      });
      baseLabel.textContent = `${shape.base_fret}fr`;
      svg.appendChild(baseLabel);
    }

    // ×・○・押さえる位置
    shape.positions.forEach((position, s) => {
      const y = gridBottom - s * STRING_GAP;

      if (position === -1) {
        const mark = svgEl("text", {
          x: 15,
          y: y + 3.5,
          "text-anchor": "middle",
          class: "cd-mark"
        });
        mark.textContent = "×";
        svg.appendChild(mark);
        return;
      }

      if (position === 0) {
        svg.appendChild(svgEl("circle", {
          cx: 15,
          cy: y,
          r: 3.2,
          class: "cd-open"
        }));
        return;
      }

      const row = position - shape.base_fret;
      if (row < 0 || row >= FRET_COUNT) return; // 表示範囲外

      const cx = X0 + row * FRET_GAP + FRET_GAP / 2;

      svg.appendChild(svgEl("circle", {
        cx,
        cy: y,
        r: 4.6,
        class: "cd-dot"
      }));

      const finger = shape.fingers[s];
      if (finger > 0) {
        const text = svgEl("text", {
          x: cx,
          y: y + 2.8,
          "text-anchor": "middle",
          class: "cd-finger"
        });
        text.textContent = String(finger);
        svg.appendChild(text);
      }
    });

    wrapper.appendChild(svg);
    return wrapper;
  }

  global.ChordDiagram = {
    STRING_COUNT,
    FRET_COUNT,
    normalizeShape,
    render
  };
})(window);