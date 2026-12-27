// Draws every app icon into public/icons. Each one is its own picture; only the outline, the shadow and the lit edge are shared.
//   node scripts/icons.mts
import { writeFileSync, mkdirSync } from "node:fs";
const f = (n: number /*§*/) => +n.toFixed(2),
  many = (n: number /*§*/, fn: (i: number) => string /*§*/) => Array.from({ length: n }, (_, i) => fn(i)).join(""),
  at = (cx: number /*§*/, cy: number /*§*/, r: number /*§*/, deg: number /*§*/) => [
    f(cx + r * Math.cos((deg * Math.PI) / 180)),
    f(cy + r * Math.sin((deg * Math.PI) / 180)),
  ];
/* a rounded square with corners that flow into the sides */
const SQ =
  "M" +
  Array.from({ length: 96 }, (_, i) => {
    const t = (i / 96) * 2 * Math.PI,
      c = Math.cos(t),
      s = Math.sin(t);
    return f(64 + 54 * Math.sign(c) * Math.abs(c) ** 0.42) + " " + f(61 + 54 * Math.sign(s) * Math.abs(s) ** 0.42);
  }).join("L") +
  "Z";
const lin = (id: string /*§*/, stops: (string | number)[][] /*§*/, d = "0 0 0 1") => {
  const [a, b, c, e] = d.split(" ");
  return `<linearGradient id="${id}" x1="${a}" y1="${b}" x2="${c}" y2="${e}">${st(stops)}</linearGradient>`;
};
const rad = (id: string /*§*/, stops: (string | number)[][] /*§*/, cx = 0.5, cy = 0.5, r = 0.5) =>
  `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${st(stops)}</radialGradient>`;
const st = (l: (string | number)[][] /*§*/) =>
  l.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a == null ? "" : ` stop-opacity="${a}"`}/>`).join("");
const blur = (id: string /*§*/, n: number /*§*/) =>
  `<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${n}"/></filter>`;
const drop = (id: string /*§*/, y: number /*§*/, n: number /*§*/, a: number /*§*/) =>
  `<filter id="${id}" x="-40%" y="-40%" width="180%" height="190%"><feDropShadow dx="0" dy="${y}" stdDeviation="${n}" flood-color="#000" flood-opacity="${a}"/></filter>`;
const arc = (cx: number /*§*/, cy: number /*§*/, r: number /*§*/, a: number /*§*/, b: number /*§*/) => {
  const p = at(cx, cy, r, a),
    q = at(cx, cy, r, b);
  return `M${p}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${q}`;
};
const gear = (cx: number /*§*/, cy: number /*§*/, n: number /*§*/, r1: number /*§*/, r2: number /*§*/, hole: number /*§*/) => {
  let d = "";
  for (let i = 0; i < n; i++) {
    const s = 360 / n,
      a = i * s;
    d +=
      (i ? "L" : "M") +
      at(cx, cy, r1, a - s * 0.3) +
      "L" +
      at(cx, cy, r2, a - s * 0.17) +
      `A${r2} ${r2} 0 0 1 ` +
      at(cx, cy, r2, a + s * 0.17) +
      "L" +
      at(cx, cy, r1, a + s * 0.3) +
      `A${r1} ${r1} 0 0 1 ` +
      at(cx, cy, r1, a + s * 0.7);
  }
  return d + `ZM${cx + hole} ${cy}A${hole} ${hole} 0 1 0 ${cx - hole} ${cy}A${hole} ${hole} 0 1 0 ${cx + hole} ${cy}Z`;
};
const screw = (x: number /*§*/, y: number /*§*/, r = 3.2, a = 30) =>
  `<g transform="translate(${x} ${y}) rotate(${a})"><circle r="${r}" fill="#5c6672"/><circle r="${r}" cy="-.5" fill="#c9d1da"/><path d="M${-r + 1} -.5H${r - 1}" stroke="#5c6672" stroke-width="1.1"/></g>`;

const ICON = {
  /* a pulse on a dark instrument, with its live dot */
  monitor: [
    lin("a", [
      [0, "#2b3a55"],
      [1, "#0a1020"],
    ]) +
      lin("g", [
        [0, "#1b2b44"],
        [1, "#060b16"],
      ]) +
      lin(
        "l",
        [
          [0, "#2de2ff"],
          [0.55, "#4bffb0"],
          [1, "#d6ff5c"],
        ],
        "0 0 1 0",
      ) +
      lin("u", [
        [0, "#3df5c4", 0.5],
        [1, "#3df5c4", 0],
      ]) +
      lin("m", [
        [0, "#f4f7fb"],
        [0.5, "#8e9bb0"],
        [1, "#cfd7e4"],
      ]) +
      blur("b", 2.6),
    `<rect x="19" y="23" width="90" height="66" rx="13" fill="url(#m)"/><rect x="22" y="26" width="84" height="60" rx="10.5" fill="url(#g)"/><g stroke="#7fb6ff" stroke-opacity=".17" stroke-width=".9">${many(6, (i) => `<path d="M${34 + i * 12} 26V86"/>`)}${many(4, (i) => `<path d="M22 ${38 + i * 12}H106"/>`)}</g>
     <path d="M22 60H41L47 51L53 66L62 33L72 79L79 54L84 60H106V86H22Z" fill="url(#u)"/><path d="M24 60H41L47 51L53 66L62 33L72 79L79 54L84 60H97" fill="none" stroke="url(#l)" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" filter="url(#b)" opacity=".75"/><path d="M24 60H41L47 51L53 66L62 33L72 79L79 54L84 60H97" fill="none" stroke="url(#l)" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="98" cy="60" r="6.500" fill="#d6ff5c" opacity=".3"/><circle cx="98" cy="60" r="3.300" fill="#fbffe6"/>
     <path d="M22 40Q22 26 35 26H94Q60 32 40 60L22 72Z" fill="#fff" opacity=".07"/>${many(5, (i) => `<rect x="${24 + i * 9}" y="96" width="6" height="${5}" rx="1.500" fill="${["#4bffb0", "#4bffb0", "#4bffb0", "#ffd15c", "#3a4a66"][i]}"/>`)}<circle cx="97" cy="98.500" r="5.500" fill="url(#m)"/><circle cx="97" cy="98.500" r="3.700" fill="#3a465c"/><path d="M97 98.500L99.300 95.800" stroke="#fff" stroke-width="1.400" stroke-linecap="round"/>`,
  ],
  /* a clock whose rim is the day: calm, a deploy, trouble */
  timeline: [
    lin("a", [
      [0, "#ffb457"],
      [0.55, "#f0783a"],
      [1, "#a8371f"],
    ]) +
      rad(
        "f",
        [
          [0, "#fffdf6"],
          [0.75, "#f8ecd4"],
          [1, "#e2c89b"],
        ],
        0.45,
        0.35,
        0.7,
      ) +
      lin("r", [
        [0, "#7a2a16"],
        [1, "#4a140c"],
      ]) +
      drop("d", 1.4, 1.2, 0.35),
    `<circle cx="64" cy="62" r="44" fill="#ffd9a0" opacity=".22"/><circle cx="64" cy="62" r="40" fill="url(#r)"/><g fill="none" stroke-width="7" stroke-linecap="round"><path d="${arc(64, 62, 35.5, -84, 22)}" stroke="#58d18a"/><path d="${arc(64, 62, 35.5, 36, 92)}" stroke="#4aa8ff"/><path d="${arc(64, 62, 35.5, 106, 128)}" stroke="#ff5a4d"/><path d="${arc(64, 62, 35.5, 142, 206)}" stroke="#58d18a" opacity=".75"/></g>
     <path d="M29.500 47L25 31.500L41.500 34Z" fill="#fff3d9" filter="url(#d)"/><circle cx="64" cy="62" r="27.500" fill="url(#f)" filter="url(#d)"/><g stroke="#8a5a30" stroke-linecap="round">${many(
       12,
       (i) => {
         const [x, y] = at(64, 62, 24, i * 30),
           [a, b] = at(64, 62, i % 3 ? 22 : 19.5, i * 30);
         return `<path d="M${x} ${y}L${a} ${b}" stroke-width="${i % 3 ? 1.3 : 2.2}"/>`;
       },
     )}</g>
     <g stroke-linecap="round" filter="url(#d)"><path d="M64 62L53 53.500" stroke="#3b2417" stroke-width="4"/><path d="M64 62V44.500" stroke="#3b2417" stroke-width="3"/><path d="M64 62L77 70" stroke="#e8452f" stroke-width="1.700"/></g><circle cx="64" cy="62" r="3.300" fill="#e8452f"/><circle cx="64" cy="62" r="1.300" fill="#fff"/>`,
  ],
  /* a glass bubble with a spark, floating in colour */
  ask: [
    lin(
      "a",
      [
        [0, "#5b2bff"],
        [0.5, "#b72ce8"],
        [1, "#ff5f7a"],
      ],
      "0 0 1 1",
    ) +
      rad("c1", [
        [0, "#36d8ff", 0.95],
        [1, "#36d8ff", 0],
      ]) +
      rad("c2", [
        [0, "#ffd36b", 0.95],
        [1, "#ffd36b", 0],
      ]) +
      rad("c3", [
        [0, "#ff4fd0", 0.9],
        [1, "#ff4fd0", 0],
      ]) +
      lin("w", [
        [0, "#fff", 0.95],
        [1, "#fff", 0.62],
      ]) +
      lin(
        "s",
        [
          [0, "#7a3cff"],
          [1, "#ff4f8d"],
        ],
        "0 0 1 1",
      ) +
      drop("d", 3, 3.5, 0.28),
    `<g clip-path="url(#q)"><circle cx="24" cy="30" r="46" fill="url(#c1)"/><circle cx="106" cy="104" r="50" fill="url(#c2)"/><circle cx="100" cy="24" r="40" fill="url(#c3)"/></g>
     <path d="M64 26C87 26 103 40.500 103 58.500S87 91 64 91C59.500 91 55 90.400 51 89.300C46.500 94.500 39.500 98.600 32.500 99C35.800 95 37 89.500 36.300 83.200C29.300 77.300 25 68.600 25 58.500C25 40.500 41 26 64 26Z" fill="url(#w)" filter="url(#d)"/><path d="M64 28.500C85 28.500 100 41.500 100.500 57C94 45 80 38 63 38S34 45 27.500 57C28 41.500 43 28.500 64 28.500Z" fill="#fff" opacity=".85"/>
     <path d="M60 39C62.300 51.500 66.500 55.700 79 58C66.500 60.300 62.300 64.500 60 77C57.700 64.500 53.500 60.300 41 58C53.500 55.700 57.700 51.500 60 39Z" fill="url(#s)"/><path d="M81.500 64.500C82.500 70 84.300 71.800 89.800 72.800C84.300 73.800 82.500 75.600 81.500 81.100C80.500 75.600 78.700 73.800 73.200 72.800C78.700 71.800 80.500 70 81.500 64.500Z" fill="#ff5fa0"/><circle cx="83" cy="46" r="2.800" fill="#8d4bff"/>`,
  ],
  /* a rocket leaving at dusk */
  apps: [
    lin("a", [
      [0, "#1b1f5e"],
      [0.45, "#6a2f9c"],
      [0.75, "#f0627a"],
      [1, "#ffc27a"],
    ]) +
      lin(
        "h",
        [
          [0, "#fff"],
          [0.55, "#e9eef7"],
          [1, "#a8b3cc"],
        ],
        "0 0 1 0",
      ) +
      lin(
        "n",
        [
          [0, "#ff7a5c"],
          [1, "#c92a3c"],
        ],
        "0 0 1 0",
      ) +
      lin("fl", [
        [0, "#fff7c2"],
        [0.4, "#ffc53d"],
        [1, "#ff5a2b", 0],
      ]) +
      rad(
        "w",
        [
          [0, "#bfeaff"],
          [0.6, "#3f8fe0"],
          [1, "#1c3f86"],
        ],
        0.35,
        0.3,
        0.8,
      ) +
      blur("b", 3),
    `<g clip-path="url(#q)"><g fill="#fff">${[
      [26, 26, 1.2],
      [42, 18, 0.9],
      [94, 22, 1.3],
      [104, 40, 0.9],
      [22, 48, 0.8],
      [88, 48, 1],
      [34, 38, 0.7],
      [108, 58, 0.8],
    ]
      .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" opacity=".85"/>`)
      .join(
        "",
      )}</g><circle cx="98" cy="30" r="0"/><path d="M0 99C22 90 40 95 64 94S108 88 130 98V130H0Z" fill="#3a1b52"/><path d="M0 107C30 100 60 104 130 102V130H0Z" fill="#24103a"/>
     <path d="M57 72H71L80 124H48Z" fill="url(#fl)" filter="url(#b)"/><g fill="#fff"><circle cx="40" cy="108" r="11" opacity=".9"/><circle cx="54" cy="112" r="12"/><circle cx="74" cy="112" r="12"/><circle cx="89" cy="108" r="11" opacity=".9"/><circle cx="26" cy="113" r="8" opacity=".7"/><circle cx="102" cy="113" r="8" opacity=".7"/></g></g>
     <path d="M52 62L38 78V89L53 81Z" fill="#b3233a"/><path d="M76 62L90 78V89L75 81Z" fill="#8c1730"/><path d="M57 82H71L68.500 90H59.500Z" fill="#4a5169"/><path d="M59.500 90H68.500L64 107Z" fill="#fff1a8"/><path d="M64 19C75 28 79 41 79 54C79 65 76 75 73.500 83H54.500C52 75 49 65 49 54C49 41 53 28 64 19Z" fill="url(#h)"/><path d="M64 19C71 24.700 75 32 77.200 39.500H50.800C53 32 57 24.700 64 19Z" fill="url(#n)"/><path d="M50.200 67H77.800L76.500 72.500H51.500Z" fill="#d6344a"/>
     <circle cx="64" cy="53" r="8.200" fill="#8f9bb6"/><circle cx="64" cy="53" r="6.200" fill="url(#w)"/><path d="M60 51.500A4.500 4.500 0 0 1 64 48.700" stroke="#fff" stroke-width="1.600" fill="none" stroke-linecap="round"/><path d="M61.500 70H66.500V89H61.500Z" fill="#b3233a"/>`,
  ],
  /* freight on the quay, one hanging from the crane */
  containers: [
    lin("a", [
      [0, "#9fe0ff"],
      [0.6, "#3fa7e6"],
      [1, "#1468b3"],
    ]) +
      lin("r", [
        [0, "#ff7d5c"],
        [1, "#cf3a2b"],
      ]) +
      lin("y", [
        [0, "#ffd75e"],
        [1, "#eda01f"],
      ]) +
      lin("t", [
        [0, "#3fd2b8"],
        [1, "#138b7c"],
      ]) +
      lin("p", [
        [0, "#6f86ff"],
        [1, "#3a46c4"],
      ]) +
      lin("sea", [
        [0, "#0f5596"],
        [1, "#0a3566"],
      ]) +
      drop("d", 1.5, 1.3, 0.3),
    (() => {
      const box = (x: number /*§*/, y: number /*§*/, w: number /*§*/, h: number /*§*/, c: string /*§*/, tag?: number /*§*/) =>
        `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2.200" fill="url(#${c})"/><g fill="#000" opacity=".16">${many(Math.floor((w - 8) / 5.5), (i) => `<rect x="${f(x + 5 + i * 5.5)}" y="${y + 4}" width="2.200" height="${h - 8}" rx=".8"/>`)}</g><rect x="${x}" y="${y}" width="${w}" height="2.600" rx="1.300" fill="#fff" opacity=".45"/><rect x="${x}" y="${y + h - 2.6}" width="${w}" height="2.600" rx="1.300" fill="#000" opacity=".22"/>${tag ? `<rect x="${x + 5}" y="${y + 7}" width="13" height="6" rx="1.200" fill="#fff" opacity=".92"/>` : ""}</g>`;
      return `<g clip-path="url(#q)"><circle cx="30" cy="34" r="11" fill="#fff" opacity=".55"/><circle cx="43" cy="37" r="8" fill="#fff" opacity=".45"/><rect y="97" width="128" height="40" fill="url(#sea)"/><path d="M8 103Q18 99.500 28 103T48 103T68 103T88 103T108 103T128 103" stroke="#5fb8ee" stroke-width="1.800" fill="none" opacity=".7"/></g><g stroke="#2b3b55" stroke-width="3.400"><path d="M14 21H114" stroke="#ffb52e" stroke-width="6"/><path d="M14 24.600H114" stroke="#c47c09" stroke-width="1.600"/></g><rect x="65" y="16" width="20" height="10" rx="2.500" fill="#33435e"/><path d="M75 26V33M75 33L60 43M75 33L90 43" stroke="#25324a" stroke-width="1.900" fill="none"/>
       <g filter="url(#d)">${box(52, 42, 46, 18, "r", 1)}</g><g filter="url(#d)">${box(20, 80, 44, 18, "p", 1)}${box(66, 80, 44, 18, "t")}${box(20, 61, 27, 18, "y")}</g><rect x="14" y="98" width="100" height="4" rx="1" fill="#3d4a61"/>`;
    })(),
  ],
  /* a roll of printed lines */
  logs: [
    lin("a", [
      [0, "#4b5a78"],
      [1, "#1c2336"],
    ]) +
      lin("p", [
        [0, "#fffdf6"],
        [1, "#efe6d2"],
      ]) +
      lin("c", [
        [0, "#d9cdb2"],
        [0.35, "#fffaf0"],
        [0.7, "#cfc2a4"],
        [1, "#a3957a"],
      ]) +
      lin("m", [
        [0, "#8a97b3"],
        [0.5, "#dfe6f2"],
        [1, "#6d7992"],
      ]) +
      drop("d", 2.5, 2.5, 0.4),
    `<rect x="22" y="22" width="84" height="15" rx="7.500" fill="#0c1120"/><g filter="url(#d)"><path d="M32 30H96V100L90.700 95L85.300 100L80 95L74.700 100L69.300 95L64 100L58.700 95L53.300 100L48 95L42.700 100L37.300 95L32 100Z" fill="url(#p)"/></g><path d="M32 30H96V37H32Z" fill="#000" opacity=".13"/><rect x="26" y="24" width="76" height="10" rx="5" fill="url(#c)"/><rect x="19" y="21.500" width="10" height="15" rx="3.500" fill="url(#m)"/><rect x="99" y="21.500" width="10" height="15" rx="3.500" fill="url(#m)"/>
     ${(
       [
         ["#2fae6b", 38],
         ["#2fae6b", 30],
         ["#e9a21b", 42],
         ["#2fae6b", 26],
         ["#e5483c", 40],
         ["#2fae6b", 34],
         ["#3b8ff0", 22],
       ] as [string, number][]
     )
       .map(
         ([c, w], i) =>
           `<circle cx="40" cy="${45 + i * 7.2}" r="2.100" fill="${c}"/><rect x="46" y="${f(43.4 + i * 7.2)}" width="${w}" height="3.200" rx="1.600" fill="${c === "#e5483c" ? "#e5483c" : "#6f6a5d"}" opacity="${c === "#e5483c" ? 0.85 : 0.5}"/>`,
       )
       .join("")}<rect x="33" y="70.500" width="62" height="7" fill="#e5483c" opacity=".12"/>`,
  ],
  /* the world with a page going round it */
  sites: [
    lin("a", [
      [0, "#12305f"],
      [1, "#050c1f"],
    ]) +
      rad(
        "o",
        [
          [0, "#8be9ff"],
          [0.45, "#2b96ec"],
          [1, "#0a3a94"],
        ],
        0.35,
        0.28,
        0.85,
      ) +
      lin("l", [
        [0, "#9df07c"],
        [1, "#2c9c56"],
      ]) +
      rad("h", [
        [0.78, "#6fd0ff", 0],
        [0.84, "#6fd0ff", 0.55],
        [1, "#6fd0ff", 0],
      ]) +
      lin(
        "rg",
        [
          [0, "#ffd36b"],
          [1, "#ff7f50"],
        ],
        "0 0 1 0",
      ) +
      drop("d", 1.5, 1.5, 0.4) +
      `<clipPath id="e"><circle cx="64" cy="62" r="34"/></clipPath>`,
    `<g fill="#fff">${[
      [22, 28],
      [36, 18],
      [104, 34],
      [98, 20],
      [24, 92],
      [108, 88],
      [92, 104],
    ]
      .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 2 ? 0.9 : 1.3}" opacity=".8"/>`)
      .join(
        "",
      )}</g><path d="M22 84C12 74 40 47 72 35S116 28 109 43" fill="none" stroke="url(#rg)" stroke-width="3" opacity=".45"/><circle cx="64" cy="62" r="42" fill="url(#h)"/><circle cx="64" cy="62" r="34" fill="url(#o)"/>
     <g clip-path="url(#e)"><path d="M36 38C46 30 58 30 62 35C66 41 56 43 55 49C54 56 45 55 43 62C41 69 48 71 50 78C52 86 45 92 41 86C36 78 26 68 26 56C26 48 30 42 36 38Z" fill="url(#l)"/><path d="M74 41C83 36 96 42 100 54C101 62 95 63 91 60C86 57 83 62 77 58C71 53 68 45 74 41Z" fill="url(#l)"/><path d="M71 70C79 66 90 69 90 77C89 86 78 95 71 94C65 91 70 85 68 80C66 76 67 72 71 70Z" fill="url(#l)"/><g fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1"><ellipse cx="64" cy="62" rx="15" ry="34"/><path d="M30 62H98M34 46H94M34 78H94"/></g><path d="M98 62A34 34 0 0 1 40 86C70 92 88 74 86 36A34 34 0 0 1 98 62Z" fill="#021033" opacity=".38"/></g>
     <path d="M22 84C32 94 72 84 94 65C106 54 113 47 109 43" fill="none" stroke="url(#rg)" stroke-width="3.400" stroke-linecap="round"/><g transform="translate(68 71) rotate(-14)" filter="url(#d)"><rect width="36" height="26" rx="4" fill="#fff"/><path d="M0 4A4 4 0 0 1 4 0H32A4 4 0 0 1 36 4V8H0Z" fill="#dfe6f3"/><circle cx="4.500" cy="4.200" r="1.400" fill="#ff5f57"/><circle cx="8.700" cy="4.200" r="1.400" fill="#febc2e"/><circle cx="12.900" cy="4.200" r="1.400" fill="#28c840"/><rect x="4" y="12" width="13" height="10" rx="1.500" fill="#ff9d5c"/><path d="M20.500 13.600H32M20.500 17.200H32M20.500 20.800H27" stroke="#a9b4c8" stroke-width="1.700" stroke-linecap="round"/></g>`,
  ],
  /* three drums of data, lit from inside */
  databases: [
    lin("a", [
      [0, "#0f4a43"],
      [1, "#04201f"],
    ]) +
      lin(
        "b",
        [
          [0, "#0d8f78"],
          [0.25, "#5ff0c8"],
          [0.6, "#17a589"],
          [1, "#065f55"],
        ],
        "0 0 1 0",
      ) +
      rad(
        "t",
        [
          [0, "#e9fff7"],
          [0.55, "#8ff5d6"],
          [1, "#2fc9a5"],
        ],
        0.45,
        0.4,
        0.7,
      ) +
      lin(
        "g",
        [
          [0, "#1df2c1", 0],
          [0.5, "#1df2c1", 0.55],
          [1, "#1df2c1", 0],
        ],
        "0 0 1 0",
      ) +
      blur("b1", 5) +
      drop("d", 2, 2, 0.4),
    `<ellipse cx="64" cy="98" rx="42" ry="9" fill="#1df2c1" opacity=".35" filter="url(#b1)"/>${[70, 48, 26].map((y, i) => `<g filter="url(#d)"><path d="M29 ${y + 8}V${y + 20}C29 ${y + 26} 44.700 ${y + 31} 64 ${y + 31}S99 ${y + 26} 99 ${y + 20}V${y + 8}Z" fill="url(#b)"/><path d="M29 ${y + 17}V${y + 20}C29 ${y + 26} 44.700 ${y + 31} 64 ${y + 31}S99 ${y + 26} 99 ${y + 20}V${y + 17}C99 ${y + 23} 83.300 ${y + 28} 64 ${y + 28}S29 ${y + 23} 29 ${y + 17}Z" fill="#023a35" opacity=".5"/><ellipse cx="64" cy="${y + 8}" rx="35" ry="11" fill="${i === 2 ? "url(#t)" : "#0b6f61"}"/></g>${many(3, (k) => `<circle cx="${80 + k * 5.5}" cy="${f(y + 24.5 - k * 1.5)}" r="1.700" fill="${["#fff7b0", "#c9ffe9", i === 1 ? "#ff9d6b" : "#c9ffe9"][k]}"/>`)}`).join("")}
     <ellipse cx="64" cy="34" rx="24" ry="6.700" fill="none" stroke="#0c8a72" stroke-width="1.500" opacity=".6"/><ellipse cx="64" cy="34" rx="13" ry="3.400" fill="none" stroke="#0c8a72" stroke-width="1.500" opacity=".6"/><ellipse cx="64" cy="34" rx="3.800" ry="1.400" fill="#0c8a72"/><path d="M36 41V96" stroke="#fff" stroke-width="3" opacity=".25" stroke-linecap="round"/>`,
  ],
  /* a real little screen, not a picture of a prompt */
  terminal: [
    lin("a", [
      [0, "#f3f5f8"],
      [0.5, "#b9c1cd"],
      [1, "#7d8796"],
    ]) +
      lin("s", [
        [0, "#1a2320"],
        [1, "#050807"],
      ]) +
      rad(
        "gl",
        [
          [0, "#3dff9a", 0.22],
          [1, "#3dff9a", 0],
        ],
        0.3,
        0.25,
        0.9,
      ) +
      blur("b", 1.6),
    `<path d="${SQ}" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="1.500" transform="translate(4.500 4.300) scale(.93)"/><rect x="18" y="17" width="92" height="84" rx="15" fill="#5a6473"/><rect x="19.500" y="18.500" width="89" height="82" rx="13.500" fill="url(#s)"/><rect x="19.500" y="18.500" width="89" height="82" rx="13.500" fill="url(#gl)"/><g fill="#fff" opacity=".03">${many(20, (i) => `<rect x="19.500" y="${20 + i * 4}" width="89" height="1.700"/>`)}</g>
     <g stroke="#48ff9c" fill="none" stroke-linecap="round" stroke-linejoin="round"><g filter="url(#b)" opacity=".8" stroke-width="7"><path d="M34 38L48 50L34 62"/></g><path d="M34 38L48 50L34 62" stroke-width="6"/></g><rect x="55" y="57" width="21" height="6.500" rx="2" fill="#48ff9c"/><g opacity=".85"><rect x="33" y="75" width="26" height="4" rx="2" fill="#5ec8ff"/><rect x="63" y="75" width="15" height="4" rx="2" fill="#ffd166"/><rect x="33" y="85" width="13" height="4" rx="2" fill="#ff8fa3"/><rect x="50" y="85" width="34" height="4" rx="2" fill="#7e8f89"/></g><path d="M33 18.500H95A13.500 13.500 0 0 1 108.500 32V38C80 33 50 40 19.500 62V32A13.500 13.500 0 0 1 33 18.500Z" fill="#fff" opacity=".07"/>`,
  ],
  /* a drawer with papers standing in it */
  files: [
    lin("a", [
      [0, "#fff7e6"],
      [1, "#f1d9ab"],
    ]) +
      lin("bk", [
        [0, "#2b7de0"],
        [1, "#1c55ad"],
      ]) +
      lin("fr", [
        [0, "#7cc4ff"],
        [1, "#2f86ea"],
      ]) +
      drop("d", 2, 2, 0.28) +
      drop("e", 1, 1, 0.22),
    `<g filter="url(#d)"><path d="M23 40A6 6 0 0 1 29 34H49C52 34 53 35 55 37.500L57.500 41H99A6 6 0 0 1 105 47V88H23Z" fill="url(#bk)"/></g><g filter="url(#e)"><g transform="rotate(-6 50 50)"><rect x="33" y="27" width="37" height="48" rx="3" fill="#fff"/><rect x="38" y="33" width="27" height="14" rx="2" fill="#ffb35c"/><path d="M38 44L46 38L52 43L58 36.500L65 44V45A2 2 0 0 1 63 47H40A2 2 0 0 1 38 45Z" fill="#e06b3b"/></g><g transform="rotate(5 78 50)"><rect x="59" y="24" width="36" height="50" rx="3" fill="#fdfefe"/><path d="M65 32H88M65 37.500H88M65 43H80" stroke="#9fb0c8" stroke-width="2.300" stroke-linecap="round"/><rect x="86" y="24" width="9" height="9" fill="#d6e2f3"/></g><rect x="46" y="33" width="35" height="40" rx="3" fill="#e9fbef"/><path d="M52 40H74M52 45H70" stroke="#52b77d" stroke-width="2.300" stroke-linecap="round"/></g>
     <g filter="url(#d)"><path d="M18.500 57A5.500 5.500 0 0 1 24 51.500H104A5.500 5.500 0 0 1 109.500 57L106 93A7 7 0 0 1 99 99H29A7 7 0 0 1 22 93Z" fill="url(#fr)"/></g><path d="M24 53H104A4 4 0 0 1 108 57V58H20V57A4 4 0 0 1 24 53Z" fill="#fff" opacity=".45"/><rect x="48" y="69" width="32" height="13" rx="3" fill="#fff" opacity=".92"/><path d="M53 75.500H75" stroke="#7aa7de" stroke-width="2.400" stroke-linecap="round"/>`,
  ],
  /* a rev counter near its red end */
  activity: [
    lin("a", [
      [0, "#ff8a5b"],
      [0.5, "#e8402f"],
      [1, "#8f1424"],
    ]) +
      rad(
        "f",
        [
          [0, "#3a3f4d"],
          [0.8, "#15171f"],
          [1, "#0a0b10"],
        ],
        0.5,
        0.35,
        0.7,
      ) +
      lin("m", [
        [0, "#fff"],
        [0.45, "#9aa3b2"],
        [1, "#e6ebf2"],
      ]) +
      lin("nd", [
        [0, "#ff8c5a"],
        [1, "#ff2d3f"],
      ]) +
      drop("d", 1.5, 1.5, 0.5),
    `<circle cx="64" cy="62" r="44" fill="url(#m)" filter="url(#d)"/><circle cx="64" cy="62" r="40" fill="url(#f)"/><g fill="none" stroke-width="5"><path d="${arc(64, 62, 33, 135, 255)}" stroke="#35d07f"/><path d="${arc(64, 62, 33, 259, 330)}" stroke="#ffc53d"/><path d="${arc(64, 62, 33, 334, 405)}" stroke="#ff4a3d"/></g><g stroke="#fff" stroke-linecap="round">${many(
      28,
      (i) => {
        const a = 135 + i * 10,
          [x, y] = at(64, 62, 28.5, a),
          [p, q] = at(64, 62, i % 3 ? 26 : 23, a);
        return `<path d="M${x} ${y}L${p} ${q}" stroke-width="${i % 3 ? 0.9 : 2}" opacity="${i % 3 ? 0.5 : 1}"/>`;
      },
    )}</g>
     <rect x="50" y="80" width="28" height="11" rx="3" fill="#05060a" stroke="#4b5261" stroke-width="1"/><g fill="#ff7a4d">${many(5, (i) => `<rect x="${53.5 + i * 4.5}" y="${f(88 - 1.5 - i * 1)}" width="3" height="${f(2.5 + i * 1)}" rx=".7"/>`)}</g><g filter="url(#d)"><path d="M${at(64, 62, 9, 130)}L${at(64, 62, 4, 40)}L${at(64, 62, 31, 310)}L${at(64, 62, 4, 220)}Z" fill="url(#nd)"/></g><circle cx="64" cy="62" r="7.500" fill="url(#m)"/><circle cx="64" cy="62" r="4" fill="#3a3f4d"/><path d="M28 48A40 40 0 0 1 96 38C80 34 50 36 28 48Z" fill="#fff" opacity=".12"/>`,
  ],
  /* a clockwork that keeps turning */
  services: [
    lin("a", [
      [0, "#5e4b8b"],
      [1, "#231a40"],
    ]) +
      lin(
        "g1",
        [
          [0, "#ffe39a"],
          [0.5, "#e2a63a"],
          [1, "#8f5a12"],
        ],
        "0 0 1 1",
      ) +
      lin(
        "g2",
        [
          [0, "#f4f7fb"],
          [0.5, "#a9b4c6"],
          [1, "#5c6679"],
        ],
        "0 0 1 1",
      ) +
      lin(
        "g3",
        [
          [0, "#ffb18a"],
          [0.5, "#d9713f"],
          [1, "#7d3416"],
        ],
        "0 0 1 1",
      ) +
      drop("d", 2, 1.8, 0.5),
    `<g clip-path="url(#q)"><g stroke="#fff" stroke-opacity=".06" stroke-width="1.200" fill="none">${many(9, (i) => `<circle cx="34" cy="92" r="${12 + i * 12}"/>`)}</g></g><path fill-rule="evenodd" d="${gear(84, 82, 10, 17, 22.5, 6)}" fill="url(#g2)" filter="url(#d)"/><circle cx="84" cy="82" r="11.500" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.500"/>
     <path fill-rule="evenodd" d="${gear(92, 38, 9, 11, 15.5, 4)}" fill="url(#g3)" filter="url(#d)"/><path fill-rule="evenodd" d="${gear(48, 52, 14, 25.5, 32, 8)}" fill="url(#g1)" filter="url(#d)"/><circle cx="48" cy="52" r="20" fill="none" stroke="#7a4b0d" stroke-opacity=".55" stroke-width="1.600"/><g fill="#3a2a57">${many(
       5,
       (i) => {
         const [x, y] = at(48, 52, 14, i * 72 - 90);
         return `<circle cx="${x}" cy="${y}" r="3.500"/>`;
       },
     )}</g><circle cx="48" cy="52" r="8" fill="#ffefc2"/>${screw(48, 52, 5)}${screw(84, 82, 4, 70)}${screw(92, 38, 2.8, 10)}`,
  ],
  /* the inside of a hard disk */
  storage: [
    lin("a", [
      [0, "#dfe5ee"],
      [0.5, "#a7b1c1"],
      [1, "#667184"],
    ]) +
      rad("p", [
        [0, "#8d97a8"],
        [0.3, "#f7f9fc"],
        [0.62, "#b4bdcc"],
        [0.86, "#eef2f8"],
        [1, "#838da0"],
      ]) +
      lin(
        "sh1",
        [
          [0, "#5ad1ff", 0.75],
          [0.5, "#b98cff", 0.35],
          [1, "#ff9ec4", 0],
        ],
        "0 0 1 1",
      ) +
      lin("ar", [
        [0, "#58627a"],
        [1, "#20273a"],
      ]) +
      drop("d", 1.8, 1.8, 0.45) +
      blur("b", 2.5) +
      `<clipPath id="pl"><circle cx="58" cy="54" r="35"/></clipPath>`,
    `<rect x="17" y="15" width="94" height="93" rx="17" fill="#4a5468"/><rect x="18.500" y="17" width="91" height="90" rx="15.500" fill="#2a3245"/><circle cx="58" cy="54" r="36.500" fill="#131826"/><circle cx="58" cy="54" r="35" fill="url(#p)"/><g clip-path="url(#pl)"><path d="M58 54L20 22L46 8Z" fill="url(#sh1)" filter="url(#b)"/><path d="M58 54L96 84L70 100Z" fill="url(#sh1)" filter="url(#b)" opacity=".8"/></g><g fill="none" stroke="#6d788c" stroke-opacity=".35" stroke-width=".7">${many(4, (i) => `<circle cx="58" cy="54" r="${16 + i * 5}"/>`)}</g><circle cx="58" cy="54" r="10" fill="#59637a"/><circle cx="58" cy="53.300" r="8.500" fill="#dfe5ee"/>${many(
      3,
      (i) => {
        const [x, y] = at(58, 53.3, 5, i * 120 - 90);
        return `<circle cx="${x}" cy="${y}" r="1.300" fill="#59637a"/>`;
      },
    )}
     <g filter="url(#d)"><path d="M96 97L88 95L62 71.500L64.500 68.500L98 86Z" fill="url(#ar)"/><circle cx="94" cy="91" r="10" fill="url(#ar)"/></g><circle cx="94" cy="91" r="5.500" fill="#c8d0dd"/><circle cx="94" cy="91" r="2.200" fill="#59637a"/><rect x="58" y="65.500" width="8" height="5" rx="1.300" fill="#ffc53d" transform="rotate(40 62 68)"/>${screw(27, 26)}${screw(101, 26, 3.2, 80)}${screw(27, 98, 3.2, 120)}<rect x="37" y="95" width="26" height="5" rx="2.500" fill="#131826"/><circle cx="41" cy="97.500" r="1.500" fill="#4bffb0"/><circle cx="46.500" cy="97.500" r="1.500" fill="#4aa8ff"/>`,
  ],
  /* a layered shield with a keyhole */
  security: [
    lin("a", [
      [0, "#ff6f91"],
      [0.5, "#c2264f"],
      [1, "#5b0c2b"],
    ]) +
      lin("o", [
        [0, "#fff"],
        [0.5, "#c3ccdb"],
        [1, "#77839a"],
      ]) +
      lin("l", [
        [0, "#3f5fd8"],
        [1, "#1c2f86"],
      ]) +
      lin("r", [
        [0, "#5c7cf0"],
        [1, "#2b43a8"],
      ]) +
      lin("k", [
        [0, "#ffe9a8"],
        [1, "#e0a02f"],
      ]) +
      drop("d", 3, 3, 0.45),
    `<g clip-path="url(#q)" fill="none" stroke="#fff" stroke-opacity=".1" stroke-width="1.300">${many(7, (i) => `<circle cx="64" cy="60" r="${30 + i * 8}"/>`)}</g><path d="M64 18C73 25.500 85 29.500 97 30V57C97 79 83 95 64 103C45 95 31 79 31 57V30C43 29.500 55 25.500 64 18Z" fill="url(#o)" filter="url(#d)"/><path d="M64 26C72 32 81.500 35.300 90.500 36.200V57C90.500 75 79.500 88.500 64 95.800Z" fill="url(#l)"/><path d="M64 26C56 32 46.500 35.300 37.500 36.200V57C37.500 75 48.500 88.500 64 95.800Z" fill="url(#r)"/><path d="M64 30.500C57.500 35 49.500 38 41.500 39.300V50C50 44 57 42 64 41.500Z" fill="#fff" opacity=".2"/>
     <circle cx="64" cy="59" r="17" fill="#0f1c56" opacity=".35"/><circle cx="64" cy="58" r="16" fill="url(#k)"/><circle cx="64" cy="58" r="12.600" fill="none" stroke="#a86f12" stroke-opacity=".55" stroke-width="1.300"/><path d="M64 49.500A5.600 5.600 0 0 0 60.800 59.700L59 67.500H69L67.200 59.700A5.600 5.600 0 0 0 64 49.500Z" fill="#33260a"/>${many(
       4,
       (i) => {
         const [x, y] = at(64, 58, 14.3, i * 90 + 45);
         return `<circle cx="${x}" cy="${y}" r="1.100" fill="#7d5310"/>`;
       },
     )}`,
  ],
  /* a small mixing desk */
  settings: [
    lin("a", [
      [0, "#eef1f6"],
      [1, "#aab3c2"],
    ]) +
      lin("k", [
        [0, "#fff"],
        [1, "#c7cfdb"],
      ]) +
      rad(
        "kn",
        [
          [0, "#6b7689"],
          [0.7, "#2c3444"],
          [1, "#171c28"],
        ],
        0.4,
        0.3,
        0.8,
      ) +
      drop("d", 1.8, 1.6, 0.38),
    `<rect x="18" y="17" width="92" height="88" rx="16" fill="#fff" opacity=".55"/><rect x="18" y="17" width="92" height="88" rx="16" fill="none" stroke="#7e899c" stroke-opacity=".35"/>${(
      [
        ["#ff9f43", 38, 31],
        ["#3aa0ff", 52, 52],
        ["#34c98e", 66, 40],
      ] as [string, number, number][]
    )
      .map(([c, y, v], i) => {
        const x = 30 + i * 15;
        return `<rect x="${x - 2.5}" y="27" width="5" height="68" rx="2.500" fill="#8a95a8"/><rect x="${x - 2.5}" y="${y}" width="5" height="${95 - y}" rx="2.500" fill="${c}"/>${many(8, (k) => `<path d="M${x + 4.5} ${30 + k * 9}h2.300" stroke="#8a95a8" stroke-width="1"/>`)}<g filter="url(#d)"><rect x="${x - 6.5}" y="${y - 5}" width="13" height="10" rx="3" fill="url(#k)"/></g><path d="M${x - 4} ${y}h8" stroke="${c}" stroke-width="1.800" stroke-linecap="round"/>`;
      })
      .join("")}
     <g fill="none" stroke-width="3" stroke-linecap="round"><path d="${arc(90, 45, 17, 140, 400)}" stroke="#a3adbd"/><path d="${arc(90, 45, 17, 140, 300)}" stroke="#a56bff"/></g><circle cx="90" cy="45" r="12.500" fill="url(#kn)" filter="url(#d)"/><path d="M90 45L${at(90, 45, 10, 300)}" stroke="#fff" stroke-width="2.600" stroke-linecap="round"/><rect x="76.500" y="73" width="27" height="15" rx="7.500" fill="#34c759"/><circle cx="96" cy="80.500" r="6" fill="#fff" filter="url(#d)"/><circle cx="80" cy="97" r="2" fill="#ff5f57"/><circle cx="90" cy="97" r="2" fill="#febc2e"/><circle cx="100" cy="97" r="2" fill="#28c840"/>`,
  ],
  /* a page of code and the pencil on it */
  editor: [
    lin("a", [
      [0, "#5fd6c4"],
      [1, "#127a86"],
    ]) +
      lin("p", [
        [0, "#fff"],
        [1, "#eef2f6"],
      ]) +
      lin(
        "w",
        [
          [0, "#ffd35c"],
          [0.5, "#ffb11f"],
          [1, "#e08a00"],
        ],
        "0 0 1 0",
      ) +
      drop("d", 2.5, 2.5, 0.32),
    `<g filter="url(#d)"><rect x="27" y="20" width="66" height="82" rx="6" fill="url(#p)"/></g><rect x="27" y="20" width="12" height="82" rx="6" fill="#d7dfe8"/><rect x="34" y="20" width="5" height="82" fill="#d7dfe8"/>${many(9, (i) => `<rect x="30.500" y="${28.5 + i * 7.8}" width="5" height="2.400" rx="1.200" fill="#98a5b5"/>`)}${(
      [
        [0, 18, "#a24bdb", 14, "#2b8fe0"],
        [6, 26, "#e2574c"],
        [6, 12, "#2b8fe0", 20, "#2ea56b"],
        [12, 22, "#e8952a"],
        [12, 14, "#7a8799", 10, "#a24bdb"],
        [6, 9, "#2b8fe0"],
        [0, 24, "#a24bdb"],
        [6, 20, "#2ea56b"],
        [0, 8, "#7a8799"],
      ] as [number, number, string, number?, string?][]
    )
      .map(
        ([x, w, c, w2, c2], i) =>
          `<rect x="${44 + x}" y="${f(28 + i * 7.8)}" width="${w}" height="3.400" rx="1.700" fill="${c}"/>${w2 ? `<rect x="${47 + x + w}" y="${f(28 + i * 7.8)}" width="${w2}" height="3.400" rx="1.700" fill="${c2}"/>` : ""}`,
      )
      .join("")}
     <g transform="translate(60 92) rotate(-46)" filter="url(#d)"><path d="M0 0L12 -6.500H54V6.500H12Z" fill="url(#w)"/><path d="M0 0L12 -6.500L14.500 -2.200L12 2.200L14.500 6.500H12Z" fill="#f7dcb4"/><path d="M0 0L4.600 -2.500V2.500Z" fill="#26303f"/><path d="M12 -2.200H54V2.200H12Z" fill="#fff" opacity=".28"/><rect x="51" y="-6.500" width="6" height="13" fill="#c3ccd8"/><path d="M57 -6.500H61A4 4 0 0 1 65 -2.500V2.500A4 4 0 0 1 61 6.500H57Z" fill="#ff7f8f"/></g>`,
  ],
  /* tools crossed over a warning plate */
  fix: [
    lin("a", [
      [0, "#ffd84d"],
      [1, "#f29a0c"],
    ]) +
      lin(
        "s",
        [
          [0, "#f7f9fc"],
          [0.5, "#aeb8c8"],
          [1, "#667288"],
        ],
        "0 0 1 0",
      ) +
      lin(
        "h",
        [
          [0, "#ff6a4d"],
          [0.5, "#e0321f"],
          [1, "#9c1a12"],
        ],
        "0 0 1 0",
      ) +
      drop("d", 2.2, 2, 0.42),
    `<g clip-path="url(#q)"><g fill="#2b2620">${many(9, (i) => `<path d="M${-14 + i * 18} 7H${-5 + i * 18}L${-17 + i * 18} 21H${-26 + i * 18}Z"/><path d="M${-14 + i * 18} 101H${-5 + i * 18}L${-17 + i * 18} 116H${-26 + i * 18}Z"/>`)}</g><rect x="0" y="21" width="128" height="1.600" fill="#2b2620" opacity=".55"/><rect x="0" y="99.500" width="128" height="1.600" fill="#2b2620" opacity=".55"/></g>
     <g transform="rotate(45 64 61)" filter="url(#d)"><rect x="59" y="62" width="10" height="37" rx="5" fill="url(#h)"/><path d="M62 65V95M66 65V95" stroke="#fff" stroke-opacity=".35" stroke-width="1.300"/><path d="M61.700 30H66.300V63H61.700Z" fill="url(#s)"/><path d="M61 23H67L66.300 31H61.700Z" fill="#dfe5ee"/><rect x="58.500" y="59" width="11" height="4.500" rx="1.500" fill="#5b6679"/></g>
     <g transform="rotate(-45 64 61)" filter="url(#d)"><path d="M57.500 40C51 37.500 48.500 29.500 52 23.500L57 28.500V34L64 37L71 34V28.500L76 23.500C79.500 29.500 77 37.500 70.500 40V83C77 85.500 79.500 93 76 98.500L71 93.500V88.500L64 85.500L57 88.500V93.500L52 98.500C48.500 93 51 85.500 57.500 83Z" fill="url(#s)"/><rect x="61.500" y="45" width="5" height="33" rx="2.500" fill="#5b6679" opacity=".55"/></g>`,
  ],
  /* the plan of something that isn't there yet */
  newapp: [
    lin("a", [
      [0, "#3f86e8"],
      [1, "#123a86"],
    ]) +
      lin("pp", [
        [0, "#6fb0ff"],
        [1, "#2c62c4"],
      ]) +
      rad(
        "pl",
        [
          [0, "#fff6cf"],
          [0.5, "#ffd34d"],
          [1, "#ff9a1f"],
        ],
        0.4,
        0.3,
        0.8,
      ) +
      drop("d", 2, 2, 0.4),
    `<g clip-path="url(#q)" stroke="#fff" stroke-width=".8">${many(13, (i) => `<path d="M${10 + i * 9} 0V128M0 ${7 + i * 9}H128" opacity="${i % 3 ? 0.09 : 0.2}"/>`)}</g><g fill="none" stroke="#fff" stroke-width="2.200" stroke-linejoin="round"><path d="M58 24C68 32 71.500 43 71.500 54C71.500 63 69 71 67 78H49C47 71 44.500 63 44.500 54C44.500 43 48 32 58 24Z"/><circle cx="58" cy="50" r="6.500"/><path d="M45.500 62L34 75V85L47.500 78M70.500 62L82 75V85L68.500 78M51 78L49.500 87H66.500L65 78"/></g><g stroke="#bfe0ff" stroke-width="1.200" fill="none"><path d="M24 24V87M21 24H27M21 87H27M34 95H82M34 92V98M82 92V98" /><path d="M58 18V96" stroke-dasharray="4 3" opacity=".7"/></g>
     <circle cx="90" cy="84" r="18" fill="url(#pl)" filter="url(#d)"/><path d="M90 74.500V93.500M80.500 84H99.500" stroke="#7a4300" stroke-width="5" stroke-linecap="round"/><path d="M77 78A15 15 0 0 1 92 69.500" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" opacity=".8"/>`,
  ],
};
mkdirSync("public/icons", { recursive: true });
for (const [id, [defs, art]] of Object.entries(ICON))
  writeFileSync(
    `public/icons/${id}.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="256" height="256"><defs>${defs}${lin("edge", [
      [0, "#fff", 0.75],
      [0.35, "#fff", 0.1],
      [1, "#fff", 0.22],
    ])}<clipPath id="q"><path d="${SQ}"/></clipPath><filter id="base" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="3" stdDeviation="2.600" flood-color="#000" flood-opacity=".38"/></filter></defs><path d="${SQ}" fill="url(#a)" filter="url(#base)"/>${art}<path d="${SQ}" fill="none" stroke="url(#edge)" stroke-width="1.500" transform="translate(.7 .7) scale(.989)"/></svg>`
      .replace(/\n\s+/g, "")
      .replace(/(\.\d*?[1-9])0+(?=[^\d])/g, "$1"),
  );
console.log(Object.keys(ICON).length, "icons");
