/*
 * iptv-logo-copies.js - the logos found for the TV's own channels
 * (lib/iptv-logos), redrawn for where they are shown, and a playlist's that
 * fill a box (bare)
 *
 * They are colour pictures made for one background. White lettering stands on
 * nothing in some (STAR Channel) and inside a coloured box in others (MTV3),
 * so one filter over the whole picture loses one or the other. Which it is, is
 * told from what each white part touches. Strict ES5, as Home's page is.
 */
(function () {
  // As large as a logo is drawn in the lists, the guide and the tiles.
  var MAX_W = 160, MAX_H = 80;
  // A logo's place in the guide, 72 by 34.
  var SHAPE = 72 / 34;
  var WHITE = 1, BLACK = 2;

  function draw(img) {
    var k = Math.min(1, MAX_W / img.naturalWidth, MAX_H / img.naturalHeight);
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    var g = c.getContext('2d');
    g.drawImage(img, 0, 0, c.width, c.height);
    var data = g.getImageData(0, 0, c.width, c.height);
    return { canvas: c, g: g, data: data, px: data.data, w: c.width, h: c.height };
  }
  function done(d) {
    d.g.putImageData(d.data, 0, 0);
    return d.canvas.toDataURL('image/png');
  }
  function low(px, p) { return Math.min(px[p], px[p + 1], px[p + 2]); }
  function high(px, p) { return Math.max(px[p], px[p + 1], px[p + 2]); }
  function kindOf(px, p) {
    if (low(px, p) > 170) return WHITE;
    return high(px, p) < 90 ? BLACK : 0;
  }

  /*
   * The parts of a picture that are white, or black, each with whether it
   * stands on nothing (loose) or inside another colour. A part is loose where
   * its edge meets the see-through background more than a little: lettering
   * in a box can reach the box's own edge.
   */
  function parts(d) {
    var n = d.w * d.h, of = new Array(n), list = [], i;
    for (i = 0; i < n; i++) of[i] = -1;
    for (i = 0; i < n; i++) {
      if (of[i] !== -1 || d.px[i * 4 + 3] < 128) continue;
      var kind = kindOf(d.px, i * 4), part = { kind: kind, size: 0, clear: 0, edge: 0, touches: {} }, stack = [i], id = list.length;
      list.push(part);
      of[i] = id;
      while (stack.length) {
        var at = stack.pop(), x = at % d.w, y = (at - x) / d.w;
        part.size++;
        [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].forEach(function (q) {
          var j = q[1] * d.w + q[0], out = q[0] < 0 || q[1] < 0 || q[0] >= d.w || q[1] >= d.h;
          if (out || d.px[j * 4 + 3] < 128) { part.edge++; part.clear++; return; }
          if (of[j] === id) return;
          if (of[j] === -1 && kindOf(d.px, j * 4) === kind) { of[j] = id; stack.push(j); return; }
          part.edge++;
          if (of[j] !== -1) { part.touches[of[j]] = true; list[of[j]].touches[id] = true; }
        });
      }
    }
    list.forEach(function (p) { p.loose = p.clear > p.edge * 0.3; });
    return { of: of, list: list };
  }

  // For each pixel, whether it is in a part that is wanted or right beside one, where the edge is shaded.
  function near(d, found, wanted) {
    var out = new Array(d.w * d.h);
    for (var i = 0; i < out.length; i++) {
      if (found.of[i] === -1 || !wanted[found.of[i]]) continue;
      var x = i % d.w, y = (i - x) / d.w;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
        if (x + dx >= 0 && x + dx < d.w && y + dy >= 0 && y + dy < d.h) out[i + dy * d.w + dx] = true;
      }
    }
    return out;
  }
  function pick(found, test) {
    var out = {}, size = 0;
    found.list.forEach(function (p, id) { if (test(p)) { out[id] = true; size += p.size; } });
    return { ids: out, size: size };
  }

  // The share of the picture's edges that a copy in one colour still shows.
  function shown(was, d) {
    var all = 0, kept = 0;
    for (var i = 0; i < d.w * (d.h - 1) - 1; i++) {
      [1, d.w].forEach(function (step) {
        var a = i * 4, b = (i + step) * 4, diff = Math.abs(was[a + 3] - was[b + 3]);
        if (was[a + 3] > 128 && was[b + 3] > 128) for (var c = 0; c < 3; c++) diff = Math.max(diff, Math.abs(was[a + c] - was[b + c]));
        if (diff < 80) return;
        all++;
        if (Math.abs(d.px[a + 3] - d.px[b + 3]) > 40) kept++;
      });
    }
    return all ? kept / all : 1;
  }
  function clamp(v) { return Math.max(0, Math.min(1, v)); }

  /*
   * For one colour, which the page's filter gives it: white lettering inside a
   * colour is cut out of it, or black lettering where there is no white. So is
   * lettering of any colour inside white that stands on nothing. Null where
   * that would leave little but a box, as of yellow lettering in a blue one.
   */
  function one(img) {
    try {
      var d = draw(img), found = parts(d), was = new Uint8ClampedArray(d.px), all = 0, p;
      found.list.forEach(function (q) { all += q.size; });
      var white = pick(found, function (q) { return q.kind === WHITE && !q.loose; });
      var cutBlack = white.size < all * 0.02;
      var black = pick(found, function (q) { return q.kind === BLACK && !q.loose; });
      var cut = near(d, found, cutBlack ? black.ids : white.ids);
      var inWhite = near(d, found, pick(found, function (q) {
        return q.kind !== WHITE && !q.loose && Object.keys(q.touches).some(function (t) { return found.list[t].kind === WHITE && found.list[t].loose && found.list[t].size > q.size; });
      }).ids);
      for (var i = 0; i < cut.length; i++) {
        p = i * 4;
        if (inWhite[i]) d.px[p + 3] = Math.round(d.px[p + 3] * clamp((low(d.px, p) - 130) / 100));
        else if (!cut[i]) continue;
        else d.px[p + 3] = Math.round(d.px[p + 3] * (cutBlack ? clamp((high(d.px, p) - 50) / 100) : 1 - clamp((low(d.px, p) - 130) / 100)));
      }
      return shown(was, d) < 0.75 ? null : done(d);
    } catch (e) { return null; }
  }

  /*
   * In its own colours for a white tile or row: white standing on nothing is
   * turned dark, with black lettering in it turned white. Null where there is none,
   * unless a copy is wanted anyway (always).
   */
  function ink(img, always) {
    try {
      var d = draw(img), found = parts(d), all = 0;
      found.list.forEach(function (q) { all += q.size; });
      var white = pick(found, function (q) { return q.kind === WHITE && q.loose; });
      if (white.size < all * 0.03 && !always) return null;
      var turn = near(d, found, pick(found, function (q) {
        return (q.kind === WHITE && q.loose) || (!q.loose && q.kind === BLACK && Object.keys(q.touches).some(function (t) { return white.ids[t]; }));
      }).ids);
      for (var i = 0; i < turn.length; i++) {
        if (!turn[i]) continue;
        // Its colours stay as they are, shaded between so that the edges stay smooth.
        var grey = clamp((120 - (high(d.px, i * 4) - low(d.px, i * 4))) / 80);
        for (var p = i * 4; p < i * 4 + 3; p++) d.px[p] = Math.round(d.px[p] + (255 - 2 * d.px[p]) * grey);
      }
      return done(d);
    } catch (e) { return null; }
  }

  /*
   * A playlist's logo that fills its box, as radio stations' do, for one
   * colour: the box is taken away and what is drawn on it stays, cut to its
   * edges, so that it is as large as a logo on nothing. The box is what its
   * corners are, blended between them; where top and bottom differ, what
   * each row's ends are. Null for a photo or anything else without a clear
   * box: that keeps its colours.
   */
  function bare(img) {
    try {
      var w = Math.min(img.naturalWidth, 320), hh = Math.max(1, Math.round(w * img.naturalHeight / img.naturalWidth));
      if (w < 16 || hh < 16) return null;
      var c = document.createElement('canvas');
      c.width = w; c.height = hh;
      var g = c.getContext('2d');
      // See-through corners, as a round one's, count as white.
      g.fillStyle = '#fff';
      g.fillRect(0, 0, w, hh);
      g.drawImage(img, 0, 0, w, hh);
      var data = g.getImageData(0, 0, w, hh), px = data.data, edge = 3;
      var at = function (x, y) { var i = (y * w + x) * 4; return [px[i], px[i + 1], px[i + 2]]; };
      var far = function (a, b) { return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])); };
      var tl = at(edge, edge), tr = at(w - 1 - edge, edge), bl = at(edge, hh - 1 - edge), br = at(w - 1 - edge, hh - 1 - edge);
      var byRow = Math.max(far(tl, bl), far(tr, br)) > 60;
      var x, y, drawn = 0, between = 0, inside = 0, x0 = w, x1 = -1, y0 = hh, y1 = -1, alpha = [];
      for (y = 0; y < hh; y++) {
        var v = y / (hh - 1), l = byRow ? at(edge, y) : null, rt = byRow ? at(w - 1 - edge, y) : null;
        var gap = 0, begun = false;
        for (x = 0; x < w; x++) {
          var u = x / (w - 1), i = (y * w + x) * 4, off = 0;
          for (var k = 0; k < 3; k++) {
            var box = byRow ? l[k] * (1 - u) + rt[k] * u : (tl[k] * (1 - u) + tr[k] * u) * (1 - v) + (bl[k] * (1 - u) + br[k] * u) * v;
            off = Math.max(off, Math.abs(px[i + k] - box));
          }
          // Shaded between, so that the edges stay smooth. A picture's own rim is no part of it.
          var a = x < 2 || y < 2 || x > w - 3 || y > hh - 3 ? 0 : Math.max(0, Math.min(1, (off - 35) / 65));
          alpha.push(a);
          if (a > 0.9) { drawn++; inside += begun ? gap : 0; begun = true; gap = 0; }
          else if (a > 0.1) between++;
          else gap++;
          if (a > 0.5) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        }
      }
      // Filled nearly all over, as an oval badge, it needs lettering cut out of it to be read by.
      if (drawn < w * hh * 0.02 || between > w * hh * 0.2 || (drawn > w * hh * 0.35 && inside < drawn * 0.04)) return null;
      for (var p = 0; p < alpha.length; p++) px[p * 4 + 3] = Math.round(255 * alpha[p]);
      g.putImageData(data, 0, 0);
      var cw = x1 - x0 + 1, ch = y1 - y0 + 1, fit = Math.min(1, MAX_W / cw), out = document.createElement('canvas');
      out.width = Math.max(1, Math.round(cw * fit)); out.height = Math.max(1, Math.round(ch * fit));
      out.getContext('2d').drawImage(c, x0, y0, cw, ch, 0, 0, out.width, out.height);
      return { one: out.toDataURL('image/png'), own: closer(img, x0 / w, y0 / hh, cw / w, ch / hh) };
    } catch (e) { return null; }
  }
  /*
   * In its own colours: the box is kept, but only as much of it as fits the
   * lettering (x, y, wide and high, as shares of the picture) in the lists'
   * wide place for a logo.
   */
  function closer(img, x, y, wide, high) {
    var iw = img.naturalWidth, ih = img.naturalHeight, edge = 0.06 * iw;
    var cw = Math.min(iw, wide * iw + 2 * edge), ch = Math.min(ih, high * ih + 2 * edge);
    if (cw < ch * SHAPE) cw = Math.min(iw, ch * SHAPE);
    else ch = Math.min(ih, cw / SHAPE);
    var x0 = Math.max(0, Math.min(iw - cw, (x + wide / 2) * iw - cw / 2));
    var y0 = Math.max(0, Math.min(ih - ch, (y + high / 2) * ih - ch / 2));
    var c = document.createElement('canvas'), fit = Math.min(1, MAX_W / cw, MAX_H / ch);
    c.width = Math.max(1, Math.round(cw * fit)); c.height = Math.max(1, Math.round(ch * fit));
    c.getContext('2d').drawImage(img, x0, y0, cw, ch, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  }

  var api = { one: one, ink: ink, bare: bare };
  if (typeof window !== 'undefined') /** @type {any} */ (window).TVWebLogoCopies = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
