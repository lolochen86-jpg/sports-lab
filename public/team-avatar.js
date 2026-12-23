// Original vector uniforms. Each palette is jersey / piping; appearances are
// keyed to team identity, while only the body measurements depend on results.
const palettes = {
  NBA: {
    ATL: ['#c93138', '#f5c746'], BOS: ['#087553', '#e5ecdc'], BKN: ['#303746', '#dce3ed'],
    CHA: ['#28798a', '#a79de1'], CHI: ['#bd293e', '#eef1ed'], CLE: ['#922c48', '#f7bf61'],
    DAL: ['#2866a1', '#bbcbd2'], DEN: ['#233958', '#ffd14e'], DET: ['#2460a0', '#ff6466'],
    GS: ['#1859ad', '#ffd452'], HOU: ['#bf3046', '#e8edf1'], IND: ['#233957', '#ffce55'],
    LAC: ['#284267', '#f26357'], LAL: ['#623b89', '#ffc74d'], MEM: ['#486a91', '#a8d7ea'],
    MIA: ['#a12c3c', '#f7ab52'], MIL: ['#22624e', '#efdfbd'], MIN: ['#28526a', '#a9d88c'],
    NO: ['#293b58', '#e0b46e'], NY: ['#235fa2', '#ff9a47'], OKC: ['#287bae', '#ff914c'],
    ORL: ['#2873a2', '#c7dfec'], PHI: ['#245ca0', '#ff777a'], PHX: ['#65438d', '#fd9d4f'],
    POR: ['#be3d47', '#e0e6e7'], SAC: ['#69538c', '#c9c6dd'], SA: ['#45525f', '#d4e1e3'],
    TOR: ['#bd3546', '#dedfe7'], UTAH: ['#584185', '#b9dae8'], WSH: ['#32445e', '#ee6772'],
  },
  MLB: {
    ARI: ['#923645', '#8ed2c9'], ATH: ['#276249', '#f7cb4d'], ATL: ['#253d60', '#ee6365'],
    BAL: ['#b85522', '#252e37'], BOS: ['#ac3749', '#253a58'], CHC: ['#295b99', '#f45f64'],
    CIN: ['#bb3447', '#ece7e4'], CLE: ['#293e5c', '#f06364'], COL: ['#615182', '#d8d3df'],
    CWS: ['#354351', '#dce2e7'], DET: ['#253e61', '#ff9952'], HOU: ['#293e63', '#fc9850'],
    KC: ['#32639c', '#dec68b'], LAA: ['#ae3347', '#cad9e7'], LAD: ['#315e9e', '#e3e8f1'],
    MIA: ['#28616c', '#ee786e'], MIL: ['#29405d', '#ebba4a'], MIN: ['#263f61', '#f07873'],
    NYM: ['#2d54a3', '#ff9851'], NYY: ['#2b3851', '#e3e6eb'], PHI: ['#af3549', '#c8d9e7'],
    PIT: ['#34383e', '#f4c74c'], SD: ['#644735', '#f7c74f'], SEA: ['#216469', '#c4dadd'],
    SF: ['#383c40', '#ff9759'], STL: ['#b6384b', '#f6cc70'], TB: ['#2f5075', '#9dd7ee'],
    TEX: ['#2d5792', '#f16c6d'], TOR: ['#315c99', '#accce4'], WSH: ['#b4394d', '#263e60'],
  },
};
const aliases = {
  NBA: { GSW: 'GS', NOP: 'NO', NYK: 'NY', PHO: 'PHX', SAS: 'SA', UTA: 'UTAH', WAS: 'WSH', BRK: 'BKN', CHO: 'CHA' },
  MLB: { AZ: 'ARI', OAK: 'ATH', CHW: 'CWS', KCR: 'KC', SDP: 'SD', SFG: 'SF', TBR: 'TB', WAS: 'WSH', WSN: 'WSH' },
};
const complexions = [
  ['#a96946', '#81472f'], ['#e6ad81', '#c88966'], ['#875438', '#693f2f'],
  ['#c58c61', '#a46b4c'], ['#f0be94', '#cd9475'], ['#ae7555', '#89573f'],
];
const hairColors = ['#302a2b', '#3a2e2d', '#492f28', '#293238'];
const haircuts = [
  'M48 46Q42 32 52 24Q51 17 61 18Q65 10 72 16Q81 10 86 17Q95 15 95 24Q105 24 101 34L97 45L93 35Q83 36 79 29Q68 37 55 34L53 45Z',
  'M48 46Q43 35 48 27Q48 20 58 19Q66 10 75 15Q91 10 97 21Q105 29 97 46L92 36L92 29Q79 36 55 33L53 45Z',
  'M47 45Q44 31 50 23Q56 16 71 15Q91 13 98 25Q101 32 98 45L94 38L92 30Q73 26 53 33L52 44Z',
  'M48 45Q43 34 47 25Q50 17 61 19Q66 13 73 17Q76 10 84 14Q92 13 96 21Q103 23 98 46L93 37L92 29L88 35L83 30L77 35L72 30L65 35L59 31L54 37L52 45Z',
  'M47 44Q43 27 54 22Q59 13 72 18Q87 9 98 23L95 27Q101 34 97 45L93 37L91 31Q80 32 76 25Q69 32 55 34L53 45Z',
];
const expressions = {
  favored: `
    <path class="avatar-brow" d="M56 42Q62 39 68 42M77 42Q84 38 90 41"/>
    <path class="avatar-inkline" d="M57 48Q63 41 68 47M78 47Q84 41 89 47"/>
    <path fill="#552f35" d="M60 55Q72 59 85 53Q84 66 74 66Q65 67 60 55Z"/>
    <path fill="#fff5dd" stroke="none" d="M63 57Q73 60 82 56L81 59Q72 63 65 60Z"/>`,
  underdog: `
    <path class="avatar-brow" d="M55 40Q62 41 68 37M78 38Q82 42 90 41"/>
    <path fill="#fff2d5" d="M56 47Q62 42 68 46Q66 53 62 52Q58 52 56 47ZM78 46Q84 42 90 47Q87 52 84 52Q80 52 78 46Z"/>
    <path class="avatar-inkline" d="M64 46v3M85 46v3M65 62Q73 54 82 61"/>
    <path fill="#bce5ee" stroke-width="1.5" d="M97 42Q104 51 101 54Q96 58 95 52Q95 48 97 42Z"/>`,
  even: `
    <path class="avatar-brow" d="M56 39L68 42M78 42L89 39"/>
    <path fill="#fff2d5" d="M56 46L68 47Q66 52 62 52Q58 52 56 46ZM78 47L90 45Q88 52 84 52Q81 52 78 47Z"/>
    <path class="avatar-inkline" d="M63 47v2M85 46v3M66 60Q73 61 81 58"/>`,
  unknown: `
    <path class="avatar-brow" d="M56 41Q62 38 68 41M78 40Q84 37 89 39"/>
    <ellipse cx="63" cy="47" rx="2.2" ry="3.1" fill="var(--avatar-ink)" stroke="none"/><ellipse cx="84" cy="47" rx="2.2" ry="3.1" fill="var(--avatar-ink)" stroke="none"/>
    <path class="avatar-inkline" d="M68 60L78 60"/>`,
};

function identityHash(value) {
  let hash = 2166136261;
  for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash ^ (hash >>> 16)) >>> 0;
}

function factor(value) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.5;
}

function head(seed, baseball, expression) {
  const hairstyle = haircuts[(seed >>> 9) % haircuts.length];
  const headband = '<path fill="var(--avatar-trim)" d="M47 32Q69 22 97 30L98 36Q71 29 48 39Z"/>';
  const topknot = '<circle cx="55" cy="18" r="10" fill="var(--avatar-hair)"/>';
  const accessory = baseball ? '' : [headband,topknot,'',''][(seed >>> 15) % 4];
  const baseballCap = `<path fill="var(--avatar-jersey)" d="M47 36Q45 18 62 15Q79 9 89 19Q96 25 97 33Q71 28 47 36Z"/>
    <path fill="var(--avatar-trim)" d="M48 35Q74 25 96 30L107 30Q111 32 104 35L94 37Q74 31 49 38Z"/>
    <path d="M64 18Q61 23 62 28M76 16Q81 20 83 26" fill="none" stroke="#fff" stroke-opacity=".38" stroke-width="1.5"/>`;
  return `<g transform="translate(2 0) rotate(-3 73 70)">${accessory === topknot ? topknot : ''}
    <path fill="var(--avatar-skin)" d="M51 44Q43 38 44 48Q45 57 52 56M93 44Q101 39 101 48Q101 55 95 56"/>
    <path fill="var(--avatar-skin)" d="M48 36Q47 20 70 19Q95 16 97 36L95 52Q93 68 78 73Q72 76 63 72Q51 68 49 55Z"/>
    <path fill="var(--avatar-shade)" stroke="none" d="M49 44Q51 60 62 67Q69 72 82 69Q74 76 63 71Q53 67 50 57Z"/>
    <path fill="var(--avatar-hair)" d="${hairstyle}"/>${baseball ? baseballCap : accessory === headband ? headband : ''}
    <path d="M72 48L70 53L74 54" fill="none" stroke="var(--avatar-shade)" stroke-width="2"/>
    <g transform="translate(3 0)">${expressions[expression]}</g>
  </g>`;
}

function limbs(baseball) {
  const pants = baseball ? '#f2efe6' : 'var(--avatar-skin)';
  return `<path fill="${pants}" d="M53 117L69 121L66 137L60 152L49 150L52 135ZM78 121L92 116L94 133L101 146L90 152L81 138Z"/>
    <path fill="#f6f4e9" d="M51 137L65 140L60 153L48 151ZM85 139L97 134L103 147L89 153Z"/>
    <path d="M51 142L62 145M89 143L98 140" fill="none" stroke="var(--avatar-jersey)" stroke-width="3"/>
    <path fill="var(--avatar-jersey)" d="M49 148L60 150L65 155L64 160L39 160Q36 157 40 154ZM90 150L99 144L106 150L111 153Q114 158 109 159L91 159L87 155Z"/>
    <path fill="#faf4df" d="M39 157L64 157L64 161L39 161Q36 160 39 157ZM90 156L111 154L111 159L91 161Z"/>
    <path d="M48 152L53 155M96 150L100 153" fill="none" stroke="#faf4df" stroke-width="1.8"/>
    <path fill="var(--avatar-skin)" d="M49 81Q43 78 39 87L33 102Q32 106 36 109L45 118Q48 122 52 120L56 117L53 110L46 106L43 103L52 90ZM91 82Q98 78 103 87L109 100Q112 106 106 110L98 116L93 120Q87 122 85 116L87 111L96 104L98 102L90 94Z"/>
    <path d="M38 103L43 105M102 103L98 106" fill="none" stroke="var(--avatar-shade)" stroke-width="2"/>`;
}

function uniform(baseball, code, mirrored) {
  const bottom = baseball
    ? `<path fill="#e5e5de" d="M51 107Q70 111 91 107L95 126L80 132L73 118L68 132L50 128Z"/>
       <path fill="var(--avatar-ink)" d="M51 108Q72 111 91 108L92 113Q72 117 51 113Z"/>
       <rect x="71" y="110" width="5" height="4" rx="1" fill="var(--avatar-trim)" stroke-width="1"/>`
    : `<path fill="var(--avatar-jersey)" d="M51 106Q71 112 92 106L95 125L79 131L72 119L67 132L48 127Z"/>
       <path d="M50 123L65 127M81 126L93 122" fill="none" stroke="var(--avatar-trim)" stroke-width="3"/>
       <path d="M52 110Q72 115 91 110" fill="none" stroke="var(--avatar-ink)" stroke-width="2"/>`;
  const top = baseball
    ? `<path fill="var(--avatar-jersey)" d="M59 73L46 78L36 89L46 97L51 92L51 109Q71 115 92 109L92 92L99 96L108 88L99 79L85 74L76 77Z"/>
       <path d="M40 87L47 93M98 91L104 86M61 75L70 83L75 78L81 83L87 75" fill="none" stroke="var(--avatar-trim)" stroke-width="2.5"/>
       <path d="M76 82L76 88M76 102V109" fill="none" stroke="var(--avatar-trim)" stroke-width="1.5"/>`
    : `<path fill="var(--avatar-jersey)" d="M58 73L48 77Q50 87 45 92L51 96L51 110Q71 115 93 109L93 95L99 91Q92 82 95 78L85 74L75 78Z"/>
       <path d="M49 78Q51 86 47 92M94 79Q94 86 98 91M59 75Q71 90 85 76" fill="none" stroke="var(--avatar-trim)" stroke-width="3"/>
       <path d="M53 100L54 107M90 98L90 105" fill="none" stroke="var(--avatar-trim)" stroke-width="2.2"/>`;
  return `${bottom}<path fill="var(--avatar-skin)" d="M64 67L64 76Q71 85 82 76L81 67Z"/>${top}
    <text x="72" y="100" class="team-avatar__lettering" ${mirrored ? 'transform="translate(144 0) scale(-1 1)"' : ''}>${code}</text>`;
}

/** Faces are decorative; the surrounding game presents accessible team and forecast labels. */
export function renderTeamAvatar({ league, code, heightFactor, buildFactor, expression, facing } = {}) {
  const sport = league === 'MLB' ? 'MLB' : 'NBA';
  const rawCode = String(code ?? '').trim().toUpperCase();
  const label = /^[A-Z0-9]{1,4}$/.test(rawCode) ? rawCode : '—';
  const team = aliases[sport][label] || label;
  const seed = identityHash(sport + ':' + team);
  const [jersey, trim] = palettes[sport][team] || ['#36576b', '#c2e6d5'];
  const [skin, shade] = complexions[(seed >>> 3) % complexions.length];
  const hair = hairColors[(seed >>> 5) % hairColors.length];
  const mood = Object.hasOwn(expressions, expression) ? expression : 'unknown';
  const height = (0.79 + 0.23 * factor(heightFactor)).toFixed(3);
  const width = (0.83 + 0.37 * factor(buildFactor)).toFixed(3);
  const mirrored = facing === 'left';
  const baseball = sport === 'MLB';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 170" class="team-avatar" aria-hidden="true" focusable="false" data-expression="${mood}" style="--avatar-ink:#242b38;--avatar-jersey:${jersey};--avatar-trim:${trim};--avatar-skin:${skin};--avatar-shade:${shade};--avatar-hair:${hair}">
    <ellipse cx="72" cy="161" rx="43" ry="4.5" fill="#152838" opacity=".17"/>
    <g transform="translate(0 161) scale(1 ${height}) translate(0 -161)">
      <g transform="${mirrored ? 'translate(144 0) scale(-1 1)' : 'translate(0 0)'}" stroke="var(--avatar-ink)" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
        <g transform="translate(72 0) scale(${width} 1) translate(-72 0)">${limbs(baseball)}${uniform(baseball, label, mirrored)}</g>
        ${head(seed, baseball, mood)}
      </g>
    </g>
  </svg>`;
}
