/* ==============================
   My Guitar - コードの押さえ方の初期値
   ChordLibrary.lookup("C7sus4") → { chord_name, base_fret, positions, fingers } か null

   positions: 6弦→1弦の順。-1=ミュート, 0=開放, 1以上=フレット番号（絶対位置）
   fingers  : 6弦→1弦の順。0=指番号なし, 1〜4=指番号

   1. よく使うコードは、開放弦を使う定番の押さえ方（OPEN_SHAPES）
   2. それ以外は、バレーコードの型（E型・A型）を根音の位置にずらして作る
   3. どちらにもなければ null（編集画面で手入力してもらう）
============================== */

(function (global) {
  "use strict";

  // 開放弦を使う定番の押さえ方
  const OPEN_SHAPES = {
    "C":      [[-1, 3, 2, 0, 1, 0], [0, 3, 2, 0, 1, 0]],
    "D":      [[-1, -1, 0, 2, 3, 2], [0, 0, 0, 1, 3, 2]],
    "E":      [[0, 2, 2, 1, 0, 0], [0, 2, 3, 1, 0, 0]],
    "F":      [[1, 3, 3, 2, 1, 1], [1, 3, 4, 2, 1, 1]],
    "G":      [[3, 2, 0, 0, 0, 3], [2, 1, 0, 0, 0, 3]],
    "A":      [[-1, 0, 2, 2, 2, 0], [0, 0, 1, 2, 3, 0]],
    "B":      [[-1, 2, 4, 4, 4, 2], [0, 1, 2, 3, 4, 1]],

    "Am":     [[-1, 0, 2, 2, 1, 0], [0, 0, 2, 3, 1, 0]],
    "Bm":     [[-1, 2, 4, 4, 3, 2], [0, 1, 3, 4, 2, 1]],
    "Dm":     [[-1, -1, 0, 2, 3, 1], [0, 0, 0, 2, 3, 1]],
    "Em":     [[0, 2, 2, 0, 0, 0], [0, 2, 3, 0, 0, 0]],
    "Fm":     [[1, 3, 3, 1, 1, 1], [1, 3, 4, 1, 1, 1]],

    "C7":     [[-1, 3, 2, 3, 1, 0], [0, 3, 2, 4, 1, 0]],
    "D7":     [[-1, -1, 0, 2, 1, 2], [0, 0, 0, 2, 1, 3]],
    "E7":     [[0, 2, 0, 1, 0, 0], [0, 2, 0, 1, 0, 0]],
    "G7":     [[3, 2, 0, 0, 0, 1], [3, 2, 0, 0, 0, 1]],
    "A7":     [[-1, 0, 2, 0, 2, 0], [0, 0, 2, 0, 3, 0]],
    "B7":     [[-1, 2, 1, 2, 0, 2], [0, 2, 1, 3, 0, 4]],

    "Am7":    [[-1, 0, 2, 0, 1, 0], [0, 0, 2, 0, 1, 0]],
    "Dm7":    [[-1, -1, 0, 2, 1, 1], [0, 0, 0, 2, 1, 1]],
    "Em7":    [[0, 2, 0, 0, 0, 0], [0, 2, 0, 0, 0, 0]],

    "Cmaj7":  [[-1, 3, 2, 0, 0, 0], [0, 3, 2, 0, 0, 0]],
    "Dmaj7":  [[-1, -1, 0, 2, 2, 2], [0, 0, 0, 1, 1, 1]],
    "Fmaj7":  [[-1, -1, 3, 2, 1, 0], [0, 0, 3, 2, 1, 0]],
    "Gmaj7":  [[3, 2, 0, 0, 0, 2], [3, 2, 0, 0, 0, 1]],
    "Amaj7":  [[-1, 0, 2, 1, 2, 0], [0, 0, 2, 1, 3, 0]],

    "Asus2":  [[-1, 0, 2, 2, 0, 0], [0, 0, 1, 2, 0, 0]],
    "Dsus2":  [[-1, -1, 0, 2, 3, 0], [0, 0, 0, 1, 2, 0]],
    "Asus4":  [[-1, 0, 2, 2, 3, 0], [0, 0, 1, 2, 3, 0]],
    "Dsus4":  [[-1, -1, 0, 2, 3, 3], [0, 0, 0, 1, 2, 3]],
    "Esus4":  [[0, 2, 2, 2, 0, 0], [0, 2, 3, 4, 0, 0]],
    "Gsus4":  [[3, 3, 0, 0, 1, 3], [2, 3, 0, 0, 1, 4]],

    "Cadd9":  [[-1, 3, 2, 0, 3, 0], [0, 2, 1, 0, 3, 0]],

    // 分数コード（ベース音が違う定番のもの）
    "C/G":    [[3, 3, 2, 0, 1, 0], [3, 4, 2, 0, 1, 0]],
    "D/F#":   [[2, 0, 0, 2, 3, 2], [1, 0, 0, 2, 4, 3]],
    "G/B":    [[-1, 2, 0, 0, 0, 3], [0, 1, 0, 0, 0, 2]],
    "Am/G":   [[3, 0, 2, 2, 1, 0], [4, 0, 2, 3, 1, 0]]
  };

  // バレーコードの型。offsets は根音のフレットからの差（-1=ミュート）
  // E型 = 6弦が根音、A型 = 5弦が根音（6弦は弾かない）
  const E_SHAPES = {
    "":      [[0, 2, 2, 1, 0, 0], [1, 3, 4, 2, 1, 1]],
    "m":     [[0, 2, 2, 0, 0, 0], [1, 3, 4, 1, 1, 1]],
    "7":     [[0, 2, 0, 1, 0, 0], [1, 3, 1, 2, 1, 1]],
    "m7":    [[0, 2, 0, 0, 0, 0], [1, 3, 1, 1, 1, 1]],
    "maj7":  [[0, 2, 1, 1, 0, 0], [1, 4, 2, 3, 1, 1]],
    "sus4":  [[0, 2, 2, 2, 0, 0], [1, 2, 3, 4, 1, 1]],
    "7sus4": [[0, 2, 0, 2, 0, 0], [1, 3, 1, 4, 1, 1]]
  };

  const A_SHAPES = {
    "":      [[-1, 0, 2, 2, 2, 0], [0, 1, 2, 3, 4, 1]],
    "m":     [[-1, 0, 2, 2, 1, 0], [0, 1, 3, 4, 2, 1]],
    "7":     [[-1, 0, 2, 0, 2, 0], [0, 1, 3, 1, 4, 1]],
    "m7":    [[-1, 0, 2, 0, 1, 0], [0, 1, 3, 1, 2, 1]],
    "maj7":  [[-1, 0, 2, 1, 2, 0], [0, 1, 3, 2, 4, 1]],
    "sus4":  [[-1, 0, 2, 2, 3, 0], [0, 1, 2, 3, 4, 1]],
    "sus2":  [[-1, 0, 2, 2, 0, 0], [0, 1, 3, 4, 1, 1]],
    "7sus4": [[-1, 0, 2, 0, 3, 0], [0, 1, 3, 1, 4, 1]],
    "add9":  [[-1, 0, 2, 4, 2, 0], [0, 1, 2, 4, 3, 1]]
  };

  const SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  // 表記ゆれを1つにそろえる（min→m, sus→sus4, M7→maj7）
  const QUALITY_ALIASES = { min: "m", sus: "sus4", M7: "maj7", "△7": "maj7" };

  // "c#m7" → { root: 1, rootName: "C#", quality: "m7" }（解析できなければ null）
  function parseChordName(name) {
    const match = /^([A-Ga-g])(#|b)?([^/]*)$/.exec(String(name).trim());
    if (!match) return null;

    const letter = match[1].toUpperCase();
    const accidental = match[2] || "";
    let semitone = SEMITONES[letter];
    if (accidental === "#") semitone += 1;
    if (accidental === "b") semitone -= 1;

    const quality = QUALITY_ALIASES[match[3]] ?? match[3];

    return {
      root: (semitone + 12) % 12,
      rootName: letter + accidental,
      quality
    };
  }

  // 開始フレットを決める（5フレット以内に収まるなら1、そうでなければ一番低い押さえ位置）
  function decideBaseFret(positions) {
    const fretted = positions.filter(p => p > 0);
    if (fretted.length === 0) return 1;
    return Math.max(...fretted) <= 5 ? 1 : Math.min(...fretted);
  }

  function build(chordName, positions, fingers) {
    return {
      chord_name: chordName,
      base_fret: decideBaseFret(positions),
      positions: [...positions],
      fingers: [...fingers]
    };
  }

  // 型を根音のフレットぶんずらす
  function slide(offsets, fingers, rootFret) {
    return [
      offsets.map(offset => (offset < 0 ? -1 : offset + rootFret)),
      fingers
    ];
  }

  function get(chordName) {
    const parsed = parseChordName(chordName);

    // 分数コードは、登録してある定番だけ
    if (String(chordName).includes("/")) {
      const key = String(chordName).trim().replace(/^[a-g]/, c => c.toUpperCase());
      const slash = OPEN_SHAPES[key];
      return slash ? build(chordName, slash[0], slash[1]) : null;
    }

    if (!parsed) return null;

    // 1. 開放弦の定番
    const openKey = parsed.rootName + parsed.quality;
    if (OPEN_SHAPES[openKey]) {
      const [positions, fingers] = OPEN_SHAPES[openKey];
      return build(chordName, positions, fingers);
    }

    // 2. バレーコード（E型・A型のうち、低いフレットで押さえられる方）
    const candidates = [];

    if (E_SHAPES[parsed.quality]) {
      const rootFret = (parsed.root - SEMITONES.E + 12) % 12 || 12;
      candidates.push({ rootFret, shape: E_SHAPES[parsed.quality] });
    }

    if (A_SHAPES[parsed.quality]) {
      const rootFret = (parsed.root - SEMITONES.A + 12) % 12 || 12;
      candidates.push({ rootFret, shape: A_SHAPES[parsed.quality] });
    }

    if (candidates.length === 0) return null;

    candidates.sort((a, b) => a.rootFret - b.rootFret);
    const { rootFret, shape } = candidates[0];
    const [positions, fingers] = slide(shape[0], shape[1], rootFret);

    return build(chordName, positions, fingers);
  }

  // editor.js からは lookup(name) で呼ぶ（get は同じもの）
  global.ChordLibrary = { lookup: get, get };
})(window);