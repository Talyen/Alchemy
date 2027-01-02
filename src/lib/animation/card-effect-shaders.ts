/** Shaders for cards that change and for Block. Lengths are CSS pixels with y down; values above 1 glow. */
const COMMON = `#version 300 es
precision highp float;
uniform vec2 uCanvas;
uniform float uScale, uTime;
// Premultiplied color: rgb may exceed a, which reads as added light.
out vec4 outColor;
const float TAU = 6.2831853;
float hash1(float n) { return fract(sin(n * 91.345 + 3.7) * 47453.5453); }
float hash2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float sum = 0.0, amplitude = 0.5;
  for (int i = 0; i < 5; i++) { sum += amplitude * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; amplitude *= 0.5; }
  return sum;
}
vec2 curl(vec2 p) { return vec2(fbm(p), fbm(p + 17.3)) - 0.5; }
float easeOut(float x) { x = clamp(x, 0.0, 1.0); return 1.0 - pow(1.0 - x, 3.0); }
vec2 point() { return vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / uScale; }
vec2 turn(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x + s * p.y, c * p.y - s * p.x); }
float box(vec2 q, vec2 size, float radius) {
  q = abs(q) - size * 0.5 + radius;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}
float inside(float d) { return smoothstep(0.7, -0.7, d); }
/** Artwork with the same cover crop as a card tile. */
vec3 art(sampler2D picture, vec2 q, vec2 size) {
  vec2 natural = vec2(textureSize(picture, 0));
  return texture(picture, q / (natural * max(size.x / natural.x, size.y / natural.y)) + 0.5).rgb;
}
void over(inout vec4 o, vec3 color, float a) { o = vec4(mix(o.rgb, color, a), mix(o.a, 1.0, a)); }
/** Streaks thrown outward that slow, drift and go out one by one. */
vec3 sparks(vec2 p, float width, float t, int count, float lift, vec3 color) {
  vec3 light = vec3(0);
  if (t < 0.0) return light;
  for (int i = 0; i < count; i++) {
    float n = float(i), life = 0.28 + 0.62 * hash1(n + 2.0);
    if (t > life) continue;
    float a = hash1(n) * TAU, slow = exp(-t * 5.5), speed = 0.5 + 1.5 * hash1(n + 5.0);
    vec2 way = vec2(cos(a), sin(a) * 1.15);
    vec2 at = way * (0.04 + 0.34 * hash1(n + 13.0) + speed * (1.0 - slow) * 0.62) + vec2(sin(t * 8.0 + n) * 0.05 * t, -lift * t * t);
    vec2 velocity = way * speed * slow + vec2(0.0, -lift * t * 0.5) + 0.0001;
    vec2 k = p / width - at, along = normalize(velocity);
    float reach = 0.004 + 0.045 * length(velocity);
    float d = length(vec2(max(abs(dot(k, along)) - reach, 0.0), dot(k, vec2(-along.y, along.x))));
    float size = (0.0022 + 0.0032 * hash1(n + 9.0)) * (1.0 - t / life);
    light += mix(color, vec3(1.0, 0.95, 0.85), 0.35 * hash1(n + 7.0)) * pow(size / (d + size * 0.6), 2.0) * 2.2;
  }
  return light;
}
`;

/** Rot creeps in from the card's edges, the card chars, and what comes out of the ash is changed. */
export const CORRUPTION_SHADER = `${COMMON}
uniform sampler2D uSource, uOriginal, uCorrupted;
uniform vec4 uBox, uLeft;
uniform float uTilt, uRadius, uRot, uSince, uSplit;
const vec3 BLOOD = vec3(1.5, 0.07, 0.06);
const vec3 EMBER = vec3(2.6, 0.72, 0.16);
void main() {
  vec2 p = point(), q = turn(p - uBox.xy, uTilt), size = uBox.zw, u = q / size.x;
  float width = size.x, d = box(q, size, uRadius), face = inside(d), t = uSince;
  vec4 o = vec4(0);
  vec2 flow = u * 2.3 + vec2(0.0, uTime * 1.3);
  float smoke = fbm(flow + 1.9 * curl(flow + vec2(uTime * 0.4, 0.0)));
  vec2 warped = u + curl(u * 3.6) * 0.42;
  float vein = smoothstep(0.045, 0.004, abs(fbm(warped * 5.2) - 0.47));
  if (t < 0.0) {
    float halo = smoothstep(0.34, 0.78, smoke) * exp(-max(d, 0.0) / (width * (0.03 + 0.2 * uRot))) * smoothstep(0.02, 0.35, uRot);
    over(o, vec3(0.045, 0.0, 0.012), halo * 0.92);
    o.rgb += BLOOD * pow(halo, 2.4) * 0.85;
    float front = -d / width - uRot * 0.86 + (fbm(u * 3.2 + 2.0) - 0.5) * 0.62 + 0.1;
    float rotten = smoothstep(0.05, -0.07, front), beat = 0.72 + 0.28 * sin(uTime * 24.0);
    vec3 c = art(uSource, q + curl(u * 7.0 + uTime) * width * 0.05 * rotten * uRot, size);
    float shade = dot(c, vec3(0.3, 0.55, 0.15));
    c = mix(c, vec3(0.5, 0.05, 0.07) * shade * 1.25 + vec3(0.02, 0.0, 0.006), rotten * 0.93);
    c += BLOOD * vein * smoothstep(0.24, -0.1, front) * uRot * beat * 1.15;
    c += EMBER * smoothstep(0.05, 0.0, abs(front)) * smoothstep(0.02, 0.2, uRot) * 0.55;
    c += vec3(3.4, 1.5, 0.7) * smoothstep(0.1, 0.0, abs(fbm(warped * 5.2) - 0.47)) * pow(uRot, 9.0) * 1.3;
    over(o, c, face);
  } else {
    float fade = 1.0 - smoothstep(0.12, 0.72, t), big = easeOut(t / 0.62);
    vec2 away = p - uBox.xy;
    float r = length(away * vec2(1.0, 0.84)) / width, edge = r - (0.45 + 1.0 * big) + (smoke - 0.45) * 0.75;
    float cloud = smoothstep(0.16, -0.3, edge) * smoothstep(-0.95, -0.2, edge) * smoothstep(0.3, 0.72, smoke) * fade;
    over(o, vec3(0.05, 0.0, 0.014), cloud * 0.85);
    o.rgb += mix(BLOOD, EMBER, 0.35) * (pow(cloud, 2.0) * 0.28 + exp(-pow(edge / 0.055, 2.0)) * pow(fade, 3.0) * 0.5);
    if (uSplit > 0.0) {
      vec2 left = p - uLeft.xy;
      over(o, art(uOriginal, left, uLeft.zw), inside(box(left, uLeft.zw, uRadius)) * smoothstep(0.0, 0.35, uSplit));
    }
    vec3 c = art(uCorrupted, q, size);
    c += BLOOD * vein * exp(-t * 4.0) * 0.9 + vec3(2.3, 0.75, 0.4) * exp(-t * 13.0);
    c += EMBER * exp(-abs(d) / (width * 0.02)) * exp(-t * 3.6) * 0.9;
    over(o, c, face);
    float char = fbm(u * 5.5 + 4.0) * 0.8 + 0.34 * length(u), cut = 0.36 + t * 1.7;
    if (t < 0.5) {
      vec2 lifted = q / (1.0 + 0.16 * easeOut(t / 0.4));
      float left = smoothstep(cut - 0.015, cut + 0.015, char) * inside(box(lifted, size, uRadius));
      over(o, vec3(0.035, 0.006, 0.01) + (BLOOD + EMBER * 0.6) * vein * exp(-t * 7.0) * 1.4, left);
      o.rgb += EMBER * smoothstep(0.1, 0.0, char - cut) * left * 1.5;
    }
    o.rgb += sparks(away, width, t, 46, 0.55, vec3(1.0, 0.33, 0.07));
  }
  outColor = o;
}`;

/** A transmutation seal lights behind the card while its picture melts and sets into the new one. */
export const TRANSMUTATION_SHADER = `${COMMON}
uniform sampler2D uSource, uResult;
uniform vec4 uBox;
uniform vec3 uColorA, uColorB;
uniform float uRadius, uSeal, uMelt, uSince;
float line(float d, float w) { return smoothstep(w, w * 0.25, abs(d)) + 0.16 * exp(-abs(d) / (w * 4.0)); }
float polygon(vec2 q, float sides, float reach) {
  float part = TAU / sides, a = mod(atan(q.x, -q.y) + part * 0.5, part) - part * 0.5;
  return length(q) * cos(a) - reach * cos(part * 0.5);
}
float seal(vec2 q, float drawn) {
  float r = length(q), a = atan(q.x, -q.y), w = 0.011, s = 0.0;
  s += line(r - 1.0, w) + 0.75 * line(r - 0.9, w * 0.7) + 0.7 * line(r - 0.42, w * 0.8);
  s += 0.85 * line(polygon(turn(q, uTime * 0.9), 3.0, 0.9), w) * step(r, 0.91);
  s += 0.85 * line(polygon(turn(q, -uTime * 0.7), 4.0, 0.9), w) * step(r, 0.91);
  float mark = abs(fract((a + uTime * 0.5) / TAU * 36.0) - 0.5);
  s += 0.9 * smoothstep(0.42, 0.5, mark) * step(0.915, r) * step(r, 0.985) * step(0.35, hash1(floor((a + uTime * 0.5) / TAU * 36.0 + 0.5)));
  return s * smoothstep(0.0, 0.05, drawn * 1.05 - (a + 3.14159) / TAU);
}
void main() {
  vec2 p = point(), q = p - uBox.xy, size = uBox.zw, u = q / size.x;
  float width = size.x, d = box(q, size, uRadius), t = uSince, done = t < 0.0 ? 0.0 : 1.0;
  vec4 o = vec4(0);
  float open = done * easeOut(t / 0.5), gone = 1.0 - done * smoothstep(0.02, 0.45, t);
  float mark = seal(u / (1.06 + 0.5 * open), uSeal) * gone;
  o.rgb += mix(uColorA, vec3(1), 0.25) * mark * (0.9 + 0.7 * uMelt);
  o.rgb += uColorA * exp(-max(d, 0.0) / (width * 0.13)) * (0.1 + 0.55 * uMelt) * gone;
  o.a = min(0.3 * mark, 1.0);
  vec2 drift = curl(u * 2.4 + vec2(uTime * 1.3, -uTime * 1.1));
  float front = uMelt * 1.75 - length(u * vec2(1.0, 0.8)) - (fbm(u * 4.0 + drift) - 0.5) * 0.75 - 0.22;
  float drain = smoothstep(0.0, 0.16, t * 2.6 - fbm(u * 4.0 + 9.0) * 0.55 - 0.25 * length(u));
  float molten = mix(smoothstep(0.0, 0.14, front), 1.0 - drain, done);
  float swirl = molten * 0.8 * sin(length(u) * 7.0 - uTime * 5.0);
  vec2 bent = turn(q, swirl * 0.35) + curl(u * 4.0 - uTime * 0.9) * width * 0.24 * molten;
  vec3 c = mix(art(uSource, bent, size), art(uResult, bent, size), done);
  float e = 0.03, height = fbm(u * 2.3 + 1.9 * drift + uTime * 1.1);
  vec2 slope = vec2(fbm((u + vec2(e, 0)) * 2.3 + 1.9 * drift + uTime * 1.1), fbm((u + vec2(0, e)) * 2.3 + 1.9 * drift + uTime * 1.1)) - height;
  vec3 normal = normalize(vec3(-slope / e * 0.55, 1.0));
  float gleam = pow(max(dot(normal, normalize(vec3(-0.45, -0.6, 0.66))), 0.0), 26.0);
  vec3 metal = mix(uColorA * 0.46, mix(uColorA, uColorB, 0.6 * smoothstep(0.35, 0.65, height)), smoothstep(0.25, 0.7, height)) + vec3(1.0, 0.96, 0.88) * gleam * 2.1;
  c = mix(c, metal, molten * 0.96);
  c += mix(uColorA, vec3(1), 0.4) * smoothstep(0.045, 0.0, abs(front)) * (1.0 - done) * step(0.01, uMelt) * 1.7;
  c += mix(uColorA, vec3(1), 0.5) * done * drain * (1.0 - drain) * 4.0;
  if (done > 0.5) {
    float sweep = (u.x + u.y * 0.45) - (t / 0.34 * 2.2 - 1.1);
    c += mix(uColorA, vec3(1), 0.5) * (0.5 * exp(-t * 11.0) + exp(-pow(sweep / 0.1, 2.0)) * 0.75);
    c += uColorA * exp(-abs(d) / (width * 0.018)) * exp(-t * 4.0) * 1.3;
  }
  over(o, c, inside(d));
  o.rgb += sparks(q, width, t, 34, 0.8, uColorA);
  outColor = o;
}`;

/** The ingredients pour into one turning flaskful, which froths over and leaves the Potion. */
export const BREW_SHADER = `${COMMON}
uniform sampler2D uFirst, uSecond, uResult;
uniform vec4 uBoxA, uBoxB, uBox;
uniform vec3 uColorA, uColorB;
uniform float uRadius, uTiltA, uTiltB, uPair, uPull, uSince;
float bubbles(vec2 p, float t, float scale) {
  p = p * scale + vec2(0.0, t * 2.4);
  vec2 cell = floor(p), f = fract(p) - 0.5;
  float n = hash2(cell), size = 0.1 + 0.26 * hash2(cell + 7.0);
  float d = length(f - (vec2(n, hash2(cell + 3.0)) - 0.5) * 0.4) / size;
  return n > 0.45 ? smoothstep(1.0, 0.92, d) * (pow(d, 4.0) * 0.8 + 0.12) + smoothstep(0.24, 0.0, length(f - (vec2(n, hash2(cell + 3.0)) - 0.5) * 0.4 + size * 0.38) / size) * step(d, 1.0) : 0.0;
}
vec3 liquid(float blend) { return mix(uColorA, uColorB, smoothstep(0.3, 0.7, blend)); }
void main() {
  vec2 p = point(), c = uBox.xy, q = p - c;
  float width = uBox.z, r = length(q) / width, a = atan(q.y, q.x), t = uSince;
  vec2 u = q / width;
  vec4 o = vec4(0);
  if (t < 0.0) {
    float pull = uPull, twist = 3.6 * pull * pull * exp(-r * 1.5);
    vec2 bent = turn(q, -twist) + curl(u * 3.0 + uTime) * width * 0.3 * pull;
    for (int i = 0; i < 2; i++) {
      if (i == 1 && uPair < 0.5) break;
      vec4 b = i == 0 ? uBoxA : uBoxB;
      vec2 k = turn(bent + c - b.xy, i == 0 ? uTiltA : uTiltB);
      float d = box(k, b.zw, uRadius * b.z / width), melt = smoothstep(0.1, 0.75, pull * 1.25 - 0.35 * fbm(k / width * 5.0));
      vec3 own = i == 0 ? uColorA : uColorB;
      vec3 face = i == 0 ? art(uFirst, k, b.zw) : art(uSecond, k, b.zw);
      face = mix(face, own * (0.35 + 0.95 * fbm(k / width * 4.0 + uTime)), melt);
      over(o, face, inside(d) * (1.0 - smoothstep(0.8, 0.97, pull)));
      o.rgb += own * exp(-max(d, 0.0) / (width * 0.07)) * pull * (1.0 - pull) * 1.1;
    }
    float arms = 0.5 + 0.5 * sin(a * 2.0 + log(r + 0.04) * 4.6 - uTime * 15.0 + fbm(turn(u, uTime * 4.0) * 4.0) * 6.0);
    float body = 0.5 * smoothstep(0.12, 0.8, pull) * (1.0 - 0.3 * smoothstep(0.7, 1.0, pull));
    // Read around a circle, so the ripple meets itself instead of stepping where the angle wraps.
    float ripple = noise(vec2(cos(a), sin(a)) * 2.0 + vec2(0.0, uTime * 7.0));
    float rim = r - body * (1.0 + 0.1 * (ripple - 0.5) + 0.34 * (arms - 0.5) * (1.0 - pull));
    float full = smoothstep(0.012, -0.012, rim), depth = clamp(r / max(body, 0.01), 0.0, 1.0);
    vec3 brew = liquid(arms * 0.8 + 0.2 * fbm(u * 6.0 - uTime)) * (0.32 + 0.6 * pow(depth, 2.0) + 0.35 * fbm(u * 7.0 + vec2(0.0, uTime * 3.0)));
    brew += vec3(1.0, 0.98, 0.92) * (bubbles(u, uTime, 9.0) * 0.6 + bubbles(u + 4.0, uTime * 1.4, 15.0) * 0.4) * (0.4 + 0.6 * pull);
    brew += vec3(1) * smoothstep(0.3, 0.0, length(u / max(body, 0.01) - vec2(-0.36, -0.42))) * 0.9;
    brew += liquid(arms) * smoothstep(0.1, 0.0, abs(rim)) * 1.1 + vec3(1.0, 0.95, 0.85) * pow(pull, 10.0) * 1.5;
    over(o, brew, full * 0.97);
    o.rgb += liquid(0.5 + 0.5 * sin(a)) * exp(-max(rim, 0.0) / 0.13) * (1.0 - full) * 0.5 * smoothstep(0.2, 0.9, pull);
  } else {
    float d = box(q, uBox.zw, uRadius), fade = 1.0 - smoothstep(0.1, 0.55, t);
    o.rgb += liquid(0.5 + 0.5 * sin(a + 1.0)) * exp(-r / (0.2 + 0.22 * easeOut(t / 0.4))) * fade * 1.1;
    vec3 face = art(uResult, q, uBox.zw);
    face += liquid(0.5 + 0.5 * sin(a)) * exp(-t * 6.0) * 0.5 + vec3(1.0, 0.95, 0.86) * exp(-t * 15.0) * 0.4;
    face += liquid(0.5 + 0.5 * sin(a * 2.0)) * exp(-abs(d) / (width * 0.02)) * exp(-t * 3.6) * 1.2;
    over(o, face, inside(d));
    float field = 0.0, mixed = 0.0;
    vec2 slope = vec2(0);
    for (int i = 0; i < 20; i++) {
      float n = float(i), way = (n + hash1(n)) / 20.0 * TAU, speed = 0.65 + 0.85 * hash1(n + 4.0);
      vec2 out2 = vec2(cos(way), sin(way)), at = out2 * (0.08 + 0.26 * hash1(n + 20.0) + speed * (1.0 - exp(-t * 4.6)) * 0.72) + vec2(0.0, 1.5 * t * t);
      float size = (0.016 + 0.06 * pow(hash1(n + 8.0), 2.0)) * (1.0 - smoothstep(0.18, 0.62, t)), pace = 1.0 + 1.3 * exp(-t * 6.0);
      // Fast drops stretch along their path and round off as they slow.
      vec2 k = u - at;
      k = vec2(dot(k, out2) / pace, dot(k, vec2(-out2.y, out2.x)) * sqrt(pace));
      float near = size * size / (dot(k, k) + 0.00005);
      field += near;
      slope += near * near / (size * size) * (u - at);
      mixed += near * hash1(n + 12.0);
    }
    float drop = smoothstep(0.85, 1.1, field);
    // The field's slope is the droplet's surface, so each one is lit like a bead of liquid.
    vec2 lean = slope / max(length(slope), 0.001) * smoothstep(6.0, 1.0, field);
    float lit = dot(lean, normalize(vec2(-0.6, -0.8)));
    vec3 wet = liquid(mixed / max(field, 0.001)) * (0.62 + 0.4 * lit) + vec3(1) * smoothstep(0.1, 0.0, length(lean - vec2(-0.3, -0.4)) - 0.12) * 0.9;
    over(o, wet, drop * 0.96);
    o.rgb += vec3(1.0, 0.97, 0.9) * bubbles(u, t * 0.8, 8.0) * fade * smoothstep(0.25, 0.5, r) * smoothstep(1.05, 0.6, r) * 0.75;
    o.rgb += vec3(1.0, 0.97, 0.9) * exp(-r * r / (0.05 + t * 1.6)) * exp(-t * 16.0) * 2.2;
  }
  outColor = o;
}`;

/** Block turns the card's own frame to steel: it rings where the blow lands, and breaks off when Block runs out. */
export const SHIELD_SHADER = `${COMMON}
uniform vec2 uCenter, uCard, uStrike;
uniform vec3 uLight;
uniform float uRadius, uBroken, uForce, uFacing;
const int SHARDS = 34;
vec2 half2;
float frame(vec2 q) { return box(q, half2 * 2.0, uRadius / uCard.y); }
/** Plate width, heavier at the corners like a bound book. */
float plate(vec2 q) {
  vec2 k = half2 - abs(q);
  float corner = clamp(1.0 - max(k.x, k.y) / 0.19, 0.0, 1.0);
  return 0.021 + 0.05 * corner * corner;
}
/** Evenly spaced points around the frame, clockwise from the top left. */
vec2 around(float s) {
  vec2 size = half2 * 2.0;
  s = fract(s) * 2.0 * (size.x + size.y);
  if (s < size.x) return vec2(s - half2.x, -half2.y);
  s -= size.x;
  if (s < size.y) return vec2(half2.x, s - half2.y);
  s -= size.y;
  if (s < size.x) return vec2(half2.x - s, half2.y);
  return vec2(-half2.x, half2.y - (s - size.x));
}
/** Where shard i breaks from: they crowd the blow and thin out around the far side. */
vec2 shardSeed(float n) {
  float x = (n + 0.15 + 0.7 * hash1(n + 1.0)) / float(SHARDS) * 2.0 - 1.0;
  vec2 size = half2 * 2.0;
  float blow = (uFacing > 0.0 ? size.x + half2.y + uStrike.y : 2.0 * size.x + size.y + half2.y - uStrike.y) / (2.0 * (size.x + size.y));
  return around(blow + sign(x) * pow(abs(x), 1.4) * 0.5);
}
vec3 spun(vec3 v, vec3 axis, float a) {
  return v * cos(a) + cross(axis, v) * sin(a) + axis * dot(axis, v) * (1.0 - cos(a));
}
/** Distance inside an uneven five-sided chip, and the way its nearest edge faces. */
float chip(vec2 q, float n, out vec2 edge) {
  float d = -9.0;
  for (int j = 0; j < 5; j++) {
    float m = n * 5.0 + float(j), a = (float(j) + 0.85 * hash1(m + 40.0)) * TAU / 5.0;
    vec2 way = vec2(cos(a), sin(a));
    float e = dot(q, way) - 0.5 - 0.42 * hash1(m + 90.0);
    if (e > d) { d = e; edge = way; }
  }
  return d;
}
/** What polished steel mirrors when it faces this way: dark ground, a pale horizon, cold sky. */
vec3 mirrored(vec3 normal) {
  float up = -normal.y * 0.8 - normal.x * 0.45 * uFacing;
  vec3 c = mix(vec3(0.10, 0.115, 0.145), mix(vec3(0.52, 0.58, 0.67), uLight, 0.12), smoothstep(-0.55, 0.75, up));
  c += vec3(0.95, 0.98, 1.0) * exp(-pow((up - 0.3) / 0.13, 2.0)) * 0.95;
  return c + vec3(1.0, 0.72, 0.42) * exp(-pow((up + 0.45) / 0.16, 2.0)) * 0.22;
}
/** Steel torn off the frame and blown past the card, away from the attacker, tumbling as it goes. */
void debris(inout vec4 o, vec2 p, float t, float pixel, vec3 hot) {
  for (int i = 0; i < SHARDS; i++) {
    float n = float(i);
    vec2 seed = shardSeed(n);
    float apart = length(seed - uStrike), near = exp(-apart / 0.5), big = pow(hash1(n + 2.0), 1.7);
    // The break runs round the card from the blow.
    float s = t - 0.025 - apart * 0.06, life = 0.42 + 0.34 * hash1(n + 12.0);
    if (s < 0.0 || s > life) continue;
    float fan = (seed.y - uStrike.y) * 0.75 + (hash1(n + 6.0) - 0.5) * 0.75 - 0.1;
    vec2 way = vec2(-uFacing * cos(fan), sin(fan));
    float speed = (2.5 + 2.9 * hash1(n + 8.0)) * (0.5 + 0.75 * near) * (1.1 - 0.3 * big), slow = exp(-s * 4.2);
    vec2 k = p - seed - way * speed * ((1.0 - slow) / 4.2 + 0.1 * s) - vec2(0.0, 0.8 * s * s);
    vec2 velocity = way * speed * slow + vec2(0.0, 1.5 * s);
    float len = mix(0.018, 0.082, big) * (1.0 + 0.5 * hash1(n + 3.0)) * (0.85 + 0.35 * near), wid = len * (0.34 + 0.34 * hash1(n + 4.0));
    float fade = 1.0 - smoothstep(life * 0.55, life, s);
    // A thin glint hangs in the air behind each one.
    vec2 along = normalize(velocity);
    float back = clamp(-dot(k, along) / (0.075 * length(velocity)), 0.0, 1.0);
    float trail = length(k + along * back * 0.075 * length(velocity));
    o.rgb += mix(vec3(0.62, 0.74, 0.9), hot, exp(-s * 9.0)) * pow(1.0 - back, 2.0) * smoothstep(wid * 0.5, 0.0, trail) * 0.24 * fade * slow;
    if (dot(k, k) > len * len * 6.0) continue;
    // Some come toward the eye.
    k /= 1.0 + 0.9 * s * hash1(n + 10.0);
    vec3 axis = normalize(vec3(hash1(n + 14.0), hash1(n + 15.0), hash1(n + 16.0)) - 0.5);
    float spin = (9.0 + 15.0 * hash1(n + 17.0)) * (1.0 - exp(-s * 2.2)) / 2.2;
    bool upright = abs(seed.x) >= half2.x - 0.001;
    vec3 u = spun(upright ? vec3(0, 1, 0) : vec3(1, 0, 0), axis, spin), v = spun(upright ? vec3(-1, 0, 0) : vec3(0, 1, 0), axis, spin);
    vec3 normal = cross(u, v);
    float facing = normal.z, det = (facing < 0.0 ? -1.0 : 1.0) * max(abs(facing), 0.14);
    vec2 thick = normal.xy * sign(facing) * 0.007, edge, side;
    // Its shadow crosses the picture first.
    vec2 m = k - vec2(0.008, 0.018 + 0.03 * s), q = vec2(m.x * v.y - m.y * v.x, u.x * m.y - u.y * m.x) / det / vec2(len, wid);
    over(o, vec3(0.0, 0.005, 0.015), 0.38 * smoothstep(0.35, -0.35, chip(q, n, side)) * inside(frame(p) * uCard.y) * fade);
    m = k + thick;
    q = vec2(m.x * v.y - m.y * v.x, u.x * m.y - u.y * m.x) / det / vec2(len, wid);
    float soft = pixel / (wid * max(abs(facing), 0.3)), rim = smoothstep(soft, -soft, chip(q, n, side));
    vec3 wall = normalize(u * side.x + v * side.y);
    over(o, mirrored(wall) * 0.6 + vec3(1.0, 0.42, 0.1) * exp(-s * 6.0) * (0.3 + 0.9 * near), rim * fade);
    q = vec2(k.x * v.y - k.y * v.x, u.x * k.y - u.y * k.x) / det / vec2(len, wid);
    float d = chip(q, n, edge), body = smoothstep(soft, -soft, d);
    if (body <= 0.0) continue;
    // A flat hammered face, and a ground edge that catches light at its own angle.
    float bevel = smoothstep(-0.2, -0.13, d);
    vec3 up = normal * sign(facing) + (u * edge.x + v * edge.y) * bevel * 0.95;
    up.xy += (noise(q * 2.6 + n * 7.0) - 0.5) * 0.5 * (1.0 - bevel) + (noise(vec2(q.x * 2.0, q.y * 26.0) + n) - 0.5) * 0.08;
    vec3 c = mirrored(normalize(up)) * (0.82 + 0.3 * bevel);
    // Torn edges glow, and cool from yellow through orange as they fly.
    vec3 heat = mix(vec3(1.0, 0.34, 0.06), hot, exp(-s * 14.0));
    c += heat * smoothstep(-0.16, 0.02, d) * exp(-s * 5.5) * (0.5 + 1.1 * near);
    over(o, c, body * fade);
  }
}
/** Color and coverage of the plate at a point on the card. Light crosses it as the metal turns. */
vec4 steel(vec2 q, float turnBy, float soft) {
  float d = frame(q), w = plate(q), e = 0.004, across = clamp((d + w) / (w + 0.006), 0.0, 1.0);
  float body = smoothstep(-soft, soft, d + w) * smoothstep(soft, -soft, d - 0.006);
  if (body <= 0.0) return vec4(0);
  vec2 slope = normalize(vec2(frame(q + vec2(e, 0)) - d, frame(q + vec2(0, e)) - d) + 0.00001);
  // A rounded bar with a flat face: chamfers on both edges, and a fine groove inside.
  float lean = smoothstep(0.66, 1.0, across) - smoothstep(0.34, 0.0, across);
  vec3 normal = normalize(vec3(slope * lean * 1.5, 0.8));
  vec2 long2 = vec2(-slope.y, slope.x);
  float grain = noise(vec2(dot(q, long2) * 14.0, d * 900.0)) - 0.5;
  normal.xy += grain * 0.09;
  // Polished metal is mostly what it reflects: dark ground, pale horizon, cold sky.
  float up = -normal.y * 0.75 - normal.x * 0.35 * uFacing + turnBy + (q.x * 0.5 - q.y * 0.35);
  float sky = smoothstep(-0.15, 0.75, up), horizon = exp(-pow((up - 0.12) / 0.11, 2.0));
  vec3 c = mix(vec3(0.24, 0.265, 0.31), mix(vec3(0.74, 0.79, 0.86), uLight, 0.1), sky);
  c += vec3(0.95, 0.98, 1.0) * horizon * 0.5;
  // Streaks of the room slide along the bar, tighter where it bends.
  float run = dot(q, vec2(0.8, 0.62)) + turnBy * 0.42 + lean * 0.07;
  float streak = noise(vec2(run * 9.0, 3.0)) * 0.65 + noise(vec2(run * 23.0, 8.0)) * 0.35;
  c = c * mix(0.42, 1.32, smoothstep(0.28, 0.66, streak)) + vec3(0.9, 0.95, 1.0) * smoothstep(0.64, 0.8, streak) * 0.45;
  c *= 1.0 - 0.6 * smoothstep(0.1, 0.0, abs(across - 0.3));
  c *= 0.55 + 0.45 * smoothstep(0.0, 0.16, across) * smoothstep(1.0, 0.9, across);
  return vec4(c, body);
}
/** Grinding sparks: a hot spray off the struck edge that arcs, falls and cools from white to red. */
vec3 grind(vec2 p, float t, int count, float spread, float toward) {
  vec3 light = vec3(0);
  for (int i = 0; i < count; i++) {
    float n = float(i), late = 0.035 * hash1(n + 31.0), s = t - late, life = 0.16 + 0.5 * pow(hash1(n + 2.0), 1.6);
    if (s < 0.0 || s > life) continue;
    float a = (hash1(n) - 0.5) * spread, speed = (0.9 + 2.7 * pow(hash1(n + 5.0), 1.5)) * (0.65 + 0.35 * uForce), drag = exp(-s * 3.6);
    // Most of the spray is thrown back along the edge, up and down.
    a = sign(a) * pow(abs(a) / spread * 2.0, 0.6) * spread * 0.5;
    vec2 way = vec2(cos(a) * toward, sin(a) - 0.16);
    vec2 at = way * speed * (1.0 - drag) / 3.6 + vec2(0.0, 1.5 * s * s), velocity = way * speed * drag + vec2(0.0, 3.0 * s);
    vec2 k = p - at, along = normalize(velocity);
    float trail = 0.006 + 0.032 * length(velocity), back = clamp(-dot(k, along) / trail, 0.0, 1.0);
    float d = length(k + along * back * trail), cool = s / life;
    float size = (0.0016 + 0.0022 * hash1(n + 9.0)) * (1.0 - 0.75 * back) * (1.0 - cool * cool);
    vec3 heat = mix(mix(vec3(1.0, 0.95, 0.82), vec3(1.0, 0.62, 0.22), smoothstep(0.0, 0.4, cool)), vec3(0.95, 0.22, 0.06), smoothstep(0.4, 1.0, cool));
    light += heat * pow(size / (d + size * 0.55), 2.0) * (1.0 - back * 0.7) * 1.9;
  }
  return light;
}
void main() {
  vec2 p = (point() - uCenter) / uCard.y;
  half2 = uCard / uCard.y * 0.5;
  float t = uTime, flash = exp(-t * 20.0), pixel = 0.7 / uCard.y;
  vec2 from = p - uStrike;
  float reach = length(from);
  vec4 o = vec4(0);
  vec3 hot = vec3(1.0, 0.9, 0.72);
  if (uBroken < 0.5) {
    // The steel closes around the card from the point of contact, then slips away the same way round.
    float grow = t * 15.0 - reach, away = (t - 0.3) * 6.5 - reach;
    float ring = exp(-t * 7.0) * sin(reach * 38.0 - t * 120.0) * smoothstep(0.0, 0.12, grow) * 0.0045 * uForce;
    float dent = 0.034 * uForce * exp(-from.y * from.y / 0.02) * smoothstep(0.25, 0.0, abs(from.x)) * exp(-t * 11.0) * cos(t * 30.0);
    vec2 q = p + normalize(p + 0.0001) * ring + vec2(uFacing * dent, 0.0);
    float there = smoothstep(0.0, 0.05, grow) * (1.0 - smoothstep(0.0, 0.22, away));
    vec4 m = steel(q, t * 1.9 - 0.75, pixel);
    m.rgb += mix(uLight, vec3(1), 0.55) * (1.7 * smoothstep(0.34, 0.0, grow) + 1.1 * exp(-pow((away + 0.02) / 0.05, 2.0)));
    m.rgb += hot * exp(-reach / 0.085) * exp(-t * 8.0) * 2.6;
    // A soft contact shadow seats the steel on the picture.
    float d = frame(q), w = plate(q);
    over(o, vec3(0.0, 0.01, 0.025), 0.5 * exp(-max(-d - w, 0.0) / 0.014) * step(d, 0.0) * there);
    over(o, m.rgb, m.a * there);
    // Light from the blow falls across the picture.
    o.rgb += mix(uLight, hot, 0.5) * inside(d * uCard.y) * exp(-reach / 0.2) * flash * 0.55;
  } else {
    // The frame is white hot for an instant, then lifts off in pieces from the blow outward.
    float gone = smoothstep(0.0, 0.045, t - 0.02 - reach * 0.06);
    vec4 m = steel(p, t * 2.4 - 0.5, pixel);
    m.rgb += hot * (2.2 * exp(-reach / 0.3) * exp(-t * 14.0) + 0.7 * gone);
    over(o, m.rgb, m.a * (1.0 - gone));
    debris(o, p, t, pixel, hot);
    o.rgb += mix(uLight, hot, 0.5) * inside(frame(p) * uCard.y) * exp(-reach / 0.34) * flash * 0.9;
  }
  // The blow itself: a hard glint drawn out along the struck edge.
  float glint = 0.0045 / (length(from * vec2(1.0, 0.16)) + 0.003) + 0.006 / (reach + 0.006);
  o.rgb += hot * glint * flash * smoothstep(0.42, 0.0, reach) * (0.8 + 0.6 * uForce);
  o.rgb += grind(from, t, uBroken > 0.5 ? 54 : 44, uBroken > 0.5 ? 2.4 : 3.3, uBroken > 0.5 ? -uFacing : uFacing) * (0.7 + 0.3 * uForce);
  outColor = o;
}`;

/** A dropped card drives dust out low to both sides, with heavier grit that arcs and falls. Lengths are card widths. */
export const GROUND_IMPACT_SHADER = `${COMMON}
uniform vec2 uGround;
uniform vec3 uLight;
uniform float uWidth, uEnd;
void main() {
  vec2 q = (point() - uGround) / uWidth;
  float t = uTime, x = abs(q.x), y = -q.y, side = q.x < 0.0 ? -1.0 : 1.0;
  float gone = 1.0 - smoothstep(0.22, 1.0, t / uEnd);
  // The card's weight darkens the ground first.
  float shadow = 0.6 * exp(-pow(x / 0.62, 4.0) - pow((y + 0.03) / 0.06, 2.0)) * (1.0 - smoothstep(0.1, 0.5, t));
  vec4 result = vec4(0, 0, 0, shadow);

  // Each side rolls away as a low front that swells at its head and slows.
  float front = 0.42 + 0.82 * easeOut(t / 0.7), tail = 0.62 * easeOut(t / 0.9);
  float head = smoothstep(front - 0.5, front - 0.08, x);
  vec2 flow = vec2(x - 0.9 * easeOut(t / 0.7), y * 1.5 - t * 0.12) * 4.2 + vec2(side * 9.0, 0);
  flow += curl(flow * 0.8 + t * 0.9) * 1.7;
  float puff = fbm(flow), billow = fbm(flow * 2.3 + 5.0);
  float tall = (0.05 + 0.2 * easeOut(t / 0.55) * (0.35 + 0.65 * head)) * (0.55 + 0.95 * puff);
  float body = smoothstep(front + 0.06, front - 0.16, x + (puff - 0.5) * 0.3) * smoothstep(tail - 0.5, tail + 0.12, x);
  body *= smoothstep(tall, tall * 0.15, y) * smoothstep(-0.13, -0.03, y + (puff - 0.5) * 0.06);
  float dust = body * smoothstep(0.2 + 0.42 * (1.0 - gone), 0.72, puff * 0.75 + billow * 0.4) * gone;
  float lit = clamp(0.35 + 1.5 * (billow - 0.4) + 1.3 * y / max(tall, 0.02) * 0.4, 0.0, 1.0);
  vec3 color = mix(vec3(0.24, 0.19, 0.15), vec3(0.8, 0.71, 0.58), lit);
  color = mix(color, color * (0.7 + 0.6 * uLight), 0.14);
  float cover = clamp(dust * 1.25, 0.0, 0.82);
  result = vec4(result.rgb * (1.0 - cover) + color * cover, result.a * (1.0 - cover) + cover);

  for (int i = 0; i < 16; i++) {
    float n = float(i), s = mod(n, 2.0) * 2.0 - 1.0;
    vec2 from = vec2(s * (0.26 + 0.24 * hash1(n + 2.0)), 0.0);
    vec2 v = vec2(s * (0.5 + 1.5 * hash1(n + 31.0)), 0.7 + 1.35 * hash1(n + 57.0));
    vec2 at = from + v * t - vec2(0, 2.9 * t * t);
    float size = 0.008 + 0.02 * pow(hash1(n + 83.0), 2.5), land = -0.02 - 0.06 * hash1(n + 7.0);
    if (at.y < land) continue;
    vec2 d = vec2(q.x, y) - at, speed = vec2(v.x, v.y - 5.8 * t);
    // Quick pieces smear along their path.
    vec2 along = normalize(speed);
    float run = dot(d, along), smear = length(speed) * 0.005;
    d -= along * clamp(run, -smear, smear);
    d = turn(d, n * 2.1 + t * (6.0 + 12.0 * hash1(n + 11.0)) * s);
    float stone = smoothstep(0.004, -0.002, box(d, vec2(size * 1.7, size * (1.2 + 0.5 * hash1(n))), size * 0.45));
    vec3 face = mix(vec3(0.2, 0.16, 0.13), vec3(0.74, 0.65, 0.53), clamp(0.5 + d.y / size * 0.5, 0.0, 1.0));
    stone *= 1.0 - smoothstep(0.5, 0.8, t);
    result = vec4(mix(result.rgb, face, stone), mix(result.a, 1.0, stone));
  }
  outColor = result;
}`;

export const STAGE_BLUR = `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform float uFirst;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy * uTexel, h = uTexel * 0.5;
  vec3 c = texture(uSource, uv).rgb * 4.0;
  c += texture(uSource, uv + h).rgb + texture(uSource, uv - h).rgb + texture(uSource, uv + vec2(h.x, -h.y)).rgb + texture(uSource, uv + vec2(-h.x, h.y)).rgb;
  c += texture(uSource, uv + vec2(uTexel.x, 0)).rgb + texture(uSource, uv - vec2(uTexel.x, 0)).rgb + texture(uSource, uv + vec2(0, uTexel.y)).rgb + texture(uSource, uv - vec2(0, uTexel.y)).rgb;
  c /= 12.0;
  // Artwork stays within 1, so only light the effect adds can glow.
  if (uFirst > 0.5) c *= smoothstep(0.95, 1.7, max(c.r, max(c.g, c.b)));
  outColor = vec4(min(c, 8.0), 1.0);
}`;

export const STAGE_COMPOSITE = `#version 300 es
precision highp float;
uniform sampler2D uLevel0, uLevel1, uLevel2, uLevel3, uLevel4, uLevel5;
uniform vec2 uTexel;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy * uTexel;
  vec4 scene = texture(uLevel0, uv);
  vec3 c = scene.rgb + texture(uLevel1, uv).rgb * 0.2 + texture(uLevel2, uv).rgb * 0.2 + texture(uLevel3, uv).rgb * 0.18
    + texture(uLevel4, uv).rgb * 0.16 + texture(uLevel5, uv).rgb * 0.13;
  float peak = max(c.r, max(c.g, c.b));
  // Very bright light whitens instead of clipping to a flat color.
  c = c / max(1.0, 1.0 + (peak - 1.0) * 0.6) + smoothstep(1.4, 5.0, peak) * 0.5;
  c = clamp(c, 0.0, 1.0);
  outColor = vec4(c, max(clamp(scene.a, 0.0, 1.0), max(c.r, max(c.g, c.b))));
}`;
