/* ==============================
   My Guitar - コード図（SVG）
   positions: 6弦→1弦の順。-1=ミュート, 0=開放, 1以上=フレット番号
   fingers  : 6弦→1弦の順。0=指番号なし, 1〜4=指番号
============================== */

(function (global) {
  "use strict";

  const STRING_COUNT = 6;
  const FRET_COUNT = 5;

  const X0 = 20;         // 6弦のx座標
  const STRING_GAP = 10; // 弦の間隔
  const Y0 = 32;         // 指板の上端
  const FRET_GAP = 12;   // フレットの間隔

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

  // DBの1行（chord_shapes）を画面用の形にする
  function normalizeShape(row) {
    const baseFret = Number(row.base_fret);

    return {
      chord_name: row.chord_name,
      base_fret: Number.isInteger(baseFret) && baseFret >= 1 ? baseFret : 1,
      positions: parseSix(row.positions, -1),
      fingers: parseSix(row.fingers, 0)
    };
  }

  // コード図を作って返す
  function render(shape) {
    const wrapper = document.createElement("div");
    wrapper.className = "chord-diagram";

    const svg = svgEl("svg", {
      viewBox: "0 0 90 100",
      role: "img",
      "aria-label": `${shape.chord_name} のコード図`
    });

    const gridRight = X0 + STRING_GAP * (STRING_COUNT - 1);
    const gridBottom = Y0 + FRET_GAP * FRET_COUNT;

    // コード名
    const title = svgEl("text", {
      x: (X0 + gridRight) / 2,
      y: 12,
      "text-anchor": "middle",
      class: "cd-title"
    });
    title.textContent = shape.chord_name;
    svg.appendChild(title);

    // フレット線（1フレットの上線は、開始位置が1のときナット）
    for (let r = 0; r <= FRET_COUNT; r++) {
      const isNut = r === 0 && shape.base_fret === 1;
      svg.appendChild(svgEl("line", {
        x1: X0,
        x2: gridRight,
        y1: Y0 + r * FRET_GAP,
        y2: Y0 + r * FRET_GAP,
        class: isNut ? "cd-line cd-nut" : "cd-line"
      }));
    }

    // 弦
    for (let s = 0; s < STRING_COUNT; s++) {
      svg.appendChild(svgEl("line", {
        x1: X0 + s * STRING_GAP,
        x2: X0 + s * STRING_GAP,
        y1: Y0,
        y2: gridBottom,
        class: "cd-line"
      }));
    }

    // 開始フレット番号
    if (shape.base_fret > 1) {
      const label = svgEl("text", {
        x: gridRight + 5,
        y: Y0 + FRET_GAP / 2 + 3,
        class: "cd-base"
      });
      label.textContent = `${shape.base_fret}fr`;
      svg.appendChild(label);
    }

    // ×・○・押さえる位置
    shape.positions.forEach((position, s) => {
      const x = X0 + s * STRING_GAP;

      if (position === -1) {
        const mark = svgEl("text", {
          x,
          y: 27,
          "text-anchor": "middle",
          class: "cd-mark"
        });
        mark.textContent = "×";
        svg.appendChild(mark);
        return;
      }

      if (position === 0) {
        svg.appendChild(svgEl("circle", {
          cx: x,
          cy: 24,
          r: 3.2,
          class: "cd-open"
        }));
        return;
      }

      const row = position - shape.base_fret;
      if (row < 0 || row >= FRET_COUNT) return; // 表示範囲外

      const cy = Y0 + row * FRET_GAP + FRET_GAP / 2;

      svg.appendChild(svgEl("circle", {
        cx: x,
        cy,
        r: 4.6,
        class: "cd-dot"
      }));

      const finger = shape.fingers[s];
      if (finger > 0) {
        const text = svgEl("text", {
          x,
          y: cy + 2.8,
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