import type { ReactionId } from "@/lib/battle";

/** Scene units: a portrait is 376 tall, centered on the origin, with y up. */
export const REACTION_PORTRAIT_HEIGHT = 376;
export const REACTION_SCENE_HEIGHT = 640;
/** Room either side of the portrait for light that leaves the frame. */
export const REACTION_SCENE_MARGIN = 338;

export const FULLSCREEN_VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const COMMON = `#version 300 es
precision highp float;
uniform float uTime, uSeed, uUnitsPerPixel;
uniform vec2 uCenter, uHalf;
// rgb is emitted light, a is how much of the portrait is dimmed.
out vec4 outColor;

const vec3 ICE = vec3(0.36, 0.78, 1.0);
const vec3 EMBER = vec3(1.0, 0.42, 0.08);
const vec3 STORM = vec3(1.0, 0.82, 0.18);
const vec3 BLOOD = vec3(0.93, 0.08, 0.1);
const vec3 RADIANCE = vec3(1.0, 0.86, 0.45);
const vec3 VENOM = vec3(0.2, 0.85, 0.26);

float hash1(float n) { return fract(sin(n * 91.345 + uSeed) * 47453.5453); }
float hash2(vec2 p) {
  p = fract(p * vec2(123.34, 456.21) + uSeed * 0.013);
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
vec2 hash22(vec2 p) { float n = hash2(p); return vec2(n, hash2(p + n + 7.1)); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float sum = 0.0, amplitude = 0.5;
  mat2 turn = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) { sum += amplitude * noise(p); p = turn * p; amplitude *= 0.5; }
  return sum;
}
float easeOut(float x) { x = clamp(x, 0.0, 1.0); return 1.0 - pow(1.0 - x, 3.0); }
float window(float t, float a, float b, float c, float d) { return smoothstep(a, b, t) * (1.0 - smoothstep(c, d, t)); }
float frameDistance(vec2 p) {
  vec2 q = abs(p) - uHalf + 20.0;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 20.0;
}
vec3 hot(vec3 color, float x) {
  x = max(x, 0.0);
  return color * x * 1.5 + mix(color, vec3(1), 0.75) * pow(max(x - 0.55, 0.0), 2.0) * 6.0;
}
float cloud(vec2 p, float t) {
  vec2 q = p / 170.0;
  return fbm(q + 2.1 * vec2(fbm(q + t * 0.5), fbm(q + 9.1 - t * 0.4)));
}
/** A tapered stroke drawn from a to b, then thinned away. */
vec3 stroke(vec2 p, vec2 a, vec2 b, float width, float t, vec3 color) {
  if (t < 0.0) return vec3(0);
  vec2 along = mix(a, b, easeOut(t / 0.07)) - a;
  float k = clamp(dot(p - a, along) / dot(along, along), 0.0, 1.0);
  float d = length(p - a - along * k);
  float thin = 1.0 - smoothstep(0.12, 0.46, t);
  float halfWidth = width * pow(sin(3.14159 * clamp(k * 0.94 + 0.03, 0.0, 1.0)), 0.8) * thin;
  float glow = exp(-max(d - halfWidth, 0.0) / (width * 2.2)) * thin * step(0.001, halfWidth);
  float core = smoothstep(1.6, -1.6, d - halfWidth) * step(0.3, halfWidth);
  return color * glow * 0.55 + mix(color, vec3(1), 0.7) * core * 2.2;
}
/** The portrait goes quiet for a beat so one mark can lead. */
float hush(vec2 p, float t) { return 0.72 * window(t, -0.01, 0.01, 0.12, 0.42) * smoothstep(1.0, -1.0, frameDistance(p)); }
vec2 scenePoint() { return gl_FragCoord.xy * uUnitsPerPixel - uCenter; }
`;

const FIRE = `
vec3 fire(float x) { x = clamp(x, 0.0, 1.25); return vec3(1.5 * smoothstep(0.0, 0.6, x), 0.95 * x * x, 0.32 * pow(x, 5.0)); }
float flames(vec2 p, float t) {
  vec2 q = p / 120.0;
  q.y -= t * 3.2;
  return fbm(q * vec2(1.25, 0.8) + vec2(fbm(q + t), fbm(q + 5.2 - t * 0.6)) * 1.7);
}
`;

const SHATTER = `
void main() {
  vec2 p = scenePoint(), a = vec2(-uHalf.x * 1.12, -uHalf.y * 0.72), b = -a, v = b - a;
  float t = uTime;
  vec3 light = stroke(p, a, b, 10.0, t, mix(ICE, vec3(1), 0.12));
  for (int i = 0; i < 7; i++) {
    float n = float(i), f = 0.2 + 0.6 * (n + hash1(n)) / 7.0, side = mod(n, 2.0) * 2.0 - 1.0, size = 60.0 + 90.0 * hash1(n + 20.0);
    vec2 from = a + v * f, dir = normalize(vec2(-v.y, v.x) * side + v * (0.5 + 0.7 * hash1(n + 4.0)));
    vec2 bend = from + dir * size * 0.5 + vec2(-dir.y, dir.x) * (hash1(n + 9.0) - 0.5) * 34.0;
    light += stroke(p, from, bend, 3.2, t - 0.04 - f * 0.03, ICE) + stroke(p, bend, from + dir * size, 1.9, t - 0.07 - f * 0.03, ICE);
  }
  outColor = vec4(light, hush(p, t));
}`;

const RUPTURE = `
void main() {
  vec2 p = scenePoint();
  vec3 light = vec3(0);
  for (int i = 0; i < 3; i++) {
    float x = (float(i) - 1.0) * 96.0;
    light += stroke(p, vec2(x + 92.0, uHalf.y * 1.16), vec2(x - 92.0, -uHalf.y * 1.16), 6.9, uTime - float(i) * 0.045, BLOOD);
  }
  outColor = vec4(light, hush(p, uTime));
}`;

const FROSTFIRE = `
const float MEET = 0.09;
void main() {
  vec2 p = scenePoint(), warp = vec2(fbm(p / 84.0 + uTime), fbm(p / 84.0 + 7.0 - uTime)) - 0.5;
  float t = uTime, since = t - MEET, r = length(p), dim = 0.0;
  vec3 light = vec3(0);
  if (since < 0.07) for (int i = 0; i < 2; i++) {
    float side = i == 0 ? -1.0 : 1.0;
    float head = side * mix(uHalf.x + 300.0, 20.0, pow(clamp(t / MEET, 0.0, 1.0), 1.5));
    vec2 k = p + warp * 90.0 - vec2(head, sin(p.x / 95.0 + side * 2.0) * 26.0);
    k.x *= side;
    float tail = exp(-max(k.x, 0.0) / 200.0) * smoothstep(-46.0, 12.0, k.x);
    float body = exp(-pow(k.y / (34.0 + 0.16 * max(k.x, 0.0)), 2.0));
    float n = i == 1 ? flames(vec2(k.y, -k.x), t * 1.6) : cloud(k * vec2(0.9, 1.9), t * 2.0);
    float amount = tail * body * smoothstep(0.22, 0.74, n + 0.1);
    light += (i == 1 ? fire(amount * 1.1) : hot(ICE, amount * 1.15)) * (1.0 - smoothstep(0.0, 0.07, since));
  }
  if (since > 0.0) {
    float big = easeOut(since / 0.6), radius = 40.0 + (uHalf.x + 93.0) * big;
    float twist = atan(p.y * 1.18, p.x) + 2.4 * big - r / 260.0;
    vec2 w = p + warp * 210.0 * big;
    float rr = length(w * vec2(0.86, 1.12));
    float shell = smoothstep(radius, radius * 0.42, rr) * smoothstep(radius * (big * 1.02 - 0.34), radius * (big * 0.9 + 0.12), rr + 24.0);
    float side = smoothstep(-0.35, 0.35, sin(twist + (fbm(p / 90.0) - 0.5) * 2.2));
    float fade = 1.0 - smoothstep(0.1, 0.74, since), cut = 0.26 + 0.34 * smoothstep(0.1, 0.74, since);
    light += (hot(ICE, smoothstep(cut, 0.8, cloud(w * 1.5, t * 1.3)) * 1.05) * (1.0 - side)
      + fire(smoothstep(cut, 0.84, flames(w, t * 1.3)) * 1.15) * side) * shell * fade;
    light += (vec3(0.8) + mix(ICE, EMBER, side)) * exp(-r / (22.0 + 90.0 * big)) * (1.0 - smoothstep(0.0, 0.15, since)) * 1.5;
    dim = 0.35 * shell * fade;
  }
  outColor = vec4(light, dim);
}`;

const TOXIC_SHOCK = `
/** Distance to the nearest cell border, plus the cell's identity. */
vec3 veins(vec2 p) {
  vec2 n = floor(p), f = fract(p), nearest, offset;
  float best = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(i, j), r = g + hash22(n + g) - f;
    float d = dot(r, r);
    if (d < best) { best = d; offset = r; nearest = g; }
  }
  float edge = 8.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = nearest + vec2(i, j), r = g + hash22(n + g) - f;
    if (dot(offset - r, offset - r) > 1e-5) edge = min(edge, dot(0.5 * (offset + r), normalize(r - offset)));
  }
  return vec3(edge, n + nearest);
}
float bolt(vec2 p, float x, float seed, float t, float width) {
  if (t < 0.0 || t > 0.3) return 0.0;
  float y = p.y / 60.0 + seed * 17.0, beat = floor(t * 26.0);
  float jag = (noise(vec2(y, seed * 9.0 + beat)) - 0.5) * 150.0 + (noise(vec2(y * 3.4, seed + beat * 3.0)) - 0.5) * 52.0;
  return width / (abs(p.x - x - jag) + width * 0.5) * (1.0 - t / 0.3) * (0.55 + 0.45 * step(0.4, fract(t * 15.0)));
}
void main() {
  vec2 p = scenePoint(), warped = p + (vec2(fbm(p / 60.0), fbm(p / 60.0 + 4.0)) - 0.5) * 80.0;
  float t = uTime, d = frameDistance(p), inside = smoothstep(1.0, -1.0, d), r = length(p), front = easeOut(t / 0.26) * (uHalf.x + 180.0);
  vec3 v = veins(warped / 76.0);
  float lit = smoothstep(0.0, 60.0, front - r + (fbm(p / 40.0) - 0.5) * 150.0), fade = 1.0 - smoothstep(0.24, 0.7, t);
  vec3 light = VENOM * 0.035 * lit * fade * inside;
  light += VENOM * 1.25 * smoothstep(0.05, 0.0, v.x) * smoothstep(0.34, 0.6, fbm(p / 110.0 + 2.0)) * lit * fade * inside;
  float buzz = 0.55 + 0.45 * step(0.45, fract(t * 17.0 + v.y * 0.37));
  light += mix(STORM, vec3(1), 0.3) * smoothstep(0.1, 0.0, v.x) * exp(-abs(front * 0.82 - r) / 42.0) * 2.4 * buzz * inside * fade;
  light += mix(STORM, vec3(1), 0.25) * (bolt(p, -90.0, 1.0, t, 2.2) + bolt(p, 110.0, 2.0, t - 0.08, 2.0) + bolt(p, 10.0, 3.0, t - 0.18, 2.6)) * 0.8 * smoothstep(60.0, -20.0, d);
  outColor = vec4(light, 0.5 * lit * fade * inside);
}`;

/** A seal drawn in blood on the floor catches light, and the light stands up out of it. */
const CONSECRATION = `
const float TAU = 6.2831853;
float line(float d, float width) { return smoothstep(width, width * 0.3, abs(d)); }
float seal(vec2 q, float reach) {
  float r = length(q), a = atan(q.x, q.y);
  float s = line(r - 1.0, 0.03) + 0.8 * line(r - 0.84, 0.018) + 0.7 * line(r - 0.36, 0.02);
  s += 0.9 * line(abs(fract(a / TAU * 24.0 + 0.5) - 0.5), 0.1) * step(0.86, r) * step(r, 0.97);
  for (int i = 0; i < 2; i++) {
    float quarter = TAU / 4.0, b = a + float(i) * quarter * 0.5;
    b = mod(b + quarter * 0.5, quarter) - quarter * 0.5;
    s += 0.85 * line(r * cos(b) - 0.59, 0.016) * step(r, 0.85);
  }
  return min(s, 1.5) * smoothstep(0.0, 0.06, reach * 1.08 - abs(a) / 3.14159);
}
void main() {
  vec2 p = scenePoint(), radius = vec2(uHalf.x * 0.9, 60.0);
  float t = uTime, base = -uHalf.y * 0.78, lit = smoothstep(0.13, 0.2, t), gone = 1.0 - smoothstep(0.38, 0.9, t);
  float turn = t * 0.5;
  vec2 q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * (vec2(p.x, p.y - base) / radius);
  vec3 light = mix(mix(BLOOD, RADIANCE, lit), vec3(1), 0.4 * lit) * seal(q, easeOut(t / 0.14)) * (1.2 + window(t, 0.14, 0.19, 0.22, 0.4)) * gone;
  float beam = 0.0, height = 115.0 * easeOut((t - 0.14) / 0.18);
  for (int i = 0; i < 2; i++) {
    float rx = radius.x * (i == 0 ? 1.0 : 0.36), u = clamp(abs(p.x) / rx, 0.0, 1.0);
    float curve = radius.y * (i == 0 ? 1.0 : 0.36) * sqrt(1.0 - u * u);
    float streak = pow(noise(vec2(p.x / 7.0 + t * 6.0, float(i) * 9.0)), 2.0) * 1.7 + 0.25;
    for (int face = 0; face < 2; face++) {
      float up = p.y - base + (face == 0 ? curve : -curve);
      beam += step(abs(p.x), rx) * smoothstep(-2.0, 6.0, up) * exp(-max(up, 0.0) / max(height, 1.0)) * (0.1 + 0.55 * pow(u, 6.0)) * streak;
    }
  }
  light += RADIANCE * beam * 0.9 * smoothstep(uHalf.y + 125.0, uHalf.y - 60.0, p.y) * lit * gone;
  float inside = smoothstep(1.0, -1.0, frameDistance(p));
  outColor = vec4(light, 0.35 * inside * window(t, 0.0, 0.05, 0.14, 0.42));
}`;

/** Venom blisters swell across the portrait and burst into flame one after another. */
const VENOMFLASH = `
void main() {
  vec2 p = scenePoint();
  float t = uTime, burning = 0.0, dim = 0.0, inside = smoothstep(1.0, -1.0, frameDistance(p));
  vec3 light = vec3(0);
  for (int i = 0; i < 11; i++) {
    float n = float(i), size = 26.0 + 40.0 * hash1(n + 3.0), starts = n * 0.012, pops = 0.1 + n * 0.022;
    vec2 center = vec2((hash1(n + 11.0) - 0.5) * 1.72 * uHalf.x, (hash1(n + 31.0) - 0.5) * 1.6 * uHalf.y) * (i < 3 ? 0.45 : 1.0);
    vec2 q = p - center - vec2(0.0, 34.0 * t);
    float d = length(q), since = t - pops;
    if (d > size * 2.7 + 46.0) continue;
    if (t > starts && since < 0.0) {
      float radius = size * easeOut((t - starts) / (pops - starts)) * (1.0 + 0.05 * sin(t * 60.0 + n)), l = d / radius;
      float body = smoothstep(1.0, 0.95, l);
      light += (VENOM * (pow(l, 5.0) * 0.95 + 0.09) + vec3(0.8, 1.0, 0.8) * smoothstep(0.3, 0.0, length(q / radius - vec2(-0.38, 0.42))) * 0.7) * body;
      dim = max(dim, 0.45 * body);
    }
    if (since > 0.0 && since < 0.55) {
      vec2 warp = vec2(fbm(q / 26.0 + n + t * 2.0), fbm(q / 26.0 - n - t * 2.0)) - 0.5;
      float l = length(q + warp * 46.0) / (size * (0.8 + 1.9 * easeOut(since / 0.32)));
      float flame = smoothstep(0.2 + 1.1 * since, 0.8, flames(q * 1.7 + n * 90.0, t * 1.2) + 0.22 - since * 0.3);
      burning = max(burning, smoothstep(1.0, 0.25, l) * flame * (1.0 - smoothstep(0.1, 0.42, since)));
      light += VENOM * exp(-abs(d - size * (1.0 + 1.6 * easeOut(since / 0.2))) / 5.0) * (1.0 - smoothstep(0.0, 0.18, since)) * 0.5;
    }
  }
  outColor = vec4(light + fire(burning * 0.85), max(dim, 0.4 * burning) * inside);
}`;

/** Blood fills the portrait, comes to the boil and goes over the top in flame. */
const BLOODBOIL = `
void main() {
  vec2 p = scenePoint();
  float t = uTime, inside = smoothstep(1.0, -1.0, frameDistance(p));
  float gone = smoothstep(0.34, 0.7, t), heat = smoothstep(0.07, 0.24, t) * (1.0 - gone);
  float level = mix(-uHalf.y - 30.0, uHalf.y * 0.34, easeOut(t / 0.22)) - gone * 150.0;
  float surface = level + (noise(vec2(p.x / 46.0 + 3.0, t * 7.0)) - 0.5) * (22.0 + 46.0 * heat) + (noise(vec2(p.x / 17.0, t * 13.0)) - 0.5) * 20.0 * heat;
  float deep = surface - p.y, pool = smoothstep(-1.5, 1.5, deep) * inside * (1.0 - smoothstep(0.42, 0.74, t));
  vec2 warp = vec2(fbm(p / 40.0 + vec2(0.0, -t * 5.0)), fbm(p / 40.0 + vec2(7.0, -t * 5.0))) - 0.5;
  float roll = fbm(p / vec2(62.0, 48.0) + warp * 2.2 + vec2(0.0, -t * 3.4)), height = (p.y + uHalf.y) / (2.0 * uHalf.y);
  float seam = smoothstep(0.045, 0.0, abs(roll - 0.5)) * smoothstep(0.62, 0.05, height);
  vec3 light = (vec3(0.85, 0.015, 0.025) * (0.08 + 0.7 * roll * roll) + fire(heat * (0.5 * seam + 0.62 * smoothstep(0.34, 0.0, height + (roll - 0.5) * 0.5))) * 0.75) * pool;
  light += mix(BLOOD * 1.3, EMBER, heat) * exp(-abs(deep) / 3.2) * inside * (1.0 - gone);
  for (int i = 0; i < 12; i++) {
    float n = float(i), age = (t - 0.04 - hash1(n + 20.0) * 0.11) / (0.13 + 0.08 * hash1(n + 2.0)), turn = floor(age), f = fract(age);
    if (age < 0.0 || t > 0.48) continue;
    float size = (11.0 + 21.0 * hash1(n * 3.0 + turn)) * sqrt(f);
    vec2 center = vec2((hash1(n * 7.0 + turn * 3.1) - 0.5) * 1.82 * uHalf.x, mix(level - 90.0 * hash1(n + turn * 5.0), level + 5.0, min(f * 1.3, 1.0)));
    vec2 q = (p - center) / size;
    float l = length(q);
    if (l < 1.0) light += (mix(BLOOD, EMBER, heat) * 1.3 * pow(l, 5.0) + vec3(1.0, 0.75, 0.6) * smoothstep(0.28, 0.0, length(q - vec2(-0.35, 0.4))) * 0.8) * inside * (1.0 - smoothstep(0.86, 1.0, f)) * (1.0 - gone);
  }
  float y = p.y - surface, side = smoothstep(uHalf.x + 26.0, uHalf.x - 30.0, abs(p.x) + (noise(vec2(p.y / 30.0 - t * 6.0, 4.0)) - 0.5) * 50.0);
  float tall = (120.0 + 190.0 * noise(vec2(p.x / 55.0, t * 4.0))) * window(t, 0.14, 0.24, 0.3, 0.66);
  float body = side * smoothstep(-6.0, 10.0, y) * (1.0 - smoothstep(0.2, 1.0, y / max(tall, 1.0)));
  float flame = smoothstep(0.4, 0.95, flames(vec2(p.x * 1.2, p.y * 0.7), t * 1.1) * 0.85 + body * 0.42) * body;
  light += mix(BLOOD * 1.7, vec3(1.25, 0.4, 0.07), smoothstep(0.45, 1.0, flame)) * flame * 1.15;
  outColor = vec4(light, max(0.94 * pool, 0.4 * flame * inside));
}`;

export interface ReactionEffectShader {
  fragment: string;
  seconds: number;
}

export const REACTION_EFFECT_SHADERS: Record<ReactionId, ReactionEffectShader> = {
  shatter: { fragment: COMMON + SHATTER, seconds: 0.6 },
  rupture: { fragment: COMMON + RUPTURE, seconds: 0.6 },
  frostfire: { fragment: COMMON + FIRE + FROSTFIRE, seconds: 0.85 },
  consecration: { fragment: COMMON + CONSECRATION, seconds: 0.9 },
  venomflash: { fragment: COMMON + FIRE + VENOMFLASH, seconds: 0.88 },
  bloodboil: { fragment: COMMON + FIRE + BLOODBOIL, seconds: 0.78 },
  toxicShock: { fragment: COMMON + TOXIC_SHOCK, seconds: 0.7 },
};

/** Halve the frame and keep neighbors; the first pass keeps only bright light. */
export const BLUR_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform float uThreshold;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy * uTexel, h = uTexel * 0.5;
  vec3 c = texture(uSource, uv).rgb * 4.0;
  c += texture(uSource, uv + h).rgb + texture(uSource, uv - h).rgb + texture(uSource, uv + vec2(h.x, -h.y)).rgb + texture(uSource, uv + vec2(-h.x, h.y)).rgb;
  c += texture(uSource, uv + vec2(uTexel.x, 0)).rgb + texture(uSource, uv - vec2(uTexel.x, 0)).rgb + texture(uSource, uv + vec2(0, uTexel.y)).rgb + texture(uSource, uv - vec2(0, uTexel.y)).rgb;
  c /= 12.0;
  if (uThreshold > 0.5) c *= smoothstep(0.55, 1.5, max(c.r, max(c.g, c.b)));
  outColor = vec4(min(c, 12.0), 1.0);
}`;

/** Glow, tone mapping and a soft canvas edge, composited over the live portrait. */
export const COMPOSITE_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uSource, uGlow0, uGlow1, uGlow2, uGlow3, uGlow4;
uniform vec2 uTexel;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy * uTexel;
  vec4 scene = texture(uSource, uv);
  vec3 c = scene.rgb + texture(uGlow0, uv).rgb * 0.22 + texture(uGlow1, uv).rgb * 0.2 + texture(uGlow2, uv).rgb * 0.17
    + texture(uGlow3, uv).rgb * 0.15 + texture(uGlow4, uv).rgb * 0.12;
  float peak = max(c.r, max(c.g, c.b));
  c = c / (1.0 + max(peak - 0.8, 0.0) * 0.55) + smoothstep(1.3, 6.0, peak) * 0.6;
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  float cover = 1.0 - (1.0 - 0.9 * max(c.r, max(c.g, c.b))) * (1.0 - clamp(scene.a, 0.0, 1.0));
  vec2 edge = smoothstep(vec2(0), vec2(0.12, 0.14), uv) * smoothstep(vec2(0), vec2(0.12, 0.14), 1.0 - uv);
  // Premultiplied, so each channel must stay within the alpha.
  outColor = vec4(min(c, vec3(max(cover, max(c.r, max(c.g, c.b))))), max(cover, max(c.r, max(c.g, c.b)))) * edge.x * edge.y;
}`;
