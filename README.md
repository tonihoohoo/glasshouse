# Omat skriptit Glasshouseen

Omaan käyttöön. Tämä haara ei kuulu mihinkään upstreamin pull requestiin, eikä sillä ole yhteistä historiaa Glasshousen koodin kanssa.

## omat-logot.js

Pitää omat kanavalogot telkkarissa myös Glasshousen päivityksen jälkeen. Vaatii version, jossa on **Hae puuttuvat logot** ([PR 2780](https://github.com/rorygallagher2024/glasshouse/pull/2780)). Skripti ei poista mitään.

Kopioi skripti telkkariin ja aja se siellä:

```sh
scp omat-logot.js root@TELKKARIN-IP:/var/lib/tvweb/iptv/
ssh root@TELKKARIN-IP /usr/bin/node /var/lib/tvweb/iptv/omat-logot.js
```

- **Ilman kansiota** se tallentaa käytössä olevat logot niin, että myös versio ilman oman repon kenttää löytää ne. Aja se ennen päivitystä.
- **Kansion kanssa** (`omat-logot.js /polku/kuviin`) se lisää kansion PNG-kuvat, nimet kuten [tv-logosissa](https://github.com/tv-logo/tv-logos), esimerkiksi `tv7-fi.png`. Kytke **Hae puuttuvat logot** pois ennen ajoa ja päälle sen jälkeen. Toimii vain versiossa, jossa ei ole oman repon kenttää.

Omat logot: [tonihoohoo/tv-logos](https://github.com/tonihoohoo/tv-logos/tree/main/countries/nordic/finland)
