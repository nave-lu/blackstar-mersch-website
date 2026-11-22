/* Spillbäll, déi schonn gestëft sinn (Senior A Hären, Heemmatcher): Datum -> Sponsor.
   Eng Lëscht fir véier Plazen: de Ball an d'Rei „Spillbäll gestëft vun" op
   sponsoring.html, d'Matchkaart op der Startsäit an déi op teams/senior-a-men.html.
   Nei Sponsoren hei derbäisetzen. `opponent` steet derbäi, well eng gespillte
   Partie aus den FLBB-Donnéeë verschwënnt, d'Rei se awer weider weist.
   `logo` (just d'Emblem, ouni Schrëft, an assets/ballsponsors/) an `url` sinn
   fräiwëlleg: ouni Logo steet de Numm an der Kugel, ouni url keen Link. */
window.BSM_BALL_SPONSORS_DEFAULT = {
  '2026-11-13': { name: 'Chez Ben', opponent: 'North Fox', logo: 'chez-ben.png', url: 'http://chezben.lu/accueil.html' },
  '2026-11-21': { name: 'Jean-Claude Lamesch', opponent: 'Bascharage Hedgehogs' },
  '2027-01-09': { name: 'Patrick Wies', opponent: 'Nitia Bettembourg' },
};
/* Am Admin-Beräich (Fënster „Spillbäll") geännert? Da gëllt déi Lëscht. */
window.BSM_BALL_SPONSORS = (window.BSM && window.BSM.data('ballSponsors')) || window.BSM_BALL_SPONSORS_DEFAULT;

/* Adress vum Logo: kuerzen Numm = assets/ballsponsors/, soss e Wee vun der Wuerzel aus
   (eropgelueden am Admin, z. B. assets/uploads/…) oder Demo-Bild (idb:…). */
function bsmLogoSrc(sp, assetsBase) {
  if (sp.logo.indexOf('idb:') === 0) return { attr: 'src="" data-idb="' + sp.logo + '"' };
  var src = sp.logo.indexOf('/') < 0 ? assetsBase + 'ballsponsors/' + sp.logo : assetsBase.replace(/assets\/$/, '') + sp.logo;
  return { attr: 'src="' + src + '"' };
}
/* Gréisst a Positioun vum Logo an der Kugel (am Admin astellbar) */
function bsmLogoStyle(sp) {
  var st = [];
  if (sp.logoSize) st.push('width:' + Number(sp.logoSize) + '%');
  if (sp.logoX || sp.logoY) st.push('transform:translate(' + (Number(sp.logoX) || 0) + '%,' + (Number(sp.logoY) || 0) + '%)');
  return st.length ? ' style="' + st.join(';') + '"' : '';
}

/* Logo vum Sponsor, oder säi ganzen Numm, wann et keent gëtt. */
window.bsmSponsorMark = function (sp, assetsBase) {
  if (sp.logo) return '<img ' + bsmLogoSrc(sp, assetsBase).attr + bsmLogoStyle(sp) + ' alt="">';
  var el = document.createElement('i');
  el.className = 'ball-sponsorname';
  el.textContent = sp.name;
  return el.outerHTML;
};

/* D'Zeil "Ball gestëft vun …" fir eng Matchkaart. D'Kaart selwer ass e Link op
   d'FLBB, an e Link an engem Link gëtt et net — dofir e span mat role="link",
   deen de Klick hei ënnen ofhëlt, éier d'Kaart en kritt. Ouni url just Text. */
window.bsmBallSponsorHtml = function (date, assetsBase, label) {
  var sp = window.BSM_BALL_SPONSORS[date];
  if (!sp) return '';
  var link = sp.url ? ' role="link" tabindex="0" data-href="' + sp.url + '" title="' + sp.name + '"' : '';
  var mark = sp.logo ? '<img ' + bsmLogoSrc(sp, assetsBase).attr + ' alt="">' : '';
  return '<span class="gameday-ballsponsor"' + link + '>' + mark +
    '<span>' + label + ' <b>' + sp.name + '</b></span></span>';
};

(function () {
  function open(ev) {
    var el = ev.target.closest && ev.target.closest('.gameday-ballsponsor[data-href]');
    if (!el) return;
    if (ev.type === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ') return;
    ev.preventDefault();
    ev.stopPropagation();
    window.open(el.getAttribute('data-href'), '_blank', 'noopener');
  }
  document.addEventListener('click', open);
  document.addEventListener('keydown', open);
})();
