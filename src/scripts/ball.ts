// La boule d'argile : un petit personnage curieux et un peu maladroit.
//
// 1. Un shader dessine la boule dans un petit <canvas> carré (forme, matière, yeux, ombre).
// 2. Un « cerveau » choisit où elle se pose : entre deux cartes, près d'un titre…
//    Elle y reste pendant qu'on lit, et regarde la carte du dessus puis celle du dessous.
//    Quand elle arrive trop haut dans l'écran, elle sort par le côté et revient plus bas.
// 3. Elle y roule tranquillement : départ progressif, puis elle ralentit et se pose.
//
// Le verre (glass.ts) lit `ball` pour la déformer quand elle passe derrière une carte.

// ---------- Réglages faciles à modifier
export const BALL_SETTINGS = {
  radius: 56,        // rayon sur ordinateur, en pixels
  radiusMobile: 32,  // rayon sur téléphone
  speed: 460,        // vitesse maximale, en pixels par seconde
  acceleration: 800, // plus bas = démarrage plus doux
  slowdown: 1.6,     // plus bas = ralentit plus tôt avant d'arriver
  softness: 1,       // effet pâte à modeler : 0 = dure, 1 = souple
  eyes: true,        // deux petits trous dans l'argile
};

/** Position de la boule dans la page, partagée avec le verre. */
export const ball = {
  canvas: null as HTMLCanvasElement | null,
  x: 0, y: 0,   // centre, en pixels depuis le haut de la page
  size: 0,      // côté du canvas, en pixels
};

const EXTENT = 1.6; // le canvas montre 1,6 rayon de chaque côté du centre

const VERTEX = `attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;

const FRAGMENT = `
precision highp float;
uniform float u_size;        // taille du canvas en pixels
uniform mat3 u_roll;         // rotation de l'argile quand elle roule
uniform mat3 u_face;         // direction du regard
uniform float u_tilt;        // elle se penche
uniform float u_squash;      // > 0 étirée, < 0 écrasée
uniform vec2 u_open;         // œil gauche, œil droit : 1 ouvert, 0 fermé
uniform float u_smile;       // 1 = yeux rieurs, en petits arcs
uniform float u_eyeSize;
uniform float u_eyes;        // 1 avec les yeux, 0 sans
uniform float u_slump;       // 0 = ronde (elle roule), 1 = affaissée (elle est posée)
uniform vec2 u_drag;         // le haut traîne derrière quand elle avance (côté, profondeur)
uniform float u_lift;        // hauteur du petit saut
uniform sampler2D u_grain;   // grain de l'argile, tiré de la photo d'Elise

float smax(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return max(a, b) + h * h * k * 0.25;
}
float segment(vec3 p, vec3 a, vec3 b) {
  vec3 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
// Passe d'un point de l'écran à un point de la boule au repos (penchée, écrasée…)
vec3 pose(vec3 p) {
  float c = cos(u_tilt), s = sin(u_tilt);
  p.y += 0.86;                               // elle pivote et s'écrase depuis le sol
  p.xy = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  p.y /= 1.0 + u_squash;
  p.xz *= 1.0 + u_squash * 0.5;
  float h = clamp(p.y / 1.8, 0.0, 1.0);      // 0 au sol, 1 en haut
  p.xz += u_drag * h * h;                    // pâte souple : le haut suit avec un peu de retard
  p.xz *= 1.0 - 0.13 * u_slump * (1.0 - h) * (1.0 - h); // le bas s'élargit
  p.y -= 0.86 - 0.13 * u_slump;              // et elle s'enfonce un peu sur elle-même
  return p;
}
float eyeDistance(vec3 q) {
  vec3 f = normalize(u_face * q);
  float open = f.x < 0.0 ? u_open.x : u_open.y;
  f.x = abs(f.x);                            // deux yeux d'un coup, par symétrie
  vec3 e = f - vec3(0.215, 0.20, 0.956);
  vec3 arc = vec3(e.x, (e.y + 7.0 * e.x * e.x - 0.03) * 2.6, e.z);
  e.y /= 0.18 + 1.12 * open;
  return mix(length(e), length(arc) * 0.85, u_smile) / u_eyeSize;
}
float map(vec3 p) {
  vec3 q = pose(p);
  vec3 b = u_roll * q;
  // bosses : elles tournent avec la boule, donc sa silhouette change quand elle roule
  float r = 0.96
    + 0.053 * sin(2.3 * b.x + 1.3) * sin(1.9 * b.y + 0.4)
    + 0.045 * sin(2.9 * b.z + 2.1) * sin(2.2 * b.x - 0.7)
    + 0.018 * sin(5.1 * b.y + b.z * 3.0) * sin(4.3 * b.x + 1.0);
  float d = length(q) - r;
  // la cicatrice
  vec3 s = normalize(b);
  float scar = min(segment(s, vec3(0.80, 0.20, 0.56), vec3(0.88, 0.05, 0.47)),
                   segment(s, vec3(0.88, 0.05, 0.47), vec3(0.95, 0.00, 0.30)));
  d += 0.05 * (1.0 - smoothstep(0.0, 0.085, scar));
  if (u_eyes > 0.5) d += 0.055 * (1.0 - smoothstep(0.65, 1.2, eyeDistance(q)));
  d = smax(d, -(p.y + 0.86), 0.13);          // bien à plat sur le sol
  return d * 0.62;
}
float grain(vec3 b, vec3 n) {
  vec3 w = pow(abs(n), vec3(3.0)); w /= w.x + w.y + w.z;
  return texture2D(u_grain, b.yz * 0.8).r * w.x
       + texture2D(u_grain, b.xz * 0.8).r * w.y
       + texture2D(u_grain, b.xy * 0.8).r * w.z;
}
void main() {
  vec2 uv = (gl_FragCoord.xy / u_size * 2.0 - 1.0) * ${EXTENT.toFixed(1)};
  float px = 2.0 * ${EXTENT.toFixed(1)} / u_size;

  // On la regarde légèrement d'en haut : on voit qu'elle est posée SUR le sol
  float ca = cos(0.26), sa = sin(0.26);
  vec3 dir = vec3(0.0, -sa, -ca);
  vec3 eyePos = vec3(uv.x, uv.y * ca, -uv.y * sa) - dir * 1.7;

  // L'ombre part de la zone de contact : foncée et serrée au bord, puis très légère
  vec3 ground = eyePos + dir * ((-0.86 - eyePos.y) / dir.y);
  float base = mix(0.52, 0.70, u_slump) - u_lift * 0.25;
  float away = max(length(ground.xz - vec2(0.05, 0.02)) - base, 0.0);
  float shadow = 0.50 * exp(-away * 11.0) + 0.17 * exp(-away * 3.6);
  shadow /= 1.0 + u_lift * 3.0;
  shadow *= smoothstep(1.58, 1.15, max(abs(uv.x), abs(uv.y)));
  vec4 col = vec4(vec3(0.16, 0.33, 0.55) * shadow, shadow);

  if (length(uv - vec2(0.0, u_lift)) < 1.5) {
    vec3 p = eyePos - vec3(0.0, u_lift, 0.0);
    float nearest = 1.0, t = 0.0;
    bool hit = false;
    for (int i = 0; i < 56; i++) {
      float d = map(p + dir * t);
      nearest = min(nearest, d);
      if (d < 0.002) { hit = true; break; }
      t += d;
      if (t > 3.2) break;
    }
    float alpha = hit ? 1.0 : 1.0 - smoothstep(0.0, px * 1.2, nearest);
    if (alpha > 0.0) {
      p += dir * (hit ? t : 1.7);
      vec2 e = vec2(0.006, -0.006);
      vec3 n = normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
      vec3 q = pose(p), b = u_roll * q;
      float gr = grain(b, normalize(b)) - 0.5;

      // lumière douce venant du haut à gauche, comme sur les cartes
      float key = dot(n, normalize(vec3(-0.55, 0.70, 0.62)));
      float light = smoothstep(-0.55, 1.0, key + gr * 0.5);
      float sky = 0.5 + 0.5 * n.y;
      vec3 clay = vec3(0.965, 0.950, 0.935) * (1.0 + gr * 0.55);
      vec3 shade = mix(vec3(0.53, 0.61, 0.74), vec3(0.72, 0.80, 0.90), sky); // ombres bleutées
      vec3 c = clay * mix(shade, vec3(1.03, 1.02, 1.0), light);
      c *= 1.0 - 0.22 * smoothstep(-0.55, -0.86, p.y);                       // contact avec le sol
      if (u_eyes > 0.5) {
        float eye = 1.0 - smoothstep(0.88, 1.06, eyeDistance(q));
        c = mix(c, vec3(0.118, 0.227, 0.373) * (0.85 + 0.3 * light), eye);   // denim #1E3A5F
      }
      col = mix(col, vec4(min(c, 1.0), 1.0), alpha);
    }
  }
  gl_FragColor = col; // couleurs déjà multipliées par l'opacité
}`;

// ---------- Petites maths : matrices 3×3 rangées par lignes
type Mat = number[];
const mul = (a: Mat, b: Mat): Mat =>
  [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]));
const rotX = (a: number): Mat => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)];
const rotY = (a: number): Mat => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
const rotZ = (a: number): Mat => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

function createRenderer(canvas: HTMLCanvasElement) {
  // preserveDrawingBuffer : le verre doit pouvoir relire l'image de la boule
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.warn(gl.getShaderInfoLog(shader));
      return null;
    }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(program, 0, "a");
  gl.vertexAttribPointer(gl.getAttribLocation(program, "a"), 2, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(gl.getAttribLocation(program, "a"));
  // gris neutre en attendant que l'image du grain soit chargée
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
  return { gl, u: (name: string) => gl.getUniformLocation(program, name) };
}

// ---------- Ses expressions, et leur durée en secondes
const MOODS = {
  ask: 2.8,     // regarde la carte, puis te regarde, tête penchée : « qu'est-ce que tu vas faire ? »
  hello: 2.2,   // te regarde droit dans les yeux et cligne deux fois
  doubt: 2.0,   // plisse un œil, intriguée
  happy: 1.5,   // yeux rieurs
};
type Mood = keyof typeof MOODS;

export function mountBall(layer: HTMLElement, canvas: HTMLCanvasElement) {
  const renderer = createRenderer(canvas);
  if (!renderer) return;
  const { gl, u } = renderer;
  const s = BALL_SETTINGS;
  const eyes = s.eyes;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canHover = matchMedia("(hover: hover) and (pointer: fine)").matches;

  let radius = s.radius;
  let x = 0, y = 0, vx = 0, vy = 0;      // position et vitesse dans la page
  let roll: Mat = mul(rotZ(0.15), rotY(0.35)); // la cicatrice est visible au départ
  let yaw = 0, pitch = 0, tilt = 0;      // regard et inclinaison
  let squash = 0, squashV = 0, lift = 0, liftV = 0;
  let slump = 1, dragX = 0, dragZ = 0;   // déformation de la pâte
  let eyeSize = 1, nextBlink = 2, blink = 0;
  let openL = 1, openR = 1, smile = 0;   // ouverture de chaque œil, sourire
  // Expressions : une seule à la fois, uniquement quand elle est posée
  let mood: Mood | null = null, moodAt = 0, nextMood = 2.5, lastMood: Mood | null = null;
  let activeAt = 0, metCard: HTMLElement | null = null; // dernière activité, dernière carte saluée
  let glanceX = 0, glanceY = 0, nextGlance = 1;
  let mouseX = 0, mouseY = 0, mouseAt = -1e9, mouseSeen = false; // souris (dans la fenêtre)
  let hovered: HTMLElement | null = null;

  // Les titres servent de points de repos
  const titles = Array.from(document.querySelectorAll<HTMLElement>("main h1:not(.sr-only), main h2, footer h2"));
  const cards = Array.from(document.querySelectorAll<HTMLElement>("main .card"));

  function resize() {
    radius = innerWidth < 769 ? s.radiusMobile : s.radius;
    ball.size = radius * 2 * EXTENT;
    canvas.style.width = canvas.style.height = `${ball.size}px`;
    // taille en puissance de 2 : le verre en a besoin pour flouter l'image
    canvas.width = canvas.height = ball.size * Math.min(devicePixelRatio || 1, 2) > 300 ? 512 : 256;
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  const keepInside = (px: number) => clamp(px, radius * 1.05, layer.clientWidth - radius * 1.05);

  // ---------- Ses places dans la page
  type Perch = {
    key: HTMLElement;            // l'élément auquel la place est liée
    x: number; y: number;        // position dans la page
    above: HTMLElement | null;   // la carte juste au-dessus
    below: HTMLElement | null;   // la carte juste en dessous
  };

  /** Posée sur le bord supérieur d'une carte, donc dans l'espace qui la sépare de la précédente. */
  function perchOn(card: HTMLElement, side: number, above: HTMLElement | null): Perch {
    const r = card.getBoundingClientRect();
    // à droite, à gauche, au milieu, et on recommence
    const px = [r.right - radius * 1.7, r.left + radius * 1.7, r.left + r.width / 2][side % 3];
    return { key: card, x: keepInside(px), y: r.top + scrollY - radius * 0.88, above, below: card };
  }

  function perches(): Perch[] {
    const list: Perch[] = [];
    const top = scrollY;
    for (const title of titles) {
      if (title.parentElement!.querySelector(".card")) continue; // la première carte s'en charge
      const t = title.getBoundingClientRect();
      const box = title.parentElement!.getBoundingClientRect();
      const footer = title.closest("footer");
      let px = Math.min(box.right, innerWidth) - radius * 1.8;    // dans le vide à droite du titre
      let py = t.top + t.height / 2;
      if (title.tagName === "H1" && cards.length) {               // sous le grand titre de l'accueil
        px = t.left + t.width / 2;
        py = t.bottom + (innerWidth < 769 ? radius * 1.6 : radius * 2.4);
      } else if (footer && innerWidth < 769) {                    // fin de page : au milieu, sous les liens
        px = innerWidth / 2;
        py = footer.getBoundingClientRect().bottom - radius * 1.5;
      }
      list.push({ key: title, x: keepInside(px), y: py + top, above: null, below: null });
    }
    // une seule place par rangée de cartes
    let rowTop = -1e9, side = 0, previous: HTMLElement | null = null;
    for (const card of cards) {
      const cardTop = card.getBoundingClientRect().top;
      if (Math.abs(cardTop - rowTop) > 10) {
        // au-dessus de la première carte d'une section, il y a un titre et non une carte
        const near = previous && cardTop - previous.getBoundingClientRect().bottom < 140 ? previous : null;
        list.push(perchOn(card, side++, near));
        rowTop = cardTop;
      }
      previous = card;
    }
    return list;
  }

  let home: Perch;                    // sa place actuelle
  let next: Perch | null = null;      // sa prochaine place, pendant qu'elle sort de l'écran
  let exit = 1;                       // côté par lequel elle sort : 1 = droite, -1 = gauche
  let looking: HTMLElement | null = null; // la carte qu'elle regarde

  /** Choisit sa place (une fois par image). */
  function decide() {
    const list = perches();
    const vh = innerHeight;
    const onScreen = (p: Perch) => (p.y - scrollY) / vh; // 0 = haut de l'écran, 1 = bas
    home = list.find((p) => p.key === home.key) ?? (cards.includes(home.key) ? perchOn(home.key, 0, null) : list[0]);
    if (next) next = list.find((p) => p.key === next!.key) ?? next;

    let wish = next ?? home;
    if (hovered) {
      // carte survolée : elle vient se poser dessus
      wish = home.key === hovered ? home : list.find((p) => p.key === hovered) ?? perchOn(hovered, 0, null);
    } else if (onScreen(wish) < 0.2 || onScreen(wish) > 0.97) {
      // trop haut (ou sortie de l'écran) : la place visible la mieux située, un peu sous le milieu
      const visible = list.filter((p) => onScreen(p) > 0.22 && onScreen(p) < 0.95);
      visible.sort((a, b) => Math.abs(onScreen(a) - 0.65) - Math.abs(onScreen(b) - 0.65));
      if (visible.length) wish = visible[0];
    }

    if (wish.key === home.key) next = null;
    else if (Math.abs(wish.y - y) < radius * 3) { home = wish; next = null; } // tout près : elle y roule
    else {
      if (!next) exit = home.x < layer.clientWidth * 0.4 ? -1 : 1; // elle sort par le bord le plus proche
      next = wish;
    }

    if (next) {
      const W = layer.clientWidth, sy = y - scrollY;
      const gone = x < -radius * 1.4 || x > W + radius * 1.4 || sy < -radius * 1.5 || sy > vh + radius * 1.5;
      if (gone) {
        // hors de vue : elle rentre à la hauteur de sa nouvelle place, par le côté de celle-ci
        home = next;
        next = null;
        const enter = home.x < W * 0.4 ? -1 : home.x > W * 0.6 ? 1 : -exit;
        x = enter < 0 ? -radius * 1.4 : W + radius * 1.4;
        y = home.y;
        vx = vy = 0;
      }
    }

    // La carte qu'elle regarde : celle du dessus tant qu'on la lit, puis celle du dessous
    const place = onScreen(home);
    if (!home.above) looking = home.below;
    else if (place > 0.6) looking = home.above;
    else if (place < 0.53 || !looking) looking = home.below;
  }

  /** Le point vers lequel elle roule. */
  function target(now: number) {
    if (next) return { x: exit > 0 ? layer.clientWidth + radius * 4 : -radius * 4, y: home.y };
    let px = home.x, py = home.y;
    // La souris vient de s'arrêter : elle s'approche un moment, sans la coller
    const still = now - mouseAt;
    if (canHover && mouseSeen && !hovered && still > 0.7 && still < 4) {
      const dx = mouseX - px, dy = mouseY - (py - scrollY), d = Math.hypot(dx, dy) || 1;
      px += (dx / d) * Math.min(Math.max(d - radius * 2.6, 0) * 0.4, 120);
    }
    return { x: keepInside(px), y: py };
  }

  let lid = 1; // clignement
  function draw() {
    gl.uniform1f(u("u_size"), canvas.width);
    // WebGL lit les matrices par colonnes : envoyer nos lignes telles quelles donne
    // la rotation inverse, exactement ce qu'il faut pour passer de l'écran à la boule.
    gl.uniformMatrix3fv(u("u_roll"), false, roll);
    gl.uniformMatrix3fv(u("u_face"), false, mul(rotY(yaw), rotX(-pitch)));
    gl.uniform1f(u("u_tilt"), tilt);
    gl.uniform1f(u("u_squash"), squash);
    gl.uniform1f(u("u_slump"), slump * s.softness);
    gl.uniform2f(u("u_drag"), dragX * s.softness, dragZ * s.softness);
    gl.uniform2f(u("u_open"), openL * lid, openR * lid);
    gl.uniform1f(u("u_smile"), smile);
    gl.uniform1f(u("u_eyeSize"), 0.088 * eyeSize);
    gl.uniform1f(u("u_eyes"), eyes ? 1 : 0);
    gl.uniform1f(u("u_lift"), Math.max(lift, 0));
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ball.x = x;
    ball.y = y;
    canvas.style.transform = `translate(${x - ball.size / 2}px, ${y - ball.size / 2}px)`;
  }

  function surprise(force = 1) {
    mood = "happy";                    // surprise… puis contente
    moodAt = performance.now() / 1000 + 0.6;
    squashV -= 5 * force;
    liftV = 2.6 * force;
    eyeSize = 1 + 0.45 * force;
    blink = 0;
  }

  function step(dt: number, now: number) {
    const goal = target(now);

    const top = scrollY;

    // Vitesse voulue : proportionnelle à la distance qui reste (elle ralentit en arrivant), plafonnée
    const dx = goal.x - x, dy = goal.y - y;
    const d = Math.hypot(dx, dy) || 1;
    const wanted = Math.min(d * s.slowdown, s.speed);
    // On s'en rapproche peu à peu, sans jamais dépasser l'accélération maximale
    const follow = 1 - Math.exp(-dt * 7);
    let ax = ((dx / d) * wanted - vx) * follow, ay = ((dy / d) * wanted - vy) * follow;
    const a = Math.hypot(ax, ay), most = s.acceleration * dt;
    if (a > most && a > 0) { ax *= most / a; ay *= most / a; }
    vx += ax;
    vy += ay;
    x += vx * dt;
    y += vy * dt;
    // elle roule de la distance parcourue
    roll = mul(mul(rotZ((-vx * dt) / radius), rotX((vy * dt) / radius)), roll);

    // Le regard : la souris si elle est là, sinon la carte ou de petits coups d'œil
    if (now > nextGlance) {
      nextGlance = now + 1.4 + Math.random() * 2.2;
      glanceX = (Math.random() - 0.5) * 0.8;
      glanceY = (Math.random() - 0.5) * 0.35;
    }
    let lookX = glanceX, lookY = glanceY;
    if (canHover && mouseSeen) {
      lookX = clamp((mouseX - x) / 420, -0.6, 0.6);
      lookY = clamp((y - top - mouseY) / 420, -0.45, 0.4);
    } else if (looking) {
      const r = looking.getBoundingClientRect();
      lookX = clamp((r.left + r.width / 2 - x) / 300, -0.4, 0.4) + glanceX * 0.3;
      lookY = (looking === home.above ? 0.55 : -0.3) + glanceY * 0.3;
    }
    // Son humeur
    const calm = Math.hypot(vx, vy) < 25;
    if (!calm) { mood = null; nextMood = Math.max(nextMood, now + 0.9); }
    if (looking !== metCard && calm) {           // nouvelle carte : elle se demande ce que tu vas faire
      metCard = looking;
      if (metCard && metCard === home.below) { mood = "ask"; moodAt = now + 0.35; }
    }
    if (mood && now > moodAt + MOODS[mood]) {
      lastMood = mood;
      mood = null;
      nextMood = now + 3 + Math.random() * 3;    // une pause entre deux expressions
    }
    const asleep = calm && !mood && now - activeAt > 14; // plus rien ne bouge : elle somnole
    if (!mood && calm && !asleep && now > nextMood) {
      const choices = (["ask", "hello", "doubt", "happy"] as Mood[]).filter((m) => m !== lastMood && (m !== "ask" || looking));
      mood = choices[Math.floor(Math.random() * choices.length)];
      moodAt = now;
    }
    const age = mood ? now - moodAt : -1;        // depuis combien de temps dure l'expression
    let wantL = 1, wantR = 1, wantSmile = 0, head = 0;
    const inward = x > layer.clientWidth / 2 ? -1 : 1; // penche la tête vers le milieu de la page
    if (age >= 0) {
      const toUser = () => { lookX = 0; lookY = 0.2; };
      if (mood === "ask") {
        if (age > 0.8) { toUser(); head = 0.2 * inward; eyeSize = Math.max(eyeSize, 1.14); }
        if (age > 1.7 && age < 1.72) blink = 0.16;
      } else if (mood === "hello") {
        toUser();
        head = 0.08 * inward;
        if ((age > 0.7 && age < 0.72) || (age > 1.0 && age < 1.02)) blink = 0.16;
      } else if (mood === "doubt") {
        toUser();
        head = -0.16 * inward;
        if (inward > 0) wantL = 0.3; else wantR = 0.3;
      } else if (mood === "happy") {
        toUser();
        wantSmile = 1;
        head = Math.sin(age * 7) * 0.07;         // petit dandinement
      }
    }
    if (asleep) { wantL = wantR = 0.06; lookX = 0; lookY = -0.12; }
    const soft = 1 - Math.exp(-dt * (asleep ? 1.6 : 11));
    openL += (wantL - openL) * soft;
    openR += (wantR - openR) * soft;
    smile += (wantSmile - smile) * (1 - Math.exp(-dt * 14));

    const ease = 1 - Math.exp(-dt * 7);
    yaw += (lookX - yaw) * ease;
    pitch += (lookY - pitch) * ease;
    // elle se penche vers ce qu'elle regarde, surtout devant une carte
    const lean = head + lookX * (looking ? 0.3 : 0.12) + clamp(vx / 4500, -0.1, 0.1);
    tilt += (lean - tilt) * (1 - Math.exp(-dt * 5));

    // La pâte : elle s'arrondit en roulant, puis se tasse doucement quand elle se pose
    const pace = Math.min(Math.hypot(vx, vy) / 260, 1);
    slump += (1 - pace * 0.85 - slump) * (1 - Math.exp(-dt * (pace > 0.3 ? 5 : 2.4)));
    dragX += (clamp(vx / 1900, -0.2, 0.2) - dragX) * (1 - Math.exp(-dt * 6));
    dragZ += (clamp(vy / 1900, -0.2, 0.2) - dragZ) * (1 - Math.exp(-dt * 6));

    // Écrasement (ressort) et petit saut
    const breath = Math.sin(now * 1.7) * 0.012;
    squashV += ((breath - squash) * 210 - squashV * 11) * dt;
    squash = clamp(squash + squashV * dt, -0.32, 0.25);
    if (lift > 0 || liftV > 0) {
      liftV -= 13 * dt;
      lift += liftV * dt;
      if (lift <= 0) { squashV += liftV * 1.3; lift = 0; liftV = 0; } // atterrissage
    }

    // Clignements
    eyeSize += (1 - eyeSize) * (1 - Math.exp(-dt * 2.2));
    if (now > nextBlink && !asleep && smile < 0.1) { blink = 0.16; nextBlink = now + 2 + Math.random() * 3.5; }
    blink = Math.max(0, blink - dt);
    lid = blink > 0 ? Math.abs(blink / 0.08 - 1) : 1;
  }

  resize();
  home = perches()[0];
  x = home.x;
  y = home.y;
  ball.canvas = canvas;
  draw();
  canvas.style.opacity = "1";

  // Le grain de l'argile
  const image = new Image();
  image.onload = () => {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    gl.generateMipmap(gl.TEXTURE_2D);
    draw();
  };
  image.src = "/images/clay-grain.webp";

  // Animations désactivées dans le système : elle reste posée sous le titre, immobile.
  if (reducedMotion) {
    const place = () => {
      resize();
      home = perches()[0];
      x = home.x;
      y = home.y;
      draw();
    };
    addEventListener("resize", place);
    document.fonts?.ready.then(place);
    return;
  }

  addEventListener("resize", resize);
  if (canHover) {
    addEventListener("pointermove", (e) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
      mouseAt = activeAt = performance.now() / 1000;
      mouseSeen = true;
    }, { passive: true });
    document.documentElement.addEventListener("pointerleave", () => { mouseSeen = false; hovered = null; });
    cards.forEach((card) => {
      card.addEventListener("pointerenter", () => { hovered = card; });
      card.addEventListener("pointerleave", () => { if (hovered === card) hovered = null; });
    });
  }
  // Au scroll, elle oublie la souris et reprend sa route
  addEventListener("scroll", () => { mouseAt = -1e9; activeAt = performance.now() / 1000; }, { passive: true });
  // Surprise ! (« click » et non « pointerdown » : faire défiler avec le doigt ne la fait pas sursauter)
  addEventListener("click", (e) => {
    activeAt = performance.now() / 1000;
    const near = Math.hypot(e.clientX - x, e.clientY - (y - scrollY)) < radius * 1.25;
    const onCard = (e.target as HTMLElement).closest?.(".card");
    if (near) surprise(1);
    else if (onCard) surprise(0.6);
  });

  let last = performance.now();
  function loop(ms: number) {
    const dt = clamp((ms - last) / 1000, 0, 0.05); // jamais négatif, même à la première image
    last = ms;
    // petits pas réguliers : le mouvement est le même sur tous les écrans
    decide();
    const steps = Math.max(1, Math.ceil(dt / 0.012));
    for (let i = 0; i < steps; i++) step(dt / steps, ms / 1000);
    draw();
    requestAnimationFrame(loop); // le navigateur met en pause tout seul quand l'onglet est caché
  }
  requestAnimationFrame(loop);
}
