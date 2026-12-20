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
  <filter id="fTex" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="2" seed="3" result="n"/>
    <feColorMatrix in="n" type="matrix" values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .22 0" result="g"/>
    <feComposite in="g" in2="SourceGraphic" operator="in" result="t"/>
    <feBlend in="SourceGraphic" in2="t" mode="overlay"/>
  </filter>
  <pattern id="pRail" width="14" height="14" patternUnits="userSpaceOnUse">
    <rect width="14" height="14" fill="#202428"/><rect x="2" y="0" width="8" height="9" fill="#3e454c"/><rect x="2" y="0" width="8" height="2" fill="#626b74"/></pattern>
  <pattern id="pGrip" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <rect width="6" height="6" fill="none"/><rect width="3" height="3" fill="#000" opacity=".28"/></pattern>
</defs>`;

const flash = (x, y, s = 1) => `
<g class="mflash" transform="translate(${x} ${y}) scale(${s})" style="opacity:0">
  <ellipse cx="-60" cy="0" rx="95" ry="34" fill="url(#gFlash)"/>
  <polygon points="0,-6 -150,-2 -150,2 0,6" fill="#fff2b0" opacity=".9"/>
  <polygon points="-10,0 -70,-48 -40,0 -70,48" fill="#ffd25a" opacity=".85"/>
  <circle r="26" fill="url(#gFlash)"/>
</g>`;

// ---------------- Rifle (hip) ----------------
export const RIFLE_HIP = `
<svg viewBox="0 0 800 560" xmlns="http://www.w3.org/2000/svg">${DEFS}
<g transform="translate(70 70) rotate(17)">
  <!-- left arm (support hand under handguard) -->
  <path d="M190 250 C 170 330, 120 470, 60 640 L 250 700 C 280 520, 300 380, 300 262 Z" fill="url(#gSleeve)"/>
  <g filter="url(#fTex)">
    <!-- muzzle device + barrel -->
    <rect x="0" y="186" width="40" height="28" rx="4" fill="url(#gM)"/>
    <rect x="8" y="190" width="4" height="10" fill="#050606"/><rect x="18" y="190" width="4" height="10" fill="#050606"/><rect x="28" y="190" width="4" height="10" fill="#050606"/>
    <rect x="38" y="191" width="112" height="18" fill="url(#gM)"/>
    <!-- handguard -->
    <path d="M140 172 H 365 V 236 H 150 Q 140 236 140 226 Z" fill="url(#gP)"/>
    <g fill="#0b0c0b">${[0,1,2,3,4].map(i=>`<rect x="${165+i*38}" y="200" width="26" height="9" rx="4.5"/>`).join('')}</g>
    <rect x="140" y="226" width="225" height="4" fill="#000" opacity=".35"/>
    <!-- top rail -->
    <rect x="140" y="158" width="390" height="15" fill="url(#pRail)"/>
    <!-- folding front sight -->
    <path d="M150 158 l6 -16 h14 l4 16 z" fill="url(#gM)"/>
    <!-- upper receiver -->
    <path d="M362 168 H 532 V 236 H 362 Z" fill="url(#gM)"/>
    <rect x="362" y="168" width="170" height="5" fill="#8a939c" opacity=".35"/>
    <rect id="eject" x="420" y="190" width="60" height="18" rx="2" fill="#070808"/>
    <rect x="424" y="193" width="52" height="4" fill="#c9962e" opacity=".55"/>
    <circle cx="505" cy="218" r="8" fill="url(#gMh)" stroke="#0b0c0d" stroke-width="2"/>
    <!-- charging handle -->
    <rect x="525" y="162" width="30" height="12" rx="3" fill="url(#gM)"/>
    <!-- red-dot optic -->
    <rect x="430" y="146" width="74" height="14" rx="3" fill="#1b1e22"/>
    <rect x="422" y="112" width="92" height="40" rx="16" fill="url(#gM)"/>
    <rect x="436" y="104" width="22" height="10" rx="3" fill="#2a2f34"/>
    <circle cx="488" cy="132" r="8" fill="url(#gMh)"/>
    <ellipse cx="423" cy="132" rx="5" ry="17" fill="#ff6a3a" opacity=".55"/>
    <!-- lower receiver -->
    <path d="M366 236 H 528 L 520 266 H 372 Z" fill="url(#gM)"/>
    <!-- magazine -->
    <path d="M384 258 H 444 L 462 360 Q 464 372 452 374 L 404 382 Q 394 383 392 372 Z" fill="url(#gP)"/>
    <g stroke="#000" stroke-opacity=".35" stroke-width="3">
      <path d="M392 290 L 450 286"/><path d="M394 315 L 454 310"/><path d="M397 340 L 458 334"/></g>
    <!-- trigger guard + trigger -->
    <path d="M452 264 Q 456 300 486 300 L 512 300 L 512 292 L 488 292 Q 462 292 462 264 Z" fill="#191b1d"/>
    <path d="M478 264 Q 476 280 484 290" stroke="#0c0d0e" stroke-width="5" fill="none" stroke-linecap="round"/>
    <!-- buffer tube + stock -->
    <rect x="528" y="182" width="96" height="26" fill="url(#gM)"/>
    <path d="M600 168 L 730 176 Q 744 178 744 192 L 742 266 Q 742 276 730 276 L 648 270 Q 630 268 622 252 L 598 212 Z" fill="url(#gP)"/>
    <rect x="732" y="178" width="16" height="96" rx="5" fill="#0d0e0d"/>
    <!-- pistol grip -->
    <path d="M500 260 H 546 L 590 362 Q 594 376 580 380 L 548 388 Q 534 390 530 376 Z" fill="url(#gP)"/>
    <path d="M506 266 H 540 L 580 360 L 548 370 Z" fill="url(#pGrip)"/>
  </g>
  <!-- right hand on grip -->
  <path d="M520 262 C 560 250, 600 280, 612 330 C 620 370, 600 410, 560 420 L 520 400 C 540 380, 540 360, 520 340 C 500 320, 490 300, 492 286 Q 494 268 520 262 Z" fill="url(#gGlove)"/>
  <path d="M492 290 q -14 4 -10 18 q 18 4 30 -2 z" fill="#3b3a35"/>
  <path d="M560 420 C 600 520, 640 600, 700 700 L 860 660 C 780 560, 700 440, 612 330 Z" fill="url(#gSleeve)"/>
  <!-- left hand -->
  <path d="M190 236 C 196 214, 230 208, 262 214 C 300 220, 312 236, 304 262 C 296 290, 250 296, 214 286 C 192 278, 184 258, 190 236 Z" fill="url(#gGlove)"/>
  <path d="M206 222 q 20 -10 44 -6 M214 232 q 22 -8 46 -4" stroke="#57564e" stroke-width="3" fill="none" opacity=".6"/>
  ${flash(-4, 200, 1.1)}
</g>
</svg>`;

// ---------------- Pistol (hip) ----------------
export const PISTOL_HIP = `
<svg viewBox="0 0 800 560" xmlns="http://www.w3.org/2000/svg">${DEFS}
<g transform="translate(215 95) rotate(11) scale(1.15)">
  <path d="M200 330 C 230 430, 260 520, 300 640 L 520 640 C 440 520, 360 420, 330 320 Z" fill="url(#gSleeve)"/>
  <g filter="url(#fTex)">
    <!-- frame -->
    <path d="M14 206 H 250 L 256 236 H 30 Q 14 236 14 222 Z" fill="url(#gP)"/>
    <rect x="40" y="228" width="80" height="8" fill="#0d0e0d"/>
    <!-- trigger guard -->
    <path d="M140 234 Q 140 282 178 282 L 226 282 L 232 234 L 220 234 L 216 270 L 180 270 Q 154 270 154 234 Z" fill="#1a1b19"/>
    <path d="M190 236 Q 186 252 194 264" stroke="#0b0c0b" stroke-width="6" fill="none" stroke-linecap="round"/>
    <!-- grip -->
    <path d="M214 230 L 296 222 Q 306 222 308 232 L 340 356 Q 344 372 328 374 L 268 380 Q 254 381 252 366 Z" fill="url(#gP)"/>
    <path d="M224 240 L 290 234 L 318 350 L 264 356 Z" fill="url(#pGrip)"/>
    <rect x="254" y="368" width="84" height="14" rx="4" fill="#0e0f0e" transform="rotate(-6 296 375)"/>
    <!-- slide -->
    <path d="M6 162 Q 0 162 0 172 V 202 Q 0 210 8 210 H 304 Q 312 210 312 202 V 168 Q 312 160 304 160 Z" fill="url(#gM)"/>
    <rect x="0" y="160" width="312" height="5" fill="#9aa3ac" opacity=".35"/>
    <g fill="#0a0b0c">${[0,1,2,3,4,5,6].map(i=>`<rect x="${238+i*9}" y="168" width="4" height="36" rx="1"/>`).join('')}</g>
    <rect id="eject" x="120" y="163" width="66" height="16" rx="2" fill="#060707"/>
    <circle cx="4" cy="186" r="7" fill="#050505"/>
    <rect x="10" y="150" width="14" height="12" rx="2" fill="url(#gM)"/>
    <rect x="276" y="148" width="26" height="14" rx="2" fill="url(#gM)"/>
  </g>
  <!-- two-hand grip -->
  <path d="M232 230 C 276 214, 330 232, 352 288 C 372 340, 350 392, 300 404 L 250 380 C 262 350, 250 320, 236 300 C 222 282, 214 248, 232 230 Z" fill="url(#gGlove)"/>
  <path d="M180 286 C 200 262, 248 262, 272 284 C 296 306, 296 346, 266 362 C 236 378, 196 366, 182 340 C 172 322, 170 300, 180 286 Z" fill="url(#gGlove)"/>
  <path d="M188 298 q 34 -8 70 4 M186 318 q 36 -6 74 6 M190 338 q 32 -4 66 8" stroke="#57564e" stroke-width="3" fill="none" opacity=".55"/>
  <path d="M300 404 C 340 480, 380 560, 420 660 L 640 640 C 560 540, 470 430, 352 288 Z" fill="url(#gSleeve)"/>
  ${flash(-6, 186, 0.85)}
</g>
</svg>`;

// ---------------- ADS views (aim point = 200,60 in a 400x400 box) ----------------
export const RIFLE_ADS = `
<svg viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg">${DEFS}
  <g class="mflash" style="opacity:0"><circle cx="200" cy="40" r="90" fill="url(#gFlash)"/></g>
  <g filter="url(#fTex)">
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
  <g filter="url(#fTex)">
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
