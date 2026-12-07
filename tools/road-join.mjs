// 도로선 이어 붙이기 — OSM 길(way)은 교차로마다 끊겨 있어 점 2개짜리 조각이 수만 개가 된다.
// 끝점이 맞닿는 같은 종류(m·t·p) 조각을 한 줄로 이어 붙인다. 갈림길(세 갈래 이상)에서는 멈춘다.
// lines: [[cls, [[lon, lat], ...]], ...] → 같은 모양, 줄 수만 줄어든다.
export function joinLines(lines) {
  const out = [];
  for (const c of ["p", "t", "m"]) {
    const ls = lines.filter(l => l[0] === c).map(l => l[1]);
    const key = q => q[0] + "," + q[1], ends = new Map(), used = new Uint8Array(ls.length);
    ls.forEach((l, i) => [key(l[0]), key(l[l.length - 1])].forEach(k => { const a = ends.get(k); a ? a.push(i) : ends.set(k, [i]); }));
    // 끝점 k에서 이어 갈 조각: 그 점에 닿는 조각이 둘뿐이고 다른 하나가 아직 안 쓰였을 때
    const next = (k, self) => { const a = ends.get(k) || []; if (a.length !== 2) return -1; const j = a[0] === self ? a[1] : a[0]; return j === self || used[j] ? -1 : j; };
    ls.forEach((l, i) => {
      if (used[i]) return; used[i] = 1;
      let line = l.slice();
      for (const fwd of [true, false]) {
        let cur = i;
        for (;;) {
          const k = key(fwd ? line[line.length - 1] : line[0]), j = next(k, cur);
          if (j < 0) break;
          used[j] = 1; cur = j;
          let seg = ls[j]; if (key(fwd ? seg[0] : seg[seg.length - 1]) !== k) seg = seg.slice().reverse();
          line = fwd ? line.concat(seg.slice(1)) : seg.slice(0, -1).concat(line);
        }
      }
      out.push([c, line]);
    });
  }
  return out;
}

// 선 단순화 (Douglas–Peucker). tol은 도(°) 단위
export function simplify(pts, tol) {
  if (pts.length < 3) return pts; const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
  while (st.length) { const [a, b] = st.pop(); let md = 0, mi = -1; const [x1, y1] = pts[a], [x2, y2] = pts[b], dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) { const [x, y] = pts[i]; let t = L ? ((x - x1) * dx + (y - y1) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); const ex = x1 + t * dx - x, ey = y1 + t * dy - y, d = ex * ex + ey * ey; if (d > md) { md = d; mi = i; } }
    if (md > tol * tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
  return pts.filter((_, i) => keep[i]);
}
