/*
 * lib/iptv-logos.js - logos for the TV's own channels that LG has none for
 *
 * LG's channel list names a logo for some satellite and aerial channels and,
 * on an OLED webOS 4.4.3 on Finnish cable, for none of 32. With the owner's
 * switch on, those without one are looked up by name in tv-logo/tv-logos, a
 * public collection on GitHub with a folder for each country: the TV's
 * country's, then the folders its channels are shared with. Only names that
 * match whole are taken, so a channel is left with its name rather than
 * given another's logo.
 *
 * The owner can give an address of their own (base), asked first: a folder on
 * the web, or a GitHub repository or gist. It is asked for each channel's file
 * by name, not for a list, so any server will do, and a secret gist needs no
 * login.
 *
 * None are packaged: the logos are the broadcasters' trademarks, and each TV
 * fetches the few it shows. What was found is kept, so a folder is listed
 * again only for a name not looked up in the last RETRY_MS.
 *
 * Strict ES5: runs on node 0.12.
 */
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');
var parse = require('./iptv-parse');
var allocBuffer = require('./util').allocBuffer;

var LIST_URL = 'https://api.github.com/repos/tv-logo/tv-logos/git/trees/main:countries/';
var FILE_URL = 'https://raw.githubusercontent.com/tv-logo/tv-logos/main/countries/';
var SHARED = 'international';
var NORDIC = ['nordic/sweden', 'nordic/denmark', 'nordic/norway', 'nordic/finland'];
// The collection's folder for each country, by the TV's two-letter code.
var FOLDERS = {
  al: 'albania', ar: 'argentina', au: 'australia', at: 'austria', az: 'azerbaijan', be: 'belgium', br: 'brazil', bg: 'bulgaria', ca: 'canada',
  cl: 'chile', cr: 'costa-rica', hr: 'croatia', cz: 'czech-republic', dk: 'nordic/denmark', fi: 'nordic/finland', fr: 'france', de: 'germany',
  gr: 'greece', hk: 'hong-kong', hu: 'hungary', is: 'nordic/iceland', 'in': 'india', id: 'indonesia', ie: 'ireland', il: 'israel', it: 'italy',
  lb: 'lebanon', lt: 'lithuania', lu: 'luxembourg', my: 'malaysia', mt: 'malta', mx: 'mexico', nl: 'netherlands', nz: 'new-zealand',
  no: 'nordic/norway', ph: 'philippines', pl: 'poland', pt: 'portugal', ro: 'romania', ru: 'russia', rs: 'serbia', sg: 'singapore',
  sk: 'slovakia', si: 'slovenia', za: 'south-africa', es: 'spain', se: 'nordic/sweden', ch: 'switzerland', tr: 'turkey', ua: 'ukraine',
  ae: 'united-arab-emirates', gb: 'united-kingdom', us: 'united-states'
};
// Whose channels are received here too.
var NEIGHBOURS = { ie: ['united-kingdom'], at: ['germany'], ch: ['germany', 'france', 'italy'], be: ['netherlands', 'france'], lu: ['germany', 'france'],
  fi: NORDIC, se: NORDIC, dk: NORDIC, no: NORDIC, is: NORDIC };

// Logos the collection has under another name or in another country's folder than the channel's, by its plain name.
var ELSEWHERE = {
  fi: { eveo: 'nordic/finland/tapahtuma-tv-eveo-fi.png', viaplaytv: 'netherlands/viaplay-tv-hz-nl.png' }
};

var RETRY_MS = 30 * 24 * 3600000;
// The owner's own address is asked sooner for what it lacked.
var OWN_RETRY_MS = 7 * 24 * 3600000;
// After a failure, such as the TV being offline.
var FAILED_MS = 3600000;
var GAP_MS = 250;
var MAX_BYTES = 256 * 1024;
var MAX_LOGOS = 1000;
var FILE_RE = /^[a-z0-9][a-z0-9.+-]*\.png$/;

var dir = '';
var on = false;
// The owner's own address, as base gives it, or ''.
var source = '';
var state = { country: '', source: '', names: {} };
/** @type {any} */
var getJson = null;
/** @type {any} */
var fetchFile = null;
/** @type {any} */
var lunaFn = null;
/** @type {function(): number} */
var nowMs = Date.now;
/** @type {function(): void} */
var changedFn = function () {};
var gapMs = GAP_MS;
var busy = false, again = null, failedAt = 0, failed = '';
// Turned off or on again: a run under way from before stops at its next step.
var turn = 0;

/**
 * @param {{ dir: string, luna: any, getJson: any, fetchFile: any, nowMs?: function(): number, onChange?: function(): void, gapMs?: number }} opts
 */
function init(opts) {
  dir = opts.dir;
  lunaFn = opts.luna;
  getJson = opts.getJson;
  fetchFile = opts.fetchFile;
  if (opts.nowMs) nowMs = opts.nowMs;
  if (opts.onChange) changedFn = opts.onChange;
  if (typeof opts.gapMs === 'number') gapMs = opts.gapMs;
}

function stateFile() { return path.join(dir, 'names.json'); }

/**
 * @param {boolean} isOn
 * @param {string=} address
 */
function load(isOn, address) {
  turn++;
  on = isOn;
  source = address || '';
  busy = false;
  again = null;
  failedAt = 0;
  failed = '';
  plains = {};
  state = { country: '', source: '', names: {} };
  if (!on) return;
  try {
    var d = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    if (d && d.names && typeof d.names === 'object') state = { country: String(d.country || ''), source: String(d.source || ''), names: d.names };
  } catch (e) {}
}

function save() {
  try {
    fs.writeFileSync(stateFile() + '.tmp', JSON.stringify(state));
    fs.renameSync(stateFile() + '.tmp', stateFile());
  } catch (e) { console.error('iptv: could not save the channel logos: ' + e.message); }
}

/*
 * A name as compared: "Yle Teema & Fem HD" and "yle-teema-fem" are one, and
 * so are "MTV3 HD" and "mtv3". '' for a name with no Latin letters or digits.
 */
function plain(name) { return words(name).replace(/-/g, ''); }

// The same with a hyphen between words, as a file in the owner's own address is named: "yle-teema-fem".
function words(name) {
  return parse.bareName(name).replace(/\+/g, ' plus ').replace(/&/g, ' ').replace(/\band\b/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/*
 * The folder an address typed by the owner stands for, ending in "/", or ''.
 * GitHub's pages for a repository, a folder in one and a gist become the
 * address of their files, at the newest version.
 */
function base(address) {
  var u = String(address || '').replace(/^\s+|\s+$/g, '').replace(/[?#].*$/, '');
  if (!/^https?:\/\/[^\s\/]+/i.test(u) || /\s/.test(u) || u.length > 1000) return '';
  u = u.replace(/\/[^\/]+\.png$/i, '/');
  var m = /^https?:\/\/gist\.github(?:usercontent)?\.com\/([^\/]+)\/([0-9a-f]{20,})(?:\/|$)/i.exec(u);
  if (m) return 'https://gist.githubusercontent.com/' + m[1] + '/' + m[2] + '/raw/';
  m = /^https?:\/\/(?:www\.)?github\.com\/([^\/]+)\/([^\/]+?)(?:\.git)?(?:\/(?:tree|blob)\/(.+?))?\/*$/i.exec(u);
  if (m) return 'https://raw.githubusercontent.com/' + m[1] + '/' + m[2] + '/' + (m[3] || 'HEAD') + '/';
  return u.replace(/\/*$/, '/');
}
function isOwn(e) { return !!e && /^https?:/.test(e.logo || ''); }

// The collection's files end in their country: "mtv3-fi.png".
function plainFile(file) { return plain(file.replace(/\.png$/, '').replace(/-[a-z]+$/, '').replace(/-/g, ' ')); }

// Kept, as every channel is asked after each time the lineup is put together.
var plains = {};
function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

function entry(name) {
  var k = own(plains, name) ? plains[name] : (plains[name] = plain(name));
  return k && own(state.names, k) ? state.names[k] : null;
}

function fileOf(logo) { return path.join(dir, crypto.createHash('sha1').update(logo).digest('hex').slice(0, 16) + '.png'); }

// The logo fetched for a channel of this name, or null.
function find(name) {
  var e = on ? entry(name) : null;
  return e && e.logo ? fileOf(e.logo) : null;
}

// Part of the logo's address on the pages, which keep how each is drawn by its address: the owner may change the picture behind it.
function version(name) {
  var e = on ? entry(name) : null;
  return (e && e.v) || '';
}

// How many of these are the owner's own.
function ownCount(names) { return !on ? 0 : names.filter(function (n) { return isOwn(entry(n)); }).length; }

function foldersFor(country) {
  var out = FOLDERS[country] ? [FOLDERS[country]] : [];
  return out.concat(NEIGHBOURS[country] || [], SHARED).filter(function (f, i, all) { return all.indexOf(f) === i; });
}

function readCountry(cb) {
  if (!lunaFn) return cb('');
  lunaFn('com.webos.settingsservice/getSystemSettings', { category: 'option', keys: ['smartServiceCountryCode2'] }, function (r) {
    var cc = String((r && r.settings && r.settings.smartServiceCountryCode2) || '').toLowerCase();
    cb(/^[a-z]{2}$/.test(cc) ? cc : '');
  });
}

// The folder's logos by plain name. The first of a name stands: "x-fi.png" sorts before "x-hd-fi.png".
function listed(doc, folder) {
  var out = {};
  (doc && Object.prototype.toString.call(doc.tree) === '[object Array]' ? doc.tree : []).forEach(function (f) {
    if (!f || f.type !== 'blob' || typeof f.path !== 'string' || !FILE_RE.test(f.path) || f.size > MAX_BYTES) return;
    var k = plainFile(f.path);
    if (k && !own(out, k)) out[k] = folder + '/' + f.path;
  });
  return out;
}

function isPng(file) {
  var fd = null, ok = false;
  try {
    fd = fs.openSync(file, 'r');
    var head = allocBuffer(8);
    ok = fs.readSync(fd, head, 0, 8, 0) === 8 && head.toString('hex') === '89504e470d0a1a0a';
  } catch (e) {}
  if (fd !== null) fs.closeSync(fd);
  return ok;
}

/*
 * Looks up the names not known yet, one request at a time: at the owner's own
 * address first, then in the collection. Asked at each reading of the TV's
 * channels and when switched on or saved (now), it does nothing where all are
 * known. A folder is listed once a run and not kept in memory.
 */
function want(names, now) {
  if (!on || !getJson || !fetchFile) return;
  if (busy) { again = names; return; }
  var t = nowMs();
  if (!now && failedAt && t - failedAt < FAILED_MS && t >= failedAt) return;
  var mine = turn;
  busy = true;
  readCountry(function (country) {
    if (mine !== turn) return;
    // Another country's channels: all are looked up again.
    if (country && country !== state.country) state = { country: country, source: '', names: {} };
    var left = {}, asked = {}, found = 0, changes = 0, dirty = false, ownError = '';
    var folders = foldersFor(state.country);
    try { fs.mkdirSync(dir); } catch (e) {}
    if (!source) dropOwn();
    owners(ownersKeys());

    function known(k) { return own(state.names, k) ? state.names[k] : null; }
    function done(error) {
      busy = false;
      failed = error || ownError;
      failedAt = failed ? nowMs() : 0;
      if (dirty) save();
      if (changes) changedFn();
      var next = again;
      again = null;
      if (next && !failed) want(next);
    }
    function keep(k, tmp, logo) {
      var e = /** @type {any} */ ({ logo: logo }), had = known(k);
      if (/^https?:/.test(logo)) e.v = crypto.createHash('sha1').update(fs.readFileSync(tmp)).digest('hex').slice(0, 8);
      else if (asked[k]) e.own = asked[k];
      fs.renameSync(tmp, fileOf(logo));
      state.names[k] = e;
      dirty = true;
      if (!had || had.logo !== logo || had.v !== e.v) changes++;
    }

    // ---- the owner's own address
    function dropOwn() {
      state.source = '';
      Object.keys(state.names).forEach(function (k) {
        if (!isOwn(state.names[k])) return;
        delete state.names[k];
        dirty = true;
        changes++;
      });
    }
    // All of them when switched on, saved or changed; otherwise those it lacked OWN_RETRY_MS ago.
    function ownersKeys() {
      var out = {}, all = now || state.source !== source;
      if (source) names.forEach(function (n) {
        var k = plain(n), e = k && known(k);
        if (k && (all || !e || (isOwn(e) ? !fs.existsSync(fileOf(e.logo)) : Math.abs(t - (e.own || 0)) > OWN_RETRY_MS))) out[k] = words(n);
      });
      return Object.keys(out).map(function (k) { return { k: k, file: out[k] + '.png' }; });
    }
    function owners(list) {
      if (!list.length || ownError) {
        if (!ownError && state.source !== source) { state.source = source; dirty = true; }
        return collection();
      }
      var one = list.shift(), logo = source + one.file, tmp = fileOf(logo) + '.tmp';
      fetchFile(logo, tmp, MAX_BYTES, function (err) {
        if (mine !== turn) { fs.unlink(tmp, function () {}); return; }
        // Any answer but "no such file" is told, and what was there stays.
        if (err && err.status !== 404 && !err.tooBig) ownError = err.message;
        else if (!err && isPng(tmp)) {
          try { keep(one.k, tmp, logo); } catch (e) { return done(e.message); }
        } else {
          var had = known(one.k);
          asked[one.k] = nowMs();
          dirty = true;
          if (isOwn(had)) { delete state.names[one.k]; changes++; }
          else if (had) had.own = asked[one.k];
        }
        if (fs.existsSync(tmp)) fs.unlink(tmp, function () {});
        setTimeout(function () { if (mine === turn) owners(list); }, gapMs);
      });
    }

    // ---- the collection, for the rest
    function collection() {
      Object.keys(state.names).forEach(function (k) { if (state.names[k].logo) found++; });
      names.forEach(function (n) {
        var k = plain(n), e = k && known(k);
        if (k && (!e || (e.logo ? !fs.existsSync(fileOf(e.logo)) : t - e.at > RETRY_MS || t < e.at))) left[k] = true;
      });
      if (!Object.keys(left).length) return done('');
      var elsewhere = ELSEWHERE[state.country] || {};
      logos(Object.keys(left).filter(function (k) { return own(elsewhere, k); }), elsewhere);
    }
    function folder() {
      var keys = Object.keys(left);
      if (!folders.length || !keys.length) {
        keys.forEach(function (k) {
          state.names[k] = { at: nowMs() };
          if (asked[k]) state.names[k].own = asked[k];
          dirty = true;
        });
        return done('');
      }
      var f = folders.shift();
      getJson(LIST_URL + f, function (err, doc) {
        if (mine !== turn) return;
        if (err) return done(err.message);
        var list = listed(doc, f);
        logos(keys.filter(function (k) { return own(list, k); }), list);
      });
    }
    function logos(keys, list) {
      if (!keys.length || found >= MAX_LOGOS) return folder();
      var k = keys.shift(), logo = list[k], tmp = fileOf(logo) + '.tmp';
      fetchFile(FILE_URL + logo, tmp, MAX_BYTES, function (err) {
        if (mine !== turn) { fs.unlink(tmp, function () {}); return; }
        if (err && err.offline) return done(err.message);
        if (!err && isPng(tmp)) {
          try { keep(k, tmp, logo); } catch (e) { return done(e.message); }
          delete left[k];
          found++;
        } else fs.unlink(tmp, function () {});
        setTimeout(function () { if (mine === turn) logos(keys, list); }, gapMs);
      });
    }
  });
}

// Whether a run that failed is to be tried again (lib/iptv tick).
function due() { return on && !busy && failedAt > 0 && Math.abs(nowMs() - failedAt) >= FAILED_MS; }

function status() { return { on: on, busy: busy, error: failed }; }

module.exports = { init: init, load: load, want: want, find: find, version: version, ownCount: ownCount, base: base, status: status, due: due, plain: plain, plainFile: plainFile };
