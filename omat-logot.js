/*
 * omat-logot.js - pitää omat kanavalogot Glasshousessa myös päivityksen jälkeen
 *
 * Ajetaan telkkarissa:
 *   node omat-logot.js            Säilyttää nyt käytössä olevat logot. Ei uudelleenkäynnistystä.
 *   node omat-logot.js <kansio>   Lisää kansion PNG-kuvat, nimet kuten tv-logosissa: tv7-fi.png.
 *                                 Kytke "Hae puuttuvat logot" pois ennen tätä ja takaisin päälle sen jälkeen.
 *                                 Vasta versiossa, jossa ei ole oman repon kenttää: testiversiossa lisää kuvat repoon.
 *
 * Ei poista mitään. names.json kopioidaan talteen ennen muutosta.
 * ES5, koska telkkarin node on vanha.
 */
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');

var BASE = process.env.TVWEB_DIR || '/var/lib/tvweb';
var DIR = path.join(BASE, 'iptv', 'tv-logos');
var NAMES = path.join(DIR, 'names.json');
var logos = require(path.join(BASE, 'lib', 'iptv-logos.js'));

function fileOf(key) { return path.join(DIR, crypto.createHash('sha1').update(key).digest('hex').slice(0, 16) + '.png'); }
function isPng(b) { return b.length > 8 && b.toString('hex', 0, 8) === '89504e470d0a1a0a'; }
function write(file, data) {
  fs.writeFileSync(file + '.uusi', data);
  fs.renameSync(file + '.uusi', file);
}

var state = JSON.parse(fs.readFileSync(NAMES, 'utf8'));
var folder = process.argv[2];

if (folder) {
  var added = [];
  fs.readdirSync(folder).sort().forEach(function (f) {
    if (!/^[a-z0-9][a-z0-9.+-]*-[a-z]+\.png$/.test(f)) return;
    var data = fs.readFileSync(path.join(folder, f)), key = logos.plainFile(f);
    if (!key || !isPng(data) || data.length > 256 * 1024) return console.log('ohitettu: ' + f);
    write(fileOf('own/' + f), data);
    state.names[key] = { logo: 'own/' + f };
    added.push(f);
  });
  if (added.length) {
    write(NAMES + '.' + Date.now() + '.varmuuskopio', fs.readFileSync(NAMES));
    write(NAMES, JSON.stringify(state));
  }
  console.log('Lisätty ' + added.length + ': ' + added.join(', '));
} else {
  // Oman repon kuvat on tallennettu repon nimellä (from). Julkaistu versio etsii ne ilman sitä.
  var kept = 0, missing = [];
  Object.keys(state.names).forEach(function (k) {
    var e = state.names[k];
    if (!e.logo) return;
    var to = fileOf(e.logo), from = fileOf((e.from || '') + e.logo);
    if (!fs.existsSync(from)) return missing.push(k);
    if (to !== from) write(to, fs.readFileSync(from));
    kept++;
  });
  console.log('Säilyy päivityksen yli: ' + kept + (missing.length ? '. Kuva puuttuu: ' + missing.join(', ') : ''));
}
