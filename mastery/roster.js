/* Hero roster, taken from the tier list data. Portraits live in ../tierlist/icons/<id>.webp */
window.ROSTER_RACES=[["human","Human"],["horde","Horde"],["elf","Elf"],["undead","Undead"],["light","Light"],["darkness","Dark"]];
window.ROSTER_HEROES=[["idina","Idina","human"],["milia","Milia","human"],["richelle","Richelle","human"],["rakan","Rakan","human"],["ken","Ken","human"],["calix","Calix","human"],["adora","Adora","human"],["liandra","Liandra","human"],["scarlet","Scarlet","human"],["odelia","Odelia","human"],["kyle","Kyle","human"],["karim","Karim","human"],["morra","Morra","human"],["olga","Olga","human"],["jack","Jack","horde"],["nevir","Nevir","horde"],["lupico","Lupico","horde"],["paopao","Paopao","horde"],["dolucos","Dolucos","horde"],["paru","Paru","horde"],["telfer","Telfer","horde"],["kaion","Kaion","horde"],["bella","Bella","horde"],["sol","Sol","horde"],["naru","Naru","horde"],["aruru","Aruru","horde"],["shabeck","Shabeck","horde"],["lagou","Lagou","horde"],["sander","Sander","elf"],["lulu","LuLu","elf"],["elara","Elara","elf"],["abala","Abala","elf"],["tania","Tania","elf"],["serena","Serena","elf"],["galan","Galan","elf"],["maelin","Maelin","elf"],["oneiric","Oneiric","elf"],["aolmond","Aolmond","elf"],["fiona","Fiona","elf"],["coco","CoCo","elf"],["babu","Babu","elf"],["chiron","Chiron","elf"],["carmen","Carmen","undead"],["melantha","Melantha","undead"],["nox","Nox","undead"],["ripper","Ripper","undead"],["zenon","Zenon","undead"],["dextor","Dextor","undead"],["muerte","Muerte","undead"],["void","Void","undead"],["louveti","Louveti","undead"],["fleta","Fleta","undead"],["sekhrus","Sekhrus","undead"],["amanda","Amanda","undead"],["ash","Ash","undead"],["harfa","Harfa","undead"],["leovalt","Leovalt","light"],["solina","Solina","light"],["jakel","Jakel","light"],["nuel","Nuel","light"],["lumen","Lumen","light"],["rael","Rael","light"],["lena","Lena","light"],["akmon","Akmon","light"],["ulion","Ulion","light"],["taros","Taros","light"],["lilith","Lilith","darkness"],["roze","Roze","darkness"],["benzel","Benzel","darkness"],["dmitri","Dmitri","darkness"],["zagrako","Zagrako","darkness"],["zeke","Zeke","darkness"],["feruki","Feruki","darkness"],["nebula","Nebula","darkness"],["bahzam","Bahzam","darkness"],["vescura","Vescura","darkness"],
/* Appended after the original 76 so indexes used by shared links stay stable; display order is ORDER in share.js. */
["tades","Tades","undead"],["ulgor","Ulgor","human"]];
/* Shared multi-select filter logic for Hero Mastery and Heroes Engraving & EE.
   A selection is an array of chip values; an empty array means "All" for that row. */
(function (root) {
  "use strict";
  /* Old single-value state ("all" or "max") loads as a selection. */
  function normalize(sel, allValues) {
    var list = Array.isArray(sel) ? sel : sel == null || sel === "all" ? [] : [sel];
    var out = [];
    list.forEach(function (v) { if (v !== "all" && out.indexOf(v) < 0 && (!allValues || allValues.indexOf(v) >= 0)) out.push(v); });
    /* Every chip selected behaves like All. */
    if (allValues && allValues.length && out.length >= allValues.length) return [];
    return out;
  }
  function toggle(sel, value, allValues) {
    if (value === "all") return [];
    var cur = normalize(sel, allValues), i = cur.indexOf(value);
    if (i >= 0) cur.splice(i, 1); else cur.push(value);
    return normalize(cur, allValues);
  }
  function isActive(sel, value) { return value === "all" ? !sel.length : sel.indexOf(value) >= 0; }
  /* OR within a row; an empty selection matches everything. test(value) tells if the hero matches that chip. */
  function matchRow(sel, test) {
    if (!sel.length) return true;
    for (var i = 0; i < sel.length; i++) if (test(sel[i])) return true;
    return false;
  }
  /* AND across status row, race row and search text. */
  function matchHero(f, statusTest, race, name) {
    return matchRow(f.status, statusTest) && matchRow(f.race, function (r) { return r === race; }) &&
      (!f.q || name.toLowerCase().indexOf(f.q) >= 0);
  }
  root.ROSTER_FILTER = { normalize: normalize, toggle: toggle, isActive: isActive, matchRow: matchRow, matchHero: matchHero };
  if (typeof module !== "undefined" && module.exports) module.exports = root.ROSTER_FILTER;
})(typeof window !== "undefined" ? window : globalThis);
