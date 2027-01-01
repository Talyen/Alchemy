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
    float rim = r - body * (1.0 + 0.1 * (noise(vec2(a * 2.0, uTime * 7.0)) - 0.5) + 0.34 * (arms - 0.5) * (1.0 - pull));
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

/** A warded steel shield takes the blow where it lands, and comes apart along its cracks when Block runs out. */
export const SHIELD_SHADER = `${COMMON}
uniform vec2 uCenter, uStrike;
uniform vec3 uLight;
uniform float uSize, uBroken, uForce, uFacing;
const int PIECES = 15;
/** A heater shield, one unit tall. */
float shield(vec2 q) {
  q.x = abs(q.x);
  float top = -0.5 + 0.045 * cos(q.x * 7.5), side = q.x - 0.405;
  vec2 k = q - vec2(-0.43, -0.13);
  float curve = length(k) - 0.835;
  return max(max(side, curve), top - q.y);
}
vec2 piece(int i) {
  float n = float(i), a = n * 2.39996, r = 0.07 + 0.46 * sqrt((n + 0.3) / float(PIECES));
  return uStrike + vec2(cos(a), sin(a) * 1.1) * r * (0.8 + 0.4 * hash1(n + 1.0));
}
vec3 steel(vec2 q, float d, float shine) {
  float bevel = smoothstep(0.0, -0.055, d), e = 0.006;
  vec2 slope = vec2(shield(q + vec2(e, 0)) - d, shield(q + vec2(0, e)) - d) / e;
  float groove = smoothstep(0.012, 0.0, abs(d + 0.072));
  float ring = d + 0.072;
  vec3 normal = normalize(vec3(slope * (1.0 - bevel) * 1.5 + vec2(q.x * 0.95, q.y * 0.5) * bevel, 0.85));
  vec3 sun = normalize(vec3(-0.5 * uFacing, -0.65, 0.62));
  float diffuse = max(dot(normal, sun), 0.0), gleam = pow(max(dot(reflect(-sun, normal), vec3(0, 0, 1)), 0.0), 18.0);
  float brushed = 0.86 + 0.28 * noise(vec2(q.x * 9.0, q.y * 110.0));
  vec3 c = mix(uLight, vec3(0.8, 0.87, 0.95), 0.45) * (0.13 + 0.62 * diffuse) * brushed + vec3(0.95, 0.98, 1.0) * gleam * 0.75;
  float cross = min(abs(q.x), abs(q.y + 0.12));
  c *= 1.0 - 0.35 * smoothstep(0.03, 0.018, cross) * step(ring, 0.0);
  c += uLight * smoothstep(0.008, 0.0, abs(cross - 0.026)) * step(ring, -0.01) * 0.3;
  c = mix(c, c * 0.3 + uLight * 0.5, groove);
  c += vec3(0.9, 0.96, 1.0) * exp(-pow((q.x * 0.8 + q.y * 0.5 - shine) / 0.05, 2.0)) * 0.55;
  return c;
}
void main() {
  vec2 p = (point() - uCenter) / uSize;
  float t = uTime, flash = exp(-t * 17.0), hitting = length(p - uStrike);
  vec4 o = vec4(0);
  vec3 hot = mix(uLight, vec3(1.0, 0.97, 0.9), 0.65);
  float shine = t * 4.2 - 0.9;
  if (uBroken < 0.5) {
    float punch = exp(-t * 9.0) * sin(t * 34.0), gone = 1.0 - smoothstep(0.3, 0.52, t), come = smoothstep(0.0, 0.035, t);
    vec2 q = (p - vec2(-uFacing * 0.055 * punch * uForce, 0.0)) / (1.0 + 0.06 * punch + 0.1 * (1.0 - come));
    float d = shield(q), body = smoothstep(0.004, -0.004, d), wave = hitting - easeOut(t / 0.34) * 0.95;
    vec2 pressed = q + normalize(p - uStrike + 0.0001) * exp(-pow(wave / 0.06, 2.0)) * 0.05;
    vec3 c = steel(pressed, shield(pressed), shine);
    c += hot * exp(-pow(wave / 0.035, 2.0)) * (1.0 - smoothstep(0.05, 0.34, t)) * 1.1;
    c += hot * exp(-hitting / 0.1) * flash * 3.4;
    over(o, c, body * 0.94 * come * gone);
    o.rgb += uLight * exp(-max(d, 0.0) / 0.05) * (0.45 + 1.3 * flash) * (1.0 - body) * come * gone;
  } else {
    float since = max(t - 0.05, 0.0), fade = 1.0 - smoothstep(0.34, 0.74, t);
    for (int i = 0; i < PIECES; i++) {
      float n = float(i), spin = (hash1(n + 3.0) - 0.5) * 9.0 * since;
      vec2 seed = piece(i), out2 = seed - uStrike, way = normalize(out2 + 0.0001);
      vec2 moved = way * (0.55 + 0.75 * hash1(n + 6.0)) * (1.0 - exp(-since * 4.2)) + vec2(-uFacing * 0.3 * (1.0 - exp(-since * 5.0)), 1.9 * since * since);
      vec2 k = turn(p - seed - moved, spin);
      float flip = cos(since * (4.0 + 9.0 * hash1(n + 8.0)));
      k.x /= max(abs(flip), 0.16);
      if (dot(k, k) > 0.13) continue;
      vec2 q = seed + k;
      float crack = 9.0, mine = 1.0;
      for (int j = 0; j < PIECES; j++) {
        if (j == i) continue;
        vec2 other = piece(j), apart = other - seed;
        float gap = (dot(apart, apart) * 0.5 - dot(k, apart)) / length(apart);
        gap += (noise(q * 26.0) - 0.5) * 0.02;
        crack = min(crack, gap);
      }
      float d = shield(q), edge = min(crack, -d), body = smoothstep(0.0, 0.006, edge);
      if (body <= 0.0) continue;
      vec3 c = steel(q, d, shine) * (0.5 + 0.6 * abs(flip)) + hot * pow(1.0 - abs(flip), 3.0) * 0.5;
      c += hot * smoothstep(0.03, 0.0, crack) * (0.35 + 2.4 * exp(-t * 7.0));
      c += hot * exp(-length(q - uStrike) / 0.13) * flash * 3.0;
      over(o, c, body * fade);
    }
    o.rgb += uLight * exp(-abs(hitting - 0.1 - easeOut(t / 0.45) * 0.95) / 0.03) * (1.0 - smoothstep(0.0, 0.4, t)) * 0.55;
  }
  o.rgb += hot * (0.018 / (hitting + 0.012)) * flash * 1.6;
  o.rgb += sparks(p - uStrike - vec2(uFacing * 0.12, 0.0), 0.75, t * 1.15, uBroken > 0.5 ? 38 : 24, -0.9, mix(uLight, vec3(1.0, 0.8, 0.45), 0.7)) * (0.5 + 0.5 * uForce);
  outColor = o;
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
