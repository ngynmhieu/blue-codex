// Runs in the page before the app: stands in for the Rust backend and the
// capture card with an invented game, "The Silver Spoon". Nothing here comes
// from a real game.
(() => {
  const NAME = 'the-silver-spoon';
  const cover = { version: 1, pixel: 'fine', gold: 0.06, brightness: 0, contrast: 1.2, detail: 0.6 };
  const games = [
    { id: NAME, title: 'The Silver Spoon', characters: 7, terms: 9, scenes: 6, error: null, cover },
    { id: 'hollow-bay', title: 'Lanterns over Hollow Bay', characters: 18, terms: 64, scenes: 41, error: null, cover },
    { id: 'clockmaker', title: "The Clockmaker's Winter", characters: 12, terms: 37, scenes: 28, error: null, cover },
  ];

  const says = (to, vi_self, vi_other, since = null, note = null) => ({ to, since, vi_self, vi_other, note });
  const person = (name, description, addresses, aliases = [], arc = []) => ({ name, aliases, description, arc, addresses });
  const brief = {
    game: {
      id: NAME, title: 'The Silver Spoon', cover: null,
      card: 'A small mystery in a big kitchen. One evening, one missing spoon, and nobody may leave until it is found.',
      register: 'Warm and a little old-fashioned. The Guard is formal with everyone. The Cook grumbles, and never swears.',
      created: '2026-12-23', source_document: null, hero_name: null, brief_by: 'Claude',
    },
    characters: [
      person('Cook', 'Rules the kitchen and fears nothing but cold soup. Loud, proud, and kind when nobody looks.',
        [says('Maid', 'bác', 'con'), says('Guard', 'tôi', 'ông'), says('Lady Wren', 'tôi', 'bà'), says('The Cat', 'tao', 'mày'), says('The Cat', 'bác', 'con', 's6', 'After the cat finds the spoon.')],
        ['Master of the kitchen'], [{ since: 's5', note: 'Admits that the spoon was a gift from his mother.' }]),
      person('Guard', 'Takes every small thing seriously. Writes a report about each of them.',
        [says('Cook', 'tôi', 'ông'), says('Maid', 'tôi', 'cô'), says('Gardener', 'tôi', 'cụ')], ['The night watch']),
      person('Maid', 'Sees everything and says half of it. The only one who asks the right questions.',
        [says('Cook', 'con', 'bác'), says('Guard', 'tôi', 'ông'), says('Gardener', 'cháu', 'ông')]),
      person('The Cat', 'Sleeps on the cupboard. Knows where the spoon is.', []),
      person('Gardener', 'Older than the house. Comes in for bread, stays for the gossip.', [says('Maid', 'ông', 'cháu'), says('Baker’s boy', 'ông', 'cháu')]),
      person('Lady Wren', 'Owns the house and is never in it.', [says('Cook', 'tôi', 'ông')], ['The lady of the house']),
      person('Baker’s boy', 'Arrives at the worst moment, always with bread.', [says('Cook', 'con', 'bác')]),
    ],
    terms: [
      ['silver spoon', 'thìa bạc', 'things', 'Always “thìa”, never “muỗng”.'], ['bread basket', 'giỏ bánh mì', 'things'], ['cupboard', 'tủ bếp', 'things'],
      ['the long table', 'bàn dài', 'places'], ['the cold pantry', 'kho lạnh', 'places'], ['the night watch', 'phiên gác đêm', 'people'],
      ['cold soup', 'súp nguội', 'idioms', 'The Cook’s word for any disaster.'], ['to count the plates', 'đếm đĩa', 'idioms', 'To be bored.'], ['by the kettle!', 'thề có cái ấm!', 'idioms'],
    ].map(([en, vi, kind, note = null]) => ({ en, vi, kind, note })),
    chapters: [
      { id: 'c1', title: 'Chapter 1: Before the soup', story_so_far: 'The house is quiet. The table is set for nine, and there are eight spoons.', scenes: [
        { id: 's1', title: 'The kitchen', summary: 'The Cook counts the spoons twice. The Guard closes the door.' },
        { id: 's2', title: 'By the window', summary: 'The Maid remembers a candle that went out by itself.' },
        { id: 's3', title: 'The baker’s boy', summary: 'Bread arrives. So does a new suspect.' }] },
      { id: 'c2', title: 'Chapter 2: After the candle', story_so_far: 'Everyone has a story, and the cat has the best view.', scenes: [
        { id: 's4', title: 'The cold pantry', summary: 'Somebody has been counting the plates.' },
        { id: 's5', title: 'A small lamp', summary: 'The Cook tells whose spoon it was.' },
        { id: 's6', title: 'The bread basket', summary: 'Something shines under the bread.' }] },
    ],
    cover,
  };

  // --- covers: light maps of 240×320 ------------------------------------------
  const bump = (x, y, s) => Math.exp(-(x * x + y * y) / s);
  const random = (n) => Math.abs(Math.sin(n * 127.1) * 43758.5453) % 1;
  const covers = {
    [NAME](x, y) {
      // An arched window, a moon, and the spoon in front of them.
      const inside = Math.abs(x) < 0.3 && y > -0.3 && y < 0.36 ? true : Math.hypot(x, y + 0.3) < 0.3;
      let L = inside ? 0.2 + 0.3 * bump(x - 0.1, y + 0.32, 0.05) : 0.05 + 0.1 * bump(x, y, 0.3);
      if (inside && (Math.abs(x) < 0.008 || Math.abs(y + 0.02) < 0.008)) L = 0.02;
      if (Math.hypot(x - 0.13, y + 0.36) < 0.075) L = 0.75;
      const bowl = Math.hypot(x / 0.105, (y + 0.12) / 0.16);
      if (bowl < 1) L = 0.98 - 0.45 * Math.hypot((x + 0.03) / 0.1, (y + 0.17) / 0.17) + (bowl > 0.86 ? 0.3 : 0);
      if (y > 0.02 && y < 0.5 && Math.abs(x) < 0.014 + 0.02 * Math.max(0, (y - 0.3) / 0.2)) L = x < 0 ? 1 : 0.7;
      if (y > 0.5) L = 0.28 - (y - 0.5) * 1.2;
      return L;
    },
    'hollow-bay'(x, y) {
      let L = 0.05 + 0.25 * bump(x * 0.6, y - 0.18, 0.05);
      if (y > 0.2) L = 0.12 + 0.26 * (Math.sin(y * 170 + Math.sin(x * 14) * 2) > 0.35 ? 1 : 0) * bump(x, 0, 0.12);
      const beam = Math.abs((y + 0.24) - (x + 0.12) * -0.25);
      if (x > -0.12 && beam < 0.03 + (x + 0.12) * 0.22) L = Math.max(L, 0.55 - (x + 0.12) * 0.6);
      const wide = 0.045 + (y + 0.2) * 0.07;
      if (y > -0.2 && y < 0.26 && Math.abs(x + 0.12) < wide) L = Math.floor((y + 0.2) * 11) % 2 ? 0.2 : 0.7 - (x + 0.12) * 3;
      if (Math.abs(x + 0.12) < 0.035 && y > -0.29 && y <= -0.2) L = 1;
      if (y <= -0.29 && y > -0.35 && Math.abs(x + 0.12) < (y + 0.35) * 0.9) L = 0.5;
      if (y > 0.24 && Math.hypot((x + 0.12) / 0.26, (y - 0.33) / 0.1) < 1) L = 0.06;
      for (const [a, b] of [[0.2, 0.33], [0.3, 0.4], [0.08, 0.41], [0.25, 0.48]]) L = Math.max(L, 1.1 * bump(x - a, y - b, 0.0004));
      return L;
    },
    clockmaker(x, y) {
      const r = Math.hypot(x, y + 0.08);
      const angle = Math.atan2(x, -(y + 0.08));
      let L = 0.06 + 0.2 * bump(x, y + 0.08, 0.12);
      if (r < 0.32) L = 0.46 - r * 0.5;
      if (r < 0.32 && r > 0.29) L = 0.8;
      if (r > 0.24 && r < 0.275 && Math.abs(((angle / (Math.PI / 6)) % 1 + 1.5) % 1 - 0.5) < 0.07) L = 0.95;
      const hand = (to, long, thick) => {
        const along = Math.cos(angle - to) * r;
        return along > -0.03 && along < long && Math.abs(Math.sin(angle - to) * r) < thick;
      };
      if (hand(-0.55, 0.15, 0.012) || hand(0.4, 0.22, 0.007) || r < 0.018) L = 0.02;
      if (r < 0.32 && L > 0.1 && hand(0.4, 0.22, 0.011)) L = 1;
      const snow = 0.36 + 0.03 * Math.sin(x * 9);
      if (y > snow) L = 0.55 - (y - snow) * 2;
      for (let n = 0; n < 60; n++) L = Math.max(L, 0.62 * bump(x - (random(n) - 0.5) * 0.75, y - (random(n + 90) - 0.5), 0.00003 + random(n + 5) * 0.00003));
      return L;
    },
  };
  function lightMap(id) {
    const map = [];
    for (let row = 0; row < 320; row++)
      for (let col = 0; col < 240; col++) map.push(Math.round(255 * Math.min(1, Math.max(0, covers[id]((col - 120) / 320, (row - 160) / 320)))));
    return map;
  }

  // --- the game itself: a kitchen at night, 480×270, shown four times larger ---
  const LINES = [
    ['Cook', 'The soup is ready, so call\neveryone to the long table.', 'Súp xong rồi, gọi mọi người ra bàn dài đi.', 2300],
    ['Guard', 'Nobody leaves the kitchen tonight.\nSomebody took the silver spoon.', 'Đêm nay không ai được rời bếp. Ai đó đã lấy cái thìa bạc.', 2700],
    ['Maid', 'The cat was sleeping on the\ncupboard all evening.', 'Con mèo ngủ trên nóc tủ suốt cả tối.', 2300],
    ['Cook', 'That cat has never liked me.', 'Con mèo đó chưa bao giờ ưa tôi.', 2600],
  ];
  const FONT = '500 48px "Literata Variable"';
  const LETTER_MS = 1000 / 30;
  /** The usual delay measured in the app, from the last letter to the subtitle. */
  const READ_MS = 330;
  const BOX = { x: 370, y: 744, w: 1180, h: 205, textX: 416 };
  let at = 1500;
  const talks = LINES.map(([speaker, en, vi, stay], n) => {
    const done = at + en.length * LETTER_MS;
    const talk = { bubble: n + 1, speaker, en, vi, start: at, done, close: done + stay };
    at = talk.close + 450;
    return talk;
  });
  let began = Infinity;
  const now = () => performance.now() - began;
  window.sceneEnds = at;
  window.sceneTime = now;
  window.sceneLines = talks;

  const W = 480, H = 270;
  const bayer = (x, y) => {
    let v = 0;
    for (let bit = 0; bit < 3; bit++) v = v * 4 + (((((x >> bit) & 1) ^ ((y >> bit) & 1)) << 1) | ((y >> bit) & 1));
    return (v + 0.5) / 64;
  };
  function kitchen() {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    const box = (colour, x, y, w, h) => ((g.fillStyle = colour), g.fillRect(x, y, w, h));
    const disc = (colour, x, y, r) => ((g.fillStyle = colour), g.beginPath(), g.arc(x, y, r, 0, 7), g.fill());
    // Wall, beams, floor.
    box('#8a6a5c', 0, 0, W, 168);
    for (let y = 0; y < 168; y += 14) for (let x = (y / 14) % 2 ? -14 : 0; x < W; x += 28) box(random(x + y * 3) > 0.5 ? '#94735f' : '#806153', x + 1, y + 1, 26, 12);
    box('#5a3a2a', 0, 0, W, 12);
    for (let x = 30; x < W; x += 84) box('#5a3a2a', x, 0, 9, 26);
    box('#7b6a63', 0, 168, W, 102);
    for (let row = 0; row < 7; row++) for (let n = -1; n < 11; n++) box(random(n * 7 + row) > 0.5 ? '#887770' : '#6e5f5a', n * 50 + (row % 2) * 25 + 1, 168 + row * 15 + 1, 48, 13);
    // Window with the moon.
    box('#4a2f24', 40, 32, 86, 92);
    box('#27408c', 45, 37, 76, 82);
    disc('#fff0c0', 98, 60, 11);
    for (let n = 0; n < 16; n++) box('#dfe6ff', 47 + random(n) * 72, 39 + random(n + 40) * 60, 1, 1);
    box('#1b2a5c', 45, 104, 76, 15);
    for (let n = 0; n < 9; n++) disc('#1b2a5c', 48 + n * 9, 106 - random(n) * 7, 6);
    box('#4a2f24', 81, 37, 4, 82);
    box('#4a2f24', 45, 74, 76, 4);
    box('#6d4636', 36, 122, 94, 6);
    // Cupboard, with the cat on it.
    box('#6b4028', 196, 62, 84, 106);
    box('#7d4d31', 200, 68, 36, 94);
    box('#7d4d31', 240, 68, 36, 94);
    box('#e0b050', 231, 112, 3, 6);
    box('#e0b050', 242, 112, 3, 6);
    box('#5a3420', 192, 58, 92, 6);
    // Pans on the wall.
    box('#40302c', 296, 46, 40, 2);
    for (const [x, r] of [[303, 8], [318, 6], [331, 7]]) {
      box('#40302c', x - 1, 47, 2, 12);
      disc('#b5764a', x, 62 + r - 4, r);
      disc('#d89a66', x - 1, 61 + r - 4, r - 3);
    }
    // Hearth.
    box('#6a5f66', 350, 60, 104, 108);
    for (let y = 60; y < 168; y += 12) for (let x = 350; x < 454; x += 26) box(random(x * y) > 0.5 ? '#7a6e75' : '#5e545b', x + 1, y + 1, 24, 10);
    g.fillStyle = '#1d1214';
    g.beginPath();
    g.arc(402, 122, 32, Math.PI, 0);
    g.fill();
    g.fillRect(370, 122, 64, 46);
    box('#7a5b44', 344, 54, 116, 8);
    box('#3a3034', 388, 118, 28, 18);
    box('#55484e', 385, 116, 34, 4);
    return { g, c };
  }

  function people(g, t) {
    const box = (colour, x, y, w, h) => ((g.fillStyle = colour), g.fillRect(Math.round(x), Math.round(y), w, h));
    const talking = talks.find((k) => t >= k.start && t < k.done)?.speaker;
    const bob = (who) => (talking === who ? -(Math.floor(t / 130) % 2) : -(Math.floor(t / 900 + who.length) % 2) * 0.5);
    // Cat: a tail that swings, eyes that open now and then.
    box('#2a2430', 214, 48, 34, 10);
    box('#2a2430', 242, 41, 13, 12);
    box('#2a2430', 242, 38, 3, 4);
    box('#2a2430', 252, 38, 3, 4);
    const swing = Math.round(Math.sin(t / 600) * 4);
    box('#2a2430', 210, 54, 5, 12);
    box('#2a2430', 208 + swing / 2, 64, 5, 8);
    if (Math.floor(t / 1700) % 3) box('#f0d060', 245, 45, 2, 2), box('#f0d060', 250, 45, 2, 2);
    // Guard, Maid, Cook, behind the table.
    let y = 92 + bob('Guard');
    box('#4b5f94', 150, y + 20, 30, 50);
    box('#5f76b3', 153, y + 20, 10, 50);
    box('#e0b050', 164, y + 24, 2, 24);
    box('#e5b896', 156, y + 5, 18, 16);
    box('#9aa4bb', 154, y - 2, 22, 9);
    box('#c9d0e0', 157, y - 2, 6, 8);
    box('#c03a3a', 163, y - 8, 4, 7);
    box('#3a2a28', 160, y + 11, 2, 2), box('#3a2a28', 168, y + 11, 2, 2), box('#5a3a2a', 160, y + 16, 10, 2);
    y = 98 + bob('Maid');
    box('#7d3f58', 288, y + 18, 26, 46);
    box('#efe6d8', 293, y + 24, 16, 40);
    box('#eebf9e', 293, y + 4, 16, 15);
    box('#6b3a26', 291, y, 20, 7), box('#6b3a26', 290, y + 4, 4, 14), box('#6b3a26', 308, y + 4, 4, 14);
    box('#f6efe2', 293, y - 2, 16, 4);
    box('#3a2a28', 297, y + 10, 2, 2), box('#3a2a28', 303, y + 10, 2, 2);
    y = 92 + bob('Cook');
    box('#f0e8da', 214, y + 20, 38, 50);
    box('#d8cdb8', 214, y + 20, 6, 50);
    box('#c0563c', 224, y + 19, 18, 5);
    box('#e8b490', 223, y + 3, 20, 18);
    box('#fbf6ec', 220, y - 14, 26, 12), box('#fbf6ec', 223, y - 4, 20, 8), box('#ddd3c2', 223, y + 2, 20, 2);
    box('#3a2a28', 227, y + 10, 2, 2), box('#3a2a28', 236, y + 10, 2, 2), box('#7b4a30', 226, y + 14, 14, 3);
    // The long table.
    box('#8a5632', 120, 152, 226, 10);
    box('#a66c40', 120, 152, 226, 3);
    box('#68401f', 128, 162, 8, 34), box('#68401f', 330, 162, 8, 34);
    for (const x of [140, 192, 262, 312]) box('#d8d8e4', x, 148, 16, 4), box('#f0d8a0', x + 2, 147, 12, 2);
    box('#e8e0d0', 176, 136, 4, 16), box('#e8e0d0', 254, 138, 4, 14);
    const flame = Math.floor(t / 110) % 2;
    for (const [x, top] of [[176, 130], [254, 132]]) box('#ffb040', x, top + flame, 4, 6 - flame), box('#fff0b0', x + 1, top + 2, 2, 4);
    // Fire.
    for (let n = 0; n < 12; n++) {
      const tall = 7 + random(n + Math.floor(t / 120)) * 16;
      box(n % 3 ? '#ff8030' : '#ffd060', 374 + n * 5, 166 - tall, 5, tall);
    }
  }

  function painter(ctx) {
    const back = kitchen();
    const live = document.createElement('canvas');
    live.width = W;
    live.height = H;
    const g = live.getContext('2d', { willReadFrequently: true });
    const glow = (x, y, a, b, s) => Math.exp(-((x - a) ** 2 + ((y - b) * 1.2) ** 2) / s);
    const fire = new Float32Array(W * H), candles = new Float32Array(W * H), moon = new Float32Array(W * H), grid = new Float32Array(W * H);
    for (let y = 0, i = 0; y < H; y++)
      for (let x = 0; x < W; x++, i++) {
        fire[i] = 1.05 * glow(x, y, 402, 150, 15000);
        candles[i] = 0.55 * glow(x, y, 178, 134, 5200) + 0.42 * glow(x, y, 256, 136, 5200);
        moon[i] = 0.5 * glow(x, y, 86, 80, 4200);
        grid[i] = bayer(x, y) - 0.5;
      }
    return () => {
      const t = Math.max(0, now());
      g.drawImage(back.c, 0, 0);
      people(g, t);
      const picture = g.getImageData(0, 0, W, H);
      const p = picture.data;
      const f = 0.94 + 0.06 * Math.sin(t / 170) * Math.sin(t / 91);
      // Light in steps, the steps mixed by the same dither as the app's art.
      for (let i = 0, k = 0; i < grid.length; i++, k += 4) {
        const step = (v) => Math.max(0, Math.round(v * 6 + grid[i])) / 6;
        const warm = step(fire[i] * f + candles[i] * f), cold = step(moon[i]);
        p[k] *= Math.min(1.15, 0.2 + warm * 0.95 + cold * 0.45);
        p[k + 1] *= Math.min(1.1, 0.2 + warm * 0.78 + cold * 0.6);
        p[k + 2] *= Math.min(1.15, 0.34 + warm * 0.55 + cold * 0.95);
      }
      g.putImageData(picture, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(live, 0, 0, 1920, 1080);
      const talk = talks.find((k) => t >= k.start && t < k.close);
      if (talk) bubble(ctx, talk, t);
    };
  }
  function bubble(ctx, talk, t) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, (t - talk.start) / 140, (talk.close - t) / 140);
    ctx.beginPath();
    ctx.roundRect(BOX.x, BOX.y, BOX.w, BOX.h, 20);
    ctx.fillStyle = 'rgb(226 210 174)';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgb(92 58 38)';
    ctx.stroke();
    ctx.font = '600 38px "Cormorant Garamond"';
    ctx.lineWidth = 8;
    ctx.lineJoin = 'round';
    ctx.strokeText(talk.speaker, 404, BOX.y + 10);
    ctx.fillStyle = 'rgb(250 240 214)';
    ctx.fillText(talk.speaker, 404, BOX.y + 10);
    ctx.font = FONT;
    ctx.fillStyle = 'rgb(62 42 32)';
    talk.en.slice(0, Math.floor((t - talk.start) / LETTER_MS)).split('\n').forEach((row, n) => ctx.fillText(row, BOX.textX, BOX.y + 86 + n * 62));
    ctx.restore();
  }

  /** What the reader answers for the picture that shows now. */
  function reading() {
    const t = now();
    const talk = talks.find((k) => t >= k.done + READ_MS && t < k.close + 250);
    const area = { left: BOX.textX, top: BOX.y + 45, right: 1300, bottom: BOX.y + 170 };
    const subtitles = talk ? [{ bubble: talk.bubble, speaker: talk.speaker, text: talk.vi, area, older: false }] : [];
    const heard = talks
      .filter((k) => t >= k.start && t < k.close + 250)
      .map((k) => {
        const text = k.en.slice(0, Math.floor((t - k.start) / LETTER_MS)).replaceAll('\n', ' ');
        return { bubble: k.bubble, speaker: k.speaker, text, vi: k === talk ? k.vi : null, state: k === talk ? 'found' : 'reading' };
      });
    return { view: { subtitles, marks: [], wrong_script: false }, heard, ocr_ms: 16, restarts: 0, problem: null };
  }

  // --- the capture card -----------------------------------------------------
  const devices = [
    { kind: 'videoinput', deviceId: 'card', groupId: 'g', label: 'HDMI Capture Card' },
    { kind: 'audioinput', deviceId: 'sound', groupId: 'g', label: 'HDMI Capture Card' },
  ];
  Object.defineProperty(navigator, 'mediaDevices', {
    value: Object.assign(new EventTarget(), {
      enumerateDevices: async () => devices,
      async getUserMedia({ video }) {
        if (!video) return new AudioContext().createMediaStreamDestination().stream;
        const canvas = document.createElement('canvas');
        canvas.width = 1920;
        canvas.height = 1080;
        await Promise.all([FONT, '600 38px "Cormorant Garamond"'].map((f) => document.fonts.load(f)));
        const paint = painter(canvas.getContext('2d'));
        began = performance.now();
        const draw = () => (paint(), requestAnimationFrame(draw));
        draw();
        const stream = canvas.captureStream(30);
        stream.getVideoTracks()[0].getSettings = () => ({ width: 1920, height: 1080 });
        return stream;
      },
    }),
  });

  // --- the backend ----------------------------------------------------------
  const answers = {
    list_games: () => ({ dir: '', games }),
    get_brief: () => brief,
    get_cover: ({ id }) => lightMap(id),
    check_play: () => ({ sentences: 412, translated: 412, refused: 0, too_long: 0, damaged: null, text_problem: null, ocr_problem: null, hero_name: null }),
    open_play: () => 1,
    read_picture: reading,
    close_play: () => null,
    'plugin:window|is_maximized': () => false,
  };
  let callbacks = 0;
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
    transformCallback: () => ++callbacks,
    invoke: async (command, args) => answers[command]?.(args) ?? null,
  };
})();
