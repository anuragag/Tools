/* GLSL for the renderer. Everything works in view space unless a name says otherwise. */
'use strict';
const NOISE = `
float h1(float n) { return fract(sin(n) * 43758.5453); }
float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float h3(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float f2(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * n2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return s; }
float f3(vec3 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * n3(p); p = p.yzx * 2.03 + 7.1; a *= .5; } return s; }
`;

/* The room beyond the table, as a box we can shoot rays into: a tall window, plaster, a bookcase, a wooden floor. */
const ROOM = `
uniform vec3 uSky, uSkyLow, uWall; uniform float uWin;
const vec3 RL = vec3(-88., -35., -88.), RH = vec3(88., 84., 88.);
const vec4 WINDOW = vec4(-52., 12., -6., 62.); // on the wall at x = RL.x: z from, z to, y from, y to
vec3 sky(vec3 h, float b) { float t = clamp((h.y - WINDOW.z) / (WINDOW.w - WINDOW.z), 0., 1.), tr = f2(h.zy * .11) * 20.; return mix(uSkyLow, uSky, smoothstep(.12 - b * .01, .55 + b * .01, t + (tr - 10.) * .016)); }
vec3 room(vec3 ro, vec3 rd, float b, bool win) {
  vec3 k = (mix(RL, RH, step(0., rd)) - ro) / (abs(rd) + 1e-5) * sign(rd + 1e-6); k = abs(k); float t = min(k.x, min(k.y, k.z)); vec3 h = ro + rd * t, c = uWall;
  float edge = 1. - .45 * smoothstep(40., 90., abs(h.y - 20.)); 
  if (t == k.x && rd.x < 0.) { // the window wall
    float e = b + .25; vec4 q = vec4(smoothstep(WINDOW.x - e, WINDOW.x + e, h.z), smoothstep(WINDOW.y + e, WINDOW.y - e, h.z), smoothstep(WINDOW.z - e, WINDOW.z + e, h.y), smoothstep(WINDOW.w + e, WINDOW.w - e, h.y)); float w = q.x * q.y * q.z * q.w;
    float f = smoothstep(4.2 + e, 4.2 - e, min(min(h.z - WINDOW.x, WINDOW.y - h.z), min(h.y - WINDOW.z, WINDOW.w - h.y)) + 3.) ; vec2 g = vec2((h.z - WINDOW.x) / (WINDOW.y - WINDOW.x) * 2., (h.y - WINDOW.z) / (WINDOW.w - WINDOW.z) * 3.); g = abs(fract(g + .5) - .5) * vec2(32., 22.7); float m = 1. - smoothstep(1.1 - e * .5, 1.1 + e, min(g.x, g.y)) * 1.;
    vec3 fr = uWall * vec3(1.5, 1.45, 1.35) + uSky * .05; c = c * .55 * edge; c = mix(c, fr, w * min(1., m + f * .0)); if (win) c = mix(c, sky(h, b), w * (1. - min(1., m)));
  } else if (t == k.y) { if (rd.y < 0.) { float p = f2(vec2(h.x * .03, floor(h.z / 7.) * 9.)); c = vec3(.3, .17, .09) * (uWall * 1.1 + .02 * uSky) * (.6 + .8 * p); } else c *= vec3(1.1, 1.08, 1.05); }
  else if (t == k.z && rd.z < 0.) { // a bookcase, soon out of focus
    c *= edge * (1. + .5 * smoothstep(60., -88., h.x)); vec2 pf = abs(h.xy - vec2(-50., 30.)) - vec2(17., 22.); float pe = max(pf.x, pf.y); if (pe < 0.) c = pe > -1.6 ? uWall * vec3(.30, .17, .08) : pe > -6. ? uWall * 2.1 : uWall * mix(vec3(.35, .55, .6), vec3(1.5, 1.05, .55), smoothstep(16., 40., h.y + 9. * f2(h.xy * .12))) * (.6 + .8 * f2(h.xy * .3)); vec2 q = vec2(h.x + 18., h.y + 35.); if (q.x > 0. && q.x < 74. && q.y < 88.) { float sh = mod(q.y, 17.), sx = min(q.x, 74. - q.x); if (sh < 1.6 || sx < 1.6) c = uWall * vec3(.42, .25, .15); else { float row = floor(q.y / 17.), id = floor(q.x / 2.6 + row * 3.7), hh = 9. + 5. * h1(id * 3.1 + row * 7.); vec3 bk = .5 + .5 * cos(6.28 * (h1(id + row * 31.) * .55 + vec3(0., .12, .24) + .02)); bk = mix(vec3(.55, .42, .3), bk, .55) * (.25 + .6 * h1(id * 1.7)); c = sh < hh + 1.6 && h1(id * 5.3 + row) > .1 ? uWall * bk : uWall * .1; } }
  } else c *= edge * (t == k.x ? 1.12 : .8);
  return c;
}
`;

const LIGHT = { glslVersion: 'GLSL3', frag: `
precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 oC;
uniform sampler2D tC, tN, tA, tD, tH, tS; uniform mat4 uP, uPI, uV, uVI, uSM; uniform vec2 uRes; uniform float uF, uFog, uSun, uStill; uniform vec3 uEye, uSunC, uFlame, uFlameC; uniform int uSteps;
${NOISE}${ROOM}
int dim = 0; const float STEP[20] = float[20](.4142136, .7320508, .2360680, .6457513, .3166248, .6055513, .1231056, .3588989, .7958315, .3851648, .5677644, .0827625, .4031242, .5574385, .8556546, .2801099, .6811457, .8102497, .1853528, .4261498);
// each dimension starts somewhere random in every pixel, then walks evenly: far less grain than fresh dice each frame
float rnd() { uint h = uint(gl_FragCoord.x) * 1973u + uint(gl_FragCoord.y) * 9277u * 65537u + uint(dim) * 26699u * 40503u; h = h * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; h = (h >> 22u) ^ h; float a = float(h) / 4294967296.; int d = dim % 20; dim++; return fract(a + uF * STEP[d]); }
float lin(float z) { return uP[3][2] / (z * 2. - 1. + uP[2][2]); }
float D(vec2 u) { return lin(textureLod(tD, u, 0.).x); }
vec3 at(vec2 u, float z) { vec4 p = uPI * vec4(vec3(u, z) * 2. - 1., 1.); return p.xyz / p.w; }
bool march(vec3 o, vec3 d, float far, int n, float thick, out vec2 hit) {
  float j = rnd(); hit = vec2(0); if (d.z > 0.) far = min(far, (-o.z - .2) / d.z);
  for (int i = 0; i < n; i++) { float t = (float(i) + j) / float(n); t = far * (t * t * .9 + t * .1) + .012; vec3 p = o + d * t; vec4 c = uP * vec4(p, 1.); vec2 u = c.xy / c.w * .5 + .5; if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) return false; float g = -p.z - D(u); if (g > .008 + t * .012 && g < thick + t * .35) { hit = u; return true; } }
  return false;
}
vec3 past(vec2 u) { return min(textureLod(tH, u, 0.).rgb, vec3(9.)); }
mat3 basis(vec3 n) { float s = n.z >= 0. ? 1. : -1., a = -1. / (s + n.z), b = n.x * n.y * a; return mat3(vec3(1. + s * n.x * n.x * a, s * b, -s * n.x), vec3(b, s + n.y * n.y * a, -n.y), n); }
float ggx(float nh, float a) { float d = nh * nh * (a * a - 1.) + 1.; return a * a / (3.14159 * d * d); }
float lit(vec3 w) { vec4 s = uSM * vec4(w, 1.); vec3 p = s.xyz / s.w; if (any(lessThan(p.xy, vec2(0))) || any(greaterThan(p.xy, vec2(1)))) return 0.; float z = dot(textureLod(tS, p.xy, 0.), vec4(1. / 16777216., 1. / 65536., 1. / 256., 1.) * 255. / 256.); return step(p.z - .002, z); }
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  float z = texelFetch(tD, px, 0).x; vec3 P = at(vUv, z), vd = normalize(P), col; mat3 v2w = mat3(uVI); vec3 wd = v2w * vd; float far = 90.;
  if (z >= 1.) col = room(uEye, wd, .4, true);
  else {
    vec4 c0 = texelFetch(tC, px, 0), nn = texelFetch(tN, px, 0), am = texelFetch(tA, px, 0); vec3 N = normalize(nn.xyz * 2. - 1.); float r = nn.w, metal = am.w; vec3 dif = am.rgb * (1. - metal), f0 = mix(vec3(.04), am.rgb, metal), W = (uVI * vec4(P, 1.)).xyz, wn = v2w * N; far = -P.z;
    float nv = clamp(dot(N, -vd), .03, 1.), a = max(r * r, .002); vec3 O = P + N * (.012 + far * .0008); vec2 h; col = c0.rgb;
    { // bounced light: one ray over the hemisphere, answered by last frame's picture or by the room
      float u = rnd(), v = rnd() * 6.28318, s = sqrt(u); vec3 d = basis(N) * vec3(s * cos(v), s * sin(v), sqrt(1. - u)); vec3 L = march(O, d, 7., uSteps, .35, h) ? past(h) : room(W, v2w * d, 3., false); col += dif * min(L, vec3(6.));
    }
    { // the window itself is a light: one point on it, one ray
      vec3 q = vec3(RL.x + 1., mix(WINDOW.z, WINDOW.w, rnd()), mix(WINDOW.x, WINDOW.y, rnd())), l = q - W; float d2 = dot(l, l); l /= sqrt(d2); vec3 lv = transpose(v2w) * l; float nl = dot(N, lv);
      if (nl > 0.) { float A = (WINDOW.w - WINDOW.z) * (WINDOW.y - WINDOW.x) * .82, g = nl * max(0., -l.x) * A / d2; if (!march(O, lv, 7., uSteps, .35, h)) { col += dif * sky(q, 6.) * g / 3.14159; if (r > .27) { vec3 H = normalize(lv - vd); float nh = max(dot(N, H), 0.), k = a * .5, vis = .25 / ((nl * (1. - k) + k) * (nv * (1. - k) + k)); col += (f0 + (1. - f0) * pow(1. - max(dot(H, lv), 0.), 5.)) * ggx(nh, a) * vis * sky(q, 6.) * g; } } }
    }
    { // reflections: a ray through the surface's own roughness
      float u = rnd(), v = rnd() * 6.28318, ct = sqrt((1. - u) / (1. + (a * a - 1.) * u)), st = sqrt(1. - ct * ct); vec3 H = basis(N) * vec3(st * cos(v), st * sin(v), ct), d = reflect(vd, H); float nl = dot(N, d);
      if (nl > 0.) { vec3 F = f0 + (1. - f0) * pow(1. - max(dot(H, -vd), 0.), 5.); float k = a * .5, G = nl / (nl * (1. - k) + k) * nv / (nv * (1. - k) + k), nh = max(ct, .01); F *= G * max(dot(H, -vd), 0.) / (nv * nh); vec3 L = march(O, d, 16., uSteps + uSteps / 2, .45, h) ? past(h) : room(W, v2w * d, .6 + a * 40., r <= .27); col += min(F, vec3(1.)) * min(L, vec3(12.)); }
    }
  }
  if (uFog > 0.) { // dust in the air, lit where the sun reaches it
    float m = min(far, 46.), s = 0.; for (int i = 0; i < 4; i++) { vec3 q = uEye + wd * m * (float(i) + rnd()) / 4.; s += lit(q); } col += uSun * uSunC * uFog * s * .25 * m; }
  if (!all(lessThan(col, vec3(1e4)))) col = vec3(0.); oC = vec4(clamp(col, 0., 24.), z >= 1. ? 400. : far);
}` };

const ACCUM = { frag: `
precision highp float; precision highp sampler2D; in vec2 vUv; layout(location = 0) out vec4 oC; layout(location = 1) out vec4 oZ;
uniform sampler2D tL, tH, tZ, tD; uniform mat4 uPI, uVI, uNow, uWas, uWasV; uniform vec2 uRes; uniform float uMax, uStill;
vec4 cr(sampler2D t, vec2 uv) { vec2 p = uv * uRes, c = floor(p - .5) + .5, f = p - c, w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w = w1 + w2, o = w2 / w, a = (c - 1.) / uRes, b = (c + o) / uRes, d = (c + 2.) / uRes; vec4 s = texture(t, vec2(b.x, a.y)) * w.x * w0.y + texture(t, vec2(a.x, b.y)) * w0.x * w.y + texture(t, b) * w.x * w.y + texture(t, vec2(d.x, b.y)) * w3.x * w.y + texture(t, vec2(b.x, d.y)) * w.x * w3.y; return s / (w.x * w0.y + w0.x * w.y + w.x * w.y + w3.x * w.y + w.x * w3.y); }
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(tL, px, 0); float z = texelFetch(tD, px, 0).x, n = 0.; vec3 h = c.rgb;
  if (uStill > .5) { vec4 q = texelFetch(tH, px, 0); h = q.rgb; n = q.a; }
  else { vec4 p = uPI * vec4(vec3(vUv, z) * 2. - 1., 1.), w = uVI * vec4(p.xyz / p.w, 1.), a = uNow * w, b = uWas * w; vec2 u = vUv - (a.xy / a.w - b.xy / b.w) * .5; 
    if (u.x > 0. && u.y > 0. && u.x < 1. && u.y < 1.) { float e = z >= 1. ? 400. : -(uWasV * w).z, k = 1e9; for (int i = 0; i < 5; i++) { vec2 o = i == 0 ? vec2(0) : i == 1 ? vec2(1, 0) : i == 2 ? vec2(-1, 0) : i == 3 ? vec2(0, 1) : vec2(0, -1); k = min(k, abs(texture(tZ, u + o / uRes).x - e)); } if (k < e * .012 + .02) { vec4 q = cr(tH, u); h = max(q.rgb, 0.); n = clamp(texture(tH, u).a, 0., uMax); } } }
  n = min(n, uMax); // a sample far brighter than what is known settles in slowly, so single sparks never show
  float l = dot(c.rgb, vec3(.3, .6, .1)), m = dot(h, vec3(.3, .6, .1)); if (n > 3.) c.rgb *= min(1., (m * 6. + 1.2) / (l + 1e-4));
  oC = vec4(mix(h, c.rgb, 1. / (n + 1.)), n + 1.); oZ = vec4(c.a);
}` };

const CLEAN = { frag: `
precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 oC; uniform sampler2D tH, tL, tN; uniform vec2 uRes; uniform float uF;
void main() { // young pixels borrow from neighbours on the same surface until they have samples of their own
  ivec2 px = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(tH, px, 0); float z = texelFetch(tL, px, 0).a; if (c.a > 30. || z > 300.) { oC = vec4(c.rgb, z); return; }
  vec3 n = texelFetch(tN, px, 0).xyz, s = c.rgb; float w = 1., R = mix(7., .8, clamp(c.a / 30., 0., 1.)), a0 = fract(sin(dot(vec2(px), vec2(12.98, 78.2)) + uF) * 4375.5) * 6.28;
  for (int i = 0; i < 14; i++) { float r = sqrt((float(i) + .5) / 14.) * R, a = float(i) * 2.39996 + a0; ivec2 q = clamp(px + ivec2(vec2(cos(a), sin(a)) * r), ivec2(0), ivec2(uRes) - 1); vec4 t = texelFetch(tH, q, 0); float k = exp(-abs(texelFetch(tL, q, 0).a - z) / (z * .012)) * pow(max(0., 1. - distance(texelFetch(tN, q, 0).xyz, n) * 1.6), 4.) * min(t.a, 8.) / 8.; s += t.rgb * k; w += k; }
  oC = vec4(s / w, z);
}` };

const BLUR = { frag: `
precision highp float; in vec2 vUv; out vec4 oC; uniform sampler2D tC; uniform vec2 uRes; uniform float uFocus, uAp, uMaxR;
float coc(float z) { return clamp(uAp * (z - uFocus) / z, -1., 1.) * uMaxR; }
void main() { // depth of field as a real lens would spread it: every neighbour covers us if its disc reaches this far
  vec4 c = texture(tC, vUv); float s0 = coc(c.a), a = 0., r = .6, w = 1.; vec3 s = c.rgb;
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.28318;
  for (int i = 0; i < 56; i++) { r = uMaxR * sqrt((float(i) + fract(j * 1.7)) / 56.); a = float(i) * 2.39996 + j * .38; vec4 t = texture(tC, vUv + vec2(cos(a), sin(a)) * r / uRes); float k = abs(coc(t.a)); if (t.a > c.a) k = clamp(k, 0., abs(s0) * 2.); s += mix(s / w, t.rgb, smoothstep(r - 1., r + 1., k)); w += 1.; }
  oC = vec4(s / w, abs(s0));
}` };

const DOWN = { frag: `
precision highp float; in vec2 vUv; out vec4 oC; uniform sampler2D tC; uniform vec2 uPx; void main() { vec3 s = texture(tC, vUv).rgb * .5; for (int i = 0; i < 4; i++) s += texture(tC, vUv + uPx * vec2(i < 2 ? -1. : 1., i % 2 == 0 ? -1. : 1.)).rgb * .125; oC = vec4(min(s, vec3(40.)), 1.); }` };
const UP = { frag: `
precision highp float; in vec2 vUv; out vec4 oC; uniform sampler2D tC, tB; uniform vec2 uPx; void main() { vec3 s = vec3(0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture(tC, vUv + vec2(x, y) * uPx).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.) / 16.; oC = vec4(texture(tB, vUv).rgb + s, 1.); }` };

const FINAL = { frag: `
precision highp float; in vec2 vUv; out vec4 oC; uniform sampler2D tC, tF, tB; uniform vec2 uRes; uniform float uExp, uTime, uFade, uSharp; uniform vec3 uTint;
vec3 agx(vec3 c) { c = mat3(.842479, .0423282, .0423757, .0784336, .878469, .0784336, .0792237, .0791661, .879143) * c; c = clamp((log2(max(c, 1e-6)) + 12.47393) / 16.5, 0., 1.); vec3 a = c * c, b = a * a; c = 15.5 * b * a - 40.14 * b * c + 31.96 * b - 6.868 * a * c + .4298 * a + .1191 * c - .00232; float l = dot(c, vec3(.2126, .7152, .0722)); c = pow(max(c, 0.), vec3(1.28)); c = l + (c - l) * 1.32 * 1.; return mat3(1.196879, -.0528969, -.0529716, -.0980209, 1.151903, -.0980435, -.0990297, -.0989612, 1.151074) * c; }
vec3 pic(vec2 u) { vec2 h = 1.1 / uRes; vec4 b = (texture(tF, u) * 2. + texture(tF, u + h) + texture(tF, u - h) + texture(tF, u + vec2(h.x, -h.y)) + texture(tF, u - vec2(h.x, -h.y))) / 6.; vec3 c = texture(tC, u).rgb; return mix(c, b.rgb, smoothstep(.6, 1.8, b.a)); }
void main() {
  vec2 q = vUv - .5; float r = dot(q, q); vec3 c = pic(vUv); c.r = pic(vUv - q * r * .0035).r; c.b = pic(vUv + q * r * .0035).b;
  vec3 e = vec3(0); vec2 p = 1. / uRes; e += pic(vUv + vec2(p.x, 0)) + pic(vUv - vec2(p.x, 0)) + pic(vUv + vec2(0, p.y)) + pic(vUv - vec2(0, p.y)); c = max(c + (c - e * .25) * uSharp / (1. + abs(c - e * .25) * 4.), 0.);
  c = mix(c, texture(tB, vUv).rgb / 5., .05); c *= uExp * uTint * (1. - r * .75); c = agx(c);
  float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 91.7, vec2(12.9898, 78.233))) * 43758.5453) - .5; c += g * .018 * (1. - abs(dot(c, vec3(.333)) * 2. - 1.) * .6); oC = vec4(clamp(c, 0., 1.) * uFade, 1.);
}` };

/* Surfaces. `col` runs once albedo is known and may set diffuseColor.rgb, roughnessFactor and metalnessFactor; `bump` returns a height. */
const WOOD = `
vec3 wood(vec3 p, float id, vec3 a, vec3 b, out float ro, out float ht) { // grain runs along x
  p.x += id * 37.; float w = f2(vec2(p.x * .055, p.z * .32 + id * 11.)), t = p.z * .75 + w * 6.5 + p.y * .5, ring = abs(fract(t) * 2. - 1.); ring = smoothstep(.0, .95, ring); float fine = n2(vec2(p.x * .7, p.z * 26.)), pore = smoothstep(.72, .95, n2(vec2(p.x * 1.9, p.z * 48. + id * 5.))) * (.45 + .55 * ring), wide = f2(vec2(p.x * .03, p.z * .11) + id * 3.);
  vec3 c = mix(a, b, clamp(ring * .55 + fine * .3 + (wide - .5) * .9, 0., 1.)); c *= 1. - pore * .5; c *= .82 + .36 * h1(id * 9.7); ro = .36 + pore * .3 + (fine - .5) * .1; ht = -pore * .010 - (1. - ring) * .0025 + fine * .002; return c; }
`;
const SURF = {
  table: { fn: WOOD, col: `float id = floor(vW.z / 8.5 + 40.), sz = abs(fract(vW.z / 8.5) - .5) * 8.5; float ro, ht; diffuseColor.rgb = wood(vW, id, vec3(.052, .024, .012), vec3(.23, .115, .055), ro, ht); float gap = smoothstep(4.25 - .055, 4.25 - .015, sz); diffuseColor.rgb *= 1. - gap * .8; float sm = f2(vW.xz * .35 + 4.), sc = smoothstep(.965, 1., n2(vec2(dot(vW.xz, vec2(.8, .6)) * .35, dot(vW.xz, vec2(-.6, .8)) * 24.))); roughnessFactor = clamp(ro * .72 + (sm - .5) * .32 + sc * .08, .13, .8); float rg = abs(length(vW.xz - vec2(9.8, 10.6)) - 1.75); float st = smoothstep(.1, .02, rg) * smoothstep(.35, .6, f2(vW.xz * .9)); diffuseColor.rgb *= 1. - st * .35; vH = ht - gap * .03 - sc * .0012;` },
  frame: { fn: WOOD, col: `float ro, ht; bool side = abs(vW.x) > abs(vW.z); vec3 q = side ? vW.zyx : vW; diffuseColor.rgb = wood(q * vec3(1., 1., 1.6), side ? 5. : 8., vec3(.13, .058, .026), vec3(.42, .22, .105), ro, ht); float mt = abs(abs(vW.x) - abs(vW.z)); diffuseColor.rgb *= smoothstep(-.01, .03, mt) * .6 + .4; roughnessFactor = ro * .8; vH = ht * .8 - smoothstep(.03, 0., mt) * .02;` },
  paint: { fn: '', col: `float m = f3(vW * 7.), fi = n3(vW * 46.), gr = n3(vW * vec3(150.)); vec3 c = diffuseColor.rgb; float lm = dot(c, vec3(.3, .6, .1)); c = mix(vec3(lm), c, .86) * .82; c *= .84 + .32 * m; c *= .97 + .06 * fi; // hand mixed, brushed on
    float up = smoothstep(.5, 1., wN.y); c = mix(c, c * 1.12 + .012, up * .5); float cav = smoothstep(.55, .25, m) * .25; c *= 1. - cav; diffuseColor.rgb = c; roughnessFactor = mix(.74, .34, vK) + (fi - .5) * .1 + (m - .5) * .15; vH = (n3(vW * vec3(26., 60., 26.)) * .0022 + gr * .0006) * (vK > .5 ? .55 : 1.4) + (vK < .5 ? f3(vW * 13.) * .012 : 0.);` },
  water: { fn: 'varying vec4 vL; varying vec4 vDg; varying float vDeep; varying vec2 vT; uniform float uTime;', col: `vec2 p = vW.xz; float w = f2(p * 1.3 + uTime * .025); vec4 e = vec4(vT.y, 1. - vT.x, 1. - vT.y, vT.x); vec4 q = mix(vec4(9.), e, step(.5, vL)); float d = min(min(q.x, q.y), min(q.z, q.w)); vec4 g = vec4(length(vT - vec2(1, 0)), length(vT - vec2(1)), length(vT - vec2(0, 1)), length(vT)); g = mix(vec4(9.), g, step(.5, vDg)); d = min(d, min(min(g.x, g.y), min(g.z, g.w))) + (w - .5) * .16; 
    vec3 c = mix(vec3(.035, .30, .31), vec3(.010, .085, .17), smoothstep(.1, 1., vDeep + (w - .5) * .5)); c = mix(vec3(.16, .46, .40), c, smoothstep(0., .5, d)); float f = max(smoothstep(.075, .045, d), smoothstep(.028, .012, abs(d - .2 - .02 * sin(uTime * .6 + p.x * 3.))) * smoothstep(.42, .6, n2(p * 9.))); diffuseColor.rgb = mix(c, vec3(.78, .82, .78), f * .9); roughnessFactor = mix(.045, .5, f); vH = (n2(p * 5. + vec2(uTime * .16, uTime * .11)) + n2(p * 7.3 - vec2(uTime * .13, -uTime * .17)) * .7) * .011 + f * .008;` },
  glaze: { fn: '', col: `float s = n3(vW * 34.), b = f3(vW * 3.); diffuseColor.rgb *= .92 + .16 * b; diffuseColor.rgb *= 1. - smoothstep(.87, .93, s) * .45; roughnessFactor = .2 + b * .12; vH = b * .02;` },
  cloth: { fn: '', col: `vec2 p = vW.xz * 17.; float fa = smoothstep(.05, .01, length(fwidth(vW))), a = sin(p.x * 3.14159) * sin(p.y * 3.14159) * fa, t = mix(1., n2(p * vec2(1., .15)) + n2(p * vec2(.15, 1.)), fa); diffuseColor.rgb *= .72 + .2 * t + .12 * a; roughnessFactor = .93; vH = a * .012 + t * .01;` },
  paper: { fn: '', col: `float f = f2(vW.xz * 9.), g = n2(vW.xz * 90.); diffuseColor.rgb *= .93 + .09 * f; roughnessFactor = .84; vH = g * .0016 + f * .004;` },
  wax: { fn: 'uniform vec3 uGlow; uniform float uTop;', col: `float f = f3(vW * 2.2); diffuseColor.rgb *= .92 + .14 * f; roughnessFactor = .42 + f * .12; vH = f * .05; totalEmissiveRadiance += uGlow * exp(-max(0., uTop - vW.y) * 1.25) * (.8 + .4 * f);` },
  metal: { fn: '', col: `float f = f3(vW * 2.6), g = n3(vW * vec3(60., 9., 60.)); metalnessFactor = 1.; diffuseColor.rgb *= .72 + .4 * f; roughnessFactor = .17 + f * .22; vH = g * .002 + f * .01;` },
  coffee: { fn: 'uniform float uTime;', col: `float r = length(vU - .5) * 2., f = f2(vW.xz * 4.); diffuseColor.rgb = mix(vec3(.022, .008, .003), vec3(.30, .13, .045), smoothstep(.82, 1., r) * .8 + smoothstep(.62, .72, f) * .12); roughnessFactor = .06; vH = n2(vW.xz * 2.4 + uTime * .12) * .006;` },
  plain: { fn: '', col: `float f = f3(vW * 9.); diffuseColor.rgb *= .92 + .16 * f; roughnessFactor = clamp(roughnessFactor + (f - .5) * .25, .1, 1.); vH = n3(vW * 40.) * .0016;` },
};
