// Original vector art for the first-person weapons (no real brands or copied designs).
const DEFS = `
<defs>
  <linearGradient id="gM" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#6b737c"/><stop offset=".18" stop-color="#3b4148"/>
    <stop offset=".55" stop-color="#22262b"/><stop offset="1" stop-color="#0c0e10"/></linearGradient>
  <linearGradient id="gMh" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#15181b"/><stop offset=".35" stop-color="#4a5159"/>
    <stop offset=".5" stop-color="#7b848e"/><stop offset=".65" stop-color="#4a5159"/><stop offset="1" stop-color="#15181b"/></linearGradient>
  <linearGradient id="gP" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#4a4d48"/><stop offset=".3" stop-color="#2d2f2c"/><stop offset="1" stop-color="#121312"/></linearGradient>
  <linearGradient id="gPs" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#1b1c1a"/><stop offset=".45" stop-color="#3a3c37"/><stop offset="1" stop-color="#121312"/></linearGradient>
  <linearGradient id="gGlove" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#4b4a44"/><stop offset=".5" stop-color="#2c2b27"/><stop offset="1" stop-color="#171714"/></linearGradient>
  <linearGradient id="gSleeve" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#2b3124"/><stop offset=".5" stop-color="#4a5440"/><stop offset="1" stop-color="#232819"/></linearGradient>
  <radialGradient id="gFlash">
    <stop offset="0" stop-color="#fffbe6"/><stop offset=".25" stop-color="#ffe37a"/>
    <stop offset=".55" stop-color="#ff9a2a" stop-opacity=".85"/><stop offset="1" stop-color="#ff5a00" stop-opacity="0"/></radialGradient>
  <radialGradient id="gGlass" cx=".35" cy=".3" r=".9">
    <stop offset="0" stop-color="#bfe3ff" stop-opacity=".22"/><stop offset=".6" stop-color="#7aa7c9" stop-opacity=".08"/>
    <stop offset="1" stop-color="#ff8a5a" stop-opacity=".12"/></radialGradient>
  <pattern id="pRail" width="14" height="14" patternUnits="userSpaceOnUse">
    <rect width="14" height="14" fill="#202428"/><rect x="2" y="0" width="8" height="9" fill="#3e454c"/><rect x="2" y="0" width="8" height="2" fill="#626b74"/></pattern>
  <pattern id="pGrip" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <rect width="6" height="6" fill="none"/><rect width="3" height="3" fill="#000" opacity=".28"/></pattern>
</defs>`;

const FLASH_FWD = (x, y) => `
<g class="mflash" style="opacity:0">
  <circle cx="${x}" cy="${y}" r="46" fill="url(#gFlash)"/>
  <polygon points="${x},${y-40} ${x+9},${y-6} ${x+40},${y} ${x+9},${y+6} ${x},${y+22} ${x-9},${y+6} ${x-40},${y} ${x-9},${y-6}" fill="#ffe7a0" opacity=".9"/>
</g>`;
const flash = (x, y, s = 1) => `
<g class="mflash" transform="translate(${x} ${y}) scale(${s})" style="opacity:0">
  <ellipse cx="-60" cy="0" rx="95" ry="34" fill="url(#gFlash)"/>
  <polygon points="0,-6 -150,-2 -150,2 0,6" fill="#fff2b0" opacity=".9"/>
  <polygon points="-10,0 -70,-48 -40,0 -70,48" fill="#ffd25a" opacity=".85"/>
  <circle r="26" fill="url(#gFlash)"/>
</g>`;

// ---------------- Rifle (hip) — held forward, seen from behind ----------------
// viewBox 600x400; the muzzle is at (300,18), just under the screen centre.
export const RIFLE_HIP = `
<svg viewBox="0 0 600 400" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">${DEFS}
  ${FLASH_FWD(300, 14)}
  <!-- left arm, coming from the bottom-left corner -->
  <path d="M226 200 C 250 196, 290 220, 286 244 C 250 300, 200 370, 170 420 L 10 420 C 80 340, 160 260, 226 200 Z" fill="url(#gSleeve)"/>
  <!-- barrel + muzzle device -->
  <path d="M293 26 H 307 L 311 112 H 289 Z" fill="url(#gMh)"/>
  <rect x="290" y="10" width="20" height="20" rx="3" fill="url(#gM)"/>
  <rect x="294" y="13" width="3" height="12" fill="#050606"/><rect x="303" y="13" width="3" height="12" fill="#050606"/>
  <!-- folding front sight -->
  <path d="M295 84 h10 l2 20 h-14 z" fill="#1c1f22"/>
  <!-- handguard (perspective) -->
  <path d="M268 104 H 332 L 368 236 H 232 Z" fill="url(#gP)"/>
  <path d="M268 104 L 232 236 H 252 L 280 104 Z" fill="#000" opacity=".28"/>
  <path d="M332 104 L 368 236 H 348 L 320 104 Z" fill="#fff" opacity=".05"/>
  <g fill="#0b0c0b">${[0,1,2,3].map(i=>`<path d="M${262-i*7} ${126+i*26} l-6 16 h7 l6 -16 z"/><path d="M${338+i*7} ${126+i*26} l6 16 h-7 l-6 -16 z"/>`).join('')}</g>
  <!-- top rail -->
  <path d="M290 104 H 310 L 320 236 H 280 Z" fill="url(#pRail)"/>
  <!-- upper receiver -->
  <path d="M232 234 H 368 L 402 346 H 198 Z" fill="url(#gMh)"/>
  <path d="M232 234 H 368 L 372 248 H 228 Z" fill="#8a939c" opacity=".25"/>
  <path id="eject" d="M366 268 L 384 268 L 392 300 L 372 300 Z" fill="#070808"/>
  <path d="M368 272 L 382 272 L 384 280 L 370 280 Z" fill="#c9962e" opacity=".6"/>
  <!-- red-dot optic seen from behind (not aligned at hip) -->
  <path d="M276 282 H 324 L 330 300 H 270 Z" fill="#1b1e22"/>
  <path d="M252 246 a48 46 0 1 0 96 0 a48 46 0 1 0 -96 0 Z M264 246 a36 34 0 1 1 72 0 a36 34 0 1 1 -72 0 Z" fill="url(#gM)" fill-rule="evenodd"/>
  <ellipse cx="300" cy="246" rx="36" ry="34" fill="url(#gGlass)"/>
  <ellipse cx="300" cy="246" rx="36" ry="34" fill="none" stroke="#050607" stroke-width="4"/>
  <circle cx="306" cy="236" r="2.2" fill="#ff3030" opacity=".7"/>
  <rect x="346" y="232" width="18" height="16" rx="3" fill="url(#gMh)"/>
  <!-- charging handle + stock -->
  <path d="M206 340 H 394 L 402 362 H 198 Z" fill="url(#gM)"/>
  <path d="M232 360 H 368 L 384 410 H 216 Z" fill="url(#gP)"/>
  <!-- left hand gripping the handguard -->
  <g transform="translate(-34 22) scale(1 .9)">
  <path d="M226 176 C 236 150, 270 146, 290 160 C 300 170, 298 196, 290 214 C 280 238, 250 246, 232 238 C 214 228, 214 196, 226 176 Z" fill="url(#gGlove)"/>
  <path d="M238 168 q 22 -8 46 4 M234 186 q 26 -6 52 6 M234 204 q 24 -4 48 6" stroke="#5a5951" stroke-width="3" fill="none" opacity=".55"/>
  </g>
  <!-- right hand on the pistol grip + arm to the bottom-right corner -->
  <path d="M396 330 C 430 316, 470 330, 478 366 L 470 420 H 380 C 372 390, 374 344, 396 330 Z" fill="url(#gGlove)"/>
  <path d="M440 344 C 500 330, 560 320, 610 300 L 620 420 H 450 C 440 400, 432 370, 440 344 Z" fill="url(#gSleeve)"/>
</svg>`;

// ---------------- Pistol (hip) — two-hand grip, held forward ----------------
export const PISTOL_HIP = `
<svg viewBox="0 0 600 400" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">${DEFS}
  <g transform="translate(300 24) scale(.82) translate(-300 -70)">
  ${FLASH_FWD(300, 70)}
  <!-- arms -->
  <path d="M236 300 L 290 330 L 170 420 L 40 420 Z" fill="url(#gSleeve)"/>
  <path d="M364 300 L 310 330 L 430 420 L 560 420 Z" fill="url(#gSleeve)"/>
  <!-- slide (perspective, muzzle far away) -->
  <path d="M284 74 H 316 L 352 286 H 248 Z" fill="url(#gMh)"/>
  <path d="M284 74 L 248 286 H 262 L 290 74 Z" fill="#000" opacity=".3"/>
  <circle cx="300" cy="82" r="6" fill="#050505"/>
  <rect x="296" y="62" width="8" height="12" rx="1" fill="#1a1d20"/>
  <path id="eject" d="M318 140 L 332 140 L 338 180 L 322 180 Z" fill="#060707"/>
  <g fill="#0a0b0c">${[0,1,2,3,4].map(i=>`<rect x="${252-i*1}" y="${236+i*9}" width="${96+i*2}" height="4"/>`).join('')}</g>
  <!-- rear sight -->
  <path d="M244 266 H 356 V 290 H 244 Z M 292 266 V 278 H 308 V 266 Z" fill="url(#gM)" fill-rule="evenodd"/>
  <circle cx="272" cy="278" r="3" fill="#b8ff9a"/><circle cx="328" cy="278" r="3" fill="#b8ff9a"/>
  <!-- two gloved hands wrapped around the grip -->
  <path d="M236 300 C 236 280, 270 284, 300 288 C 330 284, 364 280, 364 300 L 372 420 H 228 Z" fill="url(#gGlove)"/>
  <path d="M252 324 q 48 -16 96 0 M248 348 q 52 -14 104 0 M246 372 q 54 -12 108 0" stroke="#5a5951" stroke-width="3" fill="none" opacity=".5"/>
  <path d="M300 292 V 420" stroke="#14130f" stroke-width="3" opacity=".5"/>
  </g>
</svg>`;

// ---------------- ADS views (aim point = 200,60 in a 400x400 box) ----------------
export const RIFLE_ADS = `
<svg viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg">${DEFS}
  <g class="mflash" style="opacity:0"><circle cx="200" cy="40" r="90" fill="url(#gFlash)"/></g>
  <g>
    <!-- receiver/rail seen from behind, receding to the muzzle -->
    <path d="M110 400 L 170 150 H 230 L 290 400 Z" fill="url(#gMh)"/>
    <path d="M160 400 L 186 150 H 214 L 240 400 Z" fill="url(#pRail)" opacity=".9"/>
    <!-- charging handle -->
    <path d="M128 360 L 272 360 L 280 400 L 120 400 Z" fill="url(#gM)"/>
    <!-- optic mount -->
    <path d="M168 104 H 232 L 240 160 H 160 Z" fill="url(#gM)"/>
    <!-- optic tube -->
    <path d="M134 60 a66 66 0 1 0 132 0 a66 66 0 1 0 -132 0 Z M148 60 a52 52 0 1 1 104 0 a52 52 0 1 1 -104 0 Z" fill="url(#gM)" fill-rule="evenodd"/>
    <circle cx="200" cy="60" r="66" fill="none" stroke="#7c8590" stroke-width="2" opacity=".5"/>
    <rect x="250" y="40" width="28" height="22" rx="4" fill="url(#gMh)"/>
  </g>
  
  <circle cx="200" cy="60" r="52" fill="url(#gGlass)"/>
  <circle cx="200" cy="60" r="52" fill="none" stroke="#050607" stroke-width="5"/>
  <circle cx="200" cy="60" r="7" fill="#ff2a2a" opacity=".35"/>
  <circle cx="200" cy="60" r="3.2" fill="#ff3030"/>
  <circle cx="200" cy="60" r="1.4" fill="#ffd0d0"/>
  <!-- gloves at the bottom -->
  <path d="M60 400 C 70 330, 110 300, 150 310 L 160 400 Z" fill="url(#gGlove)"/>
  <path d="M340 400 C 330 330, 290 300, 250 310 L 240 400 Z" fill="url(#gGlove)"/>
</svg>`;

export const PISTOL_ADS = `
<svg viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg">${DEFS}
  <g class="mflash" style="opacity:0"><circle cx="200" cy="40" r="80" fill="url(#gFlash)"/></g>
  <g>
    <!-- slide from behind -->
    <path d="M150 400 L 166 92 H 234 L 250 400 Z" fill="url(#gMh)"/>
    <g fill="#0a0b0c">${[0,1,2,3,4].map(i=>`<rect x="${156-i*1}" y="${290+i*20}" width="${88+i*2}" height="5"/>`).join('')}</g>
    <!-- rear sight with notch -->
    <path d="M150 66 H 250 V 100 H 150 Z M 191 66 V 84 H 209 V 66 Z" fill="url(#gM)" fill-rule="evenodd"/>
    <!-- front post (top = aim point) -->
    <rect x="195" y="60" width="10" height="24" fill="#1a1d20"/>
  </g>
  <circle cx="200" cy="66" r="2.6" fill="#b8ff9a"/>
  <circle cx="172" cy="80" r="3" fill="#b8ff9a"/><circle cx="228" cy="80" r="3" fill="#b8ff9a"/>
  <!-- hands wrapped around the grip -->
  <path d="M120 400 C 120 330, 150 290, 200 290 C 250 290, 280 330, 280 400 Z" fill="url(#gGlove)"/>
  <path d="M150 340 q 50 -20 100 0 M146 362 q 54 -18 108 0" stroke="#57564e" stroke-width="3" fill="none" opacity=".5"/>
</svg>`;

export const ICONS = {
  rifle: `<svg viewBox="0 0 120 30"><path fill="#e9eef3" d="M2 12h10v-2h40V7h34v3h10v-3h8v4h14v10l-14 1-4 0-4 8h-8l3-8H72l-4 7h-8l2-7H40v2H12v-2H2z"/></svg>`,
  pistol: `<svg viewBox="0 0 70 30"><path fill="#e9eef3" d="M2 6h52v4h2v6H40l-2 4h-6l-1-3H28l6 13h-12l-6-13H4l-2-3z"/></svg>`,
};
