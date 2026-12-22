"use strict";
const $ = id => document.getElementById(id);

/* ================= SAME WEBTOOL MODEL (ported verbatim) =================
   Photographic WebGL Earth + real sun + 36 realistic satellites in
   6 real orbital planes, exactly as the previous QR webtool.
   Only geometry/texture paths adapted to the app hero; app panel kept. */
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Optional simulated clock for previews/tests: ?sim=07:00&simLon=69.11
   freezes the view over that longitude at that local time. Normal
   use (no params) always follows the real clock. */
const _qs = new URLSearchParams(location.search);
const SIM_TIME = _qs.get("sim");
const SIM_LON = _qs.has("simLon") ? parseFloat(_qs.get("simLon")) : null;
/* Closer-Earth variant (?zoom=close): Earth big and cropped by the
   frame edges like the approved teaser thumbnail (diameter ~116%
   of frame width). Default view is unchanged. */
const ZOOM_CLOSE = _qs.get("zoom") === "close";
function earthGeom(W, H) {
  if (ZOOM_CLOSE) return { cx: W / 2, cy: H * 0.52, R: W * 0.44 };
  return { cx: W / 2, cy: H * 0.52, R: Math.min(W * 0.42, H * 0.30) };
}
const heroEl = document.getElementById("hero");
function heroW(){ return heroEl.clientWidth; }
function heroH(){ return heroEl.clientHeight; }
function nowDate() {
  const d = new Date();
  if (SIM_TIME) {
    const p = SIM_TIME.split(":");
    d.setHours(parseInt(p[0], 10) || 0, parseInt(p[1], 10) || 0, 0, 0);
  }
  return d;
}

/* ---------- pure black space: twinkling stars only ---------- */
let _stars = null, _starLoop = false;
function buildStars(W, H) {
  const rand = mulberry32(777);
  _stars = [];
  for (let i = 0; i < 460; i++) {
    const r = rand();
    _stars.push({
      x: rand() * W, y: rand() * H,
      rad: r > 0.96 ? 1.7 : 0.5 + rand() * 0.9,
      a: 0.15 + rand() * 0.75,
      col: r > 0.92 ? "255,226,180" : r > 0.7 ? "180,230,255" : "255,255,255",
      sparkle: r > 0.975,
      phase: rand() * 6.2832, speed: 0.6 + rand() * 1.8
    });
  }
}
let _lastStar = 0;
function drawBackdrop(now) {
  if (now && now - _lastStar < 33) { requestAnimationFrame(drawBackdrop); return; }
  _lastStar = now || 0;
  const cv = document.getElementById("bg"), ctx = cv.getContext("2d");
  const _dpr = Math.min(devicePixelRatio || 1, 2);
  if (cv.width !== heroW() * _dpr || cv.height !== heroH() * _dpr || !_stars) {
    cv.width = heroW() * _dpr; cv.height = heroH() * _dpr;
    buildStars(heroW(), heroH());
  }
  ctx.setTransform(_dpr, 0, 0, _dpr, 0, 0);
  const t = (now || 0) / 1000;
  ctx.fillStyle = "#000000"; ctx.fillRect(0, 0, heroW(), heroH());
  for (const st of _stars) {
    const a = st.a * (0.55 + 0.45 * Math.sin(t * st.speed + st.phase));
    ctx.fillStyle = "rgba(" + st.col + "," + a.toFixed(3) + ")";
    ctx.beginPath(); ctx.arc(st.x, st.y, st.rad, 0, 6.2832); ctx.fill();
    if (st.sparkle) {
      ctx.strokeStyle = "rgba(200,240,255," + (a * 0.55).toFixed(3) + ")";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(st.x - 7, st.y); ctx.lineTo(st.x + 7, st.y);
      ctx.moveTo(st.x, st.y - 7); ctx.lineTo(st.x, st.y + 7);
      ctx.stroke();
    }
  }
  if (!_starLoop) { _starLoop = true; requestAnimationFrame(drawBackdrop); }
  else if (now) requestAnimationFrame(drawBackdrop);
}

/* ---------- Real-time sunlight (verified over 24 hours) ----------
   Subsolar point (where the sun is directly overhead) from the
   actual date/time, NOAA low-precision solar math. Checked every
   hour for Digri, Sindh (25.16N 69.11E) on 13 Dec 2026:
   sunrise 07:00 PKT, solar noon 12:18 PKT (max elevation 41.7
   deg), sunset 17:36 PKT; subsolar longitude moves exactly
   15 deg/hour westward as Earth rotates eastward. The shader
   lights the day side from this direction and the visible sun
   disc is placed from the same vector, so the lit side of the
   Earth always faces the sun you see. */
function subsolarPoint(date) {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const n = jd - 2451545.0;
  const L = (280.460 + 0.9856474 * n) % 360;
  const g = (357.528 + 0.9856003 * n) % 360 * Math.PI / 180;
  const lam = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) % 360 * Math.PI / 180;
  const eps = (23.439 - 0.0000004 * n) * Math.PI / 180;
  let ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)) * 180 / Math.PI;
  if (ra < 0) ra += 360;
  const decl = Math.asin(Math.sin(eps) * Math.sin(lam)) * 180 / Math.PI;
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
  let lon = -((gmst * 15 - ra) % 360);
  if (lon < -180) lon += 360;
  if (lon > 180) lon -= 360;
  return { lat: decl, lon };
}
/* Sun direction in Earth-fixed texture space (matches the shader's
   lon = atan(Ne.x, Ne.z), lat = asin(Ne.y) mapping). */
function sunDirection(date) {
  const sp = subsolarPoint(date);
  const la = sp.lat * Math.PI / 180, lo = sp.lon * Math.PI / 180;
  return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
}
/* Viewer's approximate longitude from their timezone (UTC+5 -> 75E). */
const USER_LON = SIM_LON !== null ? SIM_LON : -new Date().getTimezoneOffset() / 4;

function updateLiveEarthPill() {
  const tx = document.getElementById("liveClock");
  if (!tx) return;
  const now = nowDate(); const sp = subsolarPoint(now);
  let H = USER_LON - sp.lon;
  while (H > 180) H -= 360; while (H < -180) H += 360;
  const state = Math.abs(H) > 102 ? "night side - city lights on" : H < -78 ? "sunrise" : H <= 78 ? "day side - sun is up" : H <= 102 ? "sunset" : "night side - city lights on";
  tx.textContent = "LIVE EARTH - " + now.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}) + " - " + state;
}
updateLiveEarthPill(); setInterval(updateLiveEarthPill, 30000);

/* ---------- The visible sun ----------
   Drawn on its own canvas behind the Earth (so the Earth occludes
   it when it passes behind). Position comes from the same real
   sun vector that lights the shader, transformed into view
   space: when the sun is near the Earth's limb plane (sunrise,
   sunset, and the day/night edges as Earth rotates) the disc and
   corona appear on the correct side — east (right) in the
   morning, west (left) in the evening, low in the south in
   winter. At midday it is behind the camera and at midnight
   behind the Earth, so it correctly fades out. */
let _sunSprite = null, _sunSpriteWarm = -1;
function sunSprite(warm) {
  const bucket = Math.round(warm * 4);
  if (_sunSprite && bucket === _sunSpriteWarm) return _sunSprite;
  _sunSpriteWarm = bucket;
  const S = 640, c = document.createElement("canvas");
  c.width = S; c.height = S;
  const ctx = c.getContext("2d"), px = S / 2, py = S / 2, R = S / 2.6;
  const mid = warm > 0.5 ? "255,196,96" : "255,224,150";
  const outer = warm > 0.5 ? "255,140,52" : "255,190,90";
  ctx.globalCompositeOperation = "lighter";
  let g = ctx.createRadialGradient(px, py, 0, px, py, R * 1.3);
  g.addColorStop(0, "rgba(" + outer + ",0.50)");
  g.addColorStop(0.35, "rgba(" + outer + ",0.20)");
  g.addColorStop(1, "rgba(" + outer + ",0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(px, py, R * 1.3, 0, 6.2832); ctx.fill();
  g = ctx.createRadialGradient(px, py, 0, px, py, R * 0.57);
  g.addColorStop(0, "rgba(" + mid + ",0.85)");
  g.addColorStop(0.45, "rgba(" + mid + ",0.32)");
  g.addColorStop(1, "rgba(" + mid + ",0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(px, py, R * 0.57, 0, 6.2832); ctx.fill();
  const fl = R * 1.42;
  const lg = ctx.createLinearGradient(px - fl, py, px + fl, py);
  lg.addColorStop(0, "rgba(" + mid + ",0)");
  lg.addColorStop(0.5, "rgba(255,244,214,0.50)");
  lg.addColorStop(1, "rgba(" + mid + ",0)");
  ctx.fillStyle = lg;
  ctx.beginPath();
  ctx.ellipse(px, py, fl, Math.max(1.2, R * 0.015), 0, 0, 6.2832);
  ctx.fill();
  const dr = R * 0.21;
  g = ctx.createRadialGradient(px - dr * 0.25, py - dr * 0.25, dr * 0.1, px, py, dr);
  g.addColorStop(0, "rgba(255,252,240,1)");
  g.addColorStop(0.72, "rgba(255,240,200,1)");
  g.addColorStop(0.94, "rgba(" + mid + ",0.96)");
  g.addColorStop(1, "rgba(" + outer + ",0.85)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(px, py, dr, 0, 6.2832); ctx.fill();
  _sunSprite = c;
  return c;
}
function drawSun(sunV, cx, cy, R) {
  const cv = document.getElementById("sun");
  if (!cv) return;
  const ctx = cv.getContext("2d");
  const dpr = Math.min(devicePixelRatio || 1, 3);
  if (cv.width !== heroW() * dpr || cv.height !== heroH() * dpr) {
    cv.width = heroW() * dpr; cv.height = heroH() * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, heroW(), heroH());
  const sx = sunV[0], sy = sunV[1], sz = sunV[2];
  const xy = Math.hypot(sx, sy);
  if (xy < 0.05) return;
  /* Visible when the sun is near the limb plane; fades as it moves
     behind the camera (midday, sz -> +1) or behind Earth
     (midnight, sz -> -1). */
  const az = Math.abs(sz);
  let alpha = 1 - Math.max(0, (az - 0.35) / 0.55);
  alpha = Math.max(0, Math.min(1, alpha));
  alpha = alpha * alpha * (3 - 2 * alpha);
  if (alpha <= 0.01) return;
  const dx = sx / xy, dy = -sy / xy * 0.18;  // canvas y is down; vertical compressed so the low winter sun stays in the visible sky above the card
  const dist = R * 1.15;
  const px = cx + dx * dist, py = cy + dy * dist;
  /* Warmth: deep gold/orange near sunrise & sunset (sun low,
     |sz| small), bright white-gold when higher. Sprite is
     pre-rendered (per warmth bucket) so the flow never sticks. */
  const warm = Math.max(0, 1 - az / 0.45);
  const size = R * 2.6;               // sprite R-unit matches draw scale
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = alpha;
  ctx.drawImage(sunSprite(warm), px - size / 2, py - size / 2, size, size);
  ctx.restore();
  window.__sunScreen = { x: px, y: py, alpha, sz };
}

/* ---------- WebGL Earth (photographic textures) ---------- */
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}
function initEarth(textures) {
  const cv = document.getElementById("earth");
  const gl = cv.getContext("webgl", { alpha: true, antialias: true }) ||
             cv.getContext("experimental-webgl", { alpha: true });
  if (!gl) { // graceful fallback: slowly panning flat map disc
    cv.style.inset = "0"; cv.style.width = "100%"; cv.style.height = "100%";
    const ctx = cv.getContext("2d");
    let off = 0;
    (function draw() {
      cv.width = heroW(); cv.height = heroH();
      const _g = earthGeom(heroW(), heroH());
      const R = _g.R, cx = _g.cx, cy = _g.cy;
      window.__earthGeom = { cx, cy, R };
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.2832); ctx.clip();
      off = (off + 0.25) % (R * 2);
      ctx.drawImage(textures.day, cx - R - off, cy - R, R * 4, R * 2);
      ctx.drawImage(textures.day, cx - R - off + R * 4, cy - R, R * 4, R * 2);
      const sh = ctx.createRadialGradient(cx - R * 0.4, cy - R * 0.4, R * 0.2, cx, cy, R * 1.05);
      sh.addColorStop(0, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,4,14,0.72)");
      ctx.fillStyle = sh; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
      ctx.restore();
      requestAnimationFrame(draw);
    })();
    return;
  }
  const vsSrc = "attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }";
  const fsSrc = `
    precision highp float;
    uniform sampler2D uDay, uLights, uClouds;
    uniform vec2 uCenter, uRes;
    uniform float uRadius, uLon, uTilt, uCloudLon, uTime;
    uniform vec3 uSun;
    vec3 rotY(vec3 v, float a){ float c=cos(a), s=sin(a); return vec3(v.x*c+v.z*s, v.y, -v.x*s+v.z*c); }
    vec3 rotX(vec3 v, float a){ float c=cos(a), s=sin(a); return vec3(v.x, v.y*c-v.z*s, v.y*s+v.z*c); }
    void main(){
      vec2 uv = (gl_FragCoord.xy - uCenter) / uRadius;
      float r2 = dot(uv, uv);
      float edge = smoothstep(1.0, 0.996, sqrt(r2));
      if (edge <= 0.0) discard;
      vec3 N = vec3(uv.x, uv.y, sqrt(max(0.0, 1.0 - r2)));
      vec3 Ne = rotY(rotX(N, -uTilt), uLon);
      float lon = atan(Ne.x, Ne.z);
      float lat = asin(clamp(Ne.y, -1.0, 1.0));
      vec2 tuv = vec2(lon / 6.2831853 + 0.5, 0.5 + lat / 3.14159265);
      vec3 dayTex = texture2D(uDay, tuv).rgb;
      vec3 lights = texture2D(uLights, tuv).rgb;
      /* Photographic Blue Marble texture: true Earth colours,
         only a gentle lift so it glows against black space. */
      vec3 day = dayTex * 1.10;
      float ocean = smoothstep(0.04, 0.16, dayTex.b - max(dayTex.r, dayTex.g));
      /* Movable clouds (v15): identical photographic cloud layer,
         coverage and colours to the approved v13/thumbnail Earth --
         only the motion is added. Clouds drift gently with latitude
         shear (tropics one way, mid-latitudes the other, like real
         winds) and their edges slowly evolve, so systems visibly
         move and change over the surface instead of sitting still. */
      float shear = sin(lat * 2.4) * 0.6 + sin(lat * 5.1) * 0.25;
      vec2 warp = vec2(sin(tuv.y * 19.0 + uTime * 0.10)
                       + sin(tuv.x * 11.0 - uTime * 0.07),
                       cos(tuv.x * 15.0 - uTime * 0.08));
      vec2 cuv = vec2(fract(tuv.x + uCloudLon + shear * uTime * 0.00042
                            + warp.x * 0.0035),
                      clamp(tuv.y + warp.y * 0.0022, 0.0, 1.0));
      float cloud = texture2D(uClouds, cuv).r;
      /* Real sunlight: diff is the cosine of the angle between this
         point on Earth and the subsolar point for the current time.
         The lit side always faces the visible sun disc. */
      float diff = dot(normalize(Ne), uSun);
      float dayF = 0.035 + 1.04 * smoothstep(-0.20, 0.72, diff);
      vec3 col = day * dayF;
      /* cloud shadows: sample the cloud layer offset toward the sun */
      vec3 sunV0 = rotX(rotY(uSun, -uLon), uTilt);
      float cloudShadow = texture2D(uClouds, vec2(fract(cuv.x - sunV0.x*0.008), cuv.y + sunV0.y*0.004)).r;
      col *= 1.0 - cloudShadow * 0.30 * smoothstep(-0.05, 0.4, diff);
      float night = smoothstep(0.24, -0.20, diff);
      col += lights * (0.05 + 1.85 * night) * vec3(1.0, 0.90, 0.74);
      float term = pow(max(0.0, 1.0 - abs(diff + 0.04) * 3.4), 2.0);
      col += vec3(0.95, 0.48, 0.20) * term * 0.10;
      float cloudLight = 0.03 + 1.04 * smoothstep(-0.28, 0.66, diff);
      vec3 cloudCol = vec3(0.97, 0.985, 1.0) * cloudLight
                    + vec3(0.95, 0.45, 0.18) * term * 0.35;
      float cloudAlpha = clamp(cloud * 0.92, 0.0, 0.72);
      col = mix(col, cloudCol, cloudAlpha);
      /* City lights shine through the wispy clouds, exactly as in
         the approved thumbnail: restore the light the cloud layer
         covered so the night side stays bright and golden. */
      col += lights * (1.85 * night) * vec3(1.0, 0.90, 0.74)
             * cloudAlpha * 0.92;
      /* Sun glint on the oceans, as seen from orbit. */
      vec3 sunV = rotX(rotY(uSun, -uLon), uTilt);
      vec3 halfV = normalize(sunV + vec3(0.0, 0.0, 1.0));
      float spec = pow(max(dot(N, halfV), 0.0), 90.0) * ocean
                 * smoothstep(-0.05, 0.35, diff);
      col += vec3(0.75, 0.88, 1.0) * spec * 0.9;
      /* Atmosphere: thin blue rim hugging the limb, brightest on
         the day side, fine bright edge line like real photos. */
      float rim = pow(1.0 - N.z, 2.7);
      float rimDay = 0.30 + 0.85 * smoothstep(-0.45, 0.45, diff);
      col += vec3(0.24, 0.62, 1.0) * rim * 0.95 * rimDay;
      col += vec3(0.55, 0.85, 1.0) * pow(1.0 - N.z, 7.0) * 0.65 * rimDay;
      col += vec3(0.65, 0.88, 1.0) * pow(1.0 - N.z, 16.0) * 0.8 * rimDay;
      col += vec3(1.0, 0.55, 0.22) * pow(1.0 - N.z, 3.5) * term * 0.55;
      gl_FragColor = vec4(col, edge);
    }`;
  function shader(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(prog); gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const pLoc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(pLoc);
  gl.vertexAttribPointer(pLoc, 2, gl.FLOAT, false, 0, 0);
  function tex(img, unit) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const aniso = gl.getExtension("EXT_texture_filter_anisotropic") ||
                  gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic");
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : "";
    if (aniso && !/swiftshader|software/i.test(renderer))
      gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT,
                       Math.min(16, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }
  tex(textures.day, 0); tex(textures.lights, 1); tex(textures.clouds, 2);
  gl.uniform1i(gl.getUniformLocation(prog, "uDay"), 0);
  gl.uniform1i(gl.getUniformLocation(prog, "uLights"), 1);
  gl.uniform1i(gl.getUniformLocation(prog, "uClouds"), 2);
  const uCenter = gl.getUniformLocation(prog, "uCenter");
  const uRadius = gl.getUniformLocation(prog, "uRadius");
  const uLon = gl.getUniformLocation(prog, "uLon");
  const uTilt = gl.getUniformLocation(prog, "uTilt");
  const uCloudLon = gl.getUniformLocation(prog, "uCloudLon");
  const uTime = gl.getUniformLocation(prog, "uTime");
  const uSun = gl.getUniformLocation(prog, "uSun");
  const TILT = 0.16;
  gl.uniform1f(uTilt, TILT);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const startLon = USER_LON * Math.PI / 180;        // viewer's side of Earth first
  /* Earth rotates in relation to the sun: the view longitude
     advances eastward (one full turn ~115 s so the flow is
     visible), the real sun vector stays fixed to the clock, so
     the terminator and the visible sun disc move correctly
     across the Earth exactly as they do over 24 real hours.
     In sim mode the phase is frozen at the viewer's longitude
     so each simulated hour shows its true state. */
  const speed = (reduceMotion || SIM_TIME) ? 0 : (Math.PI * 2) / 115;
  const t0 = performance.now();
  /* Smooth-flow guard: rotation is driven by the clock (never by
     frame count), and if a slow phone cannot hold the frame rate
     the Earth render scale steps down automatically so the flow
     stays continuous instead of sticking. */
  let renderScale = 1, emaDt = 16, lastNow = 0, slowFrames = 0;
  function frame(now) {
    if (lastNow) {
      const dt = now - lastNow;
      if (dt > 0 && dt < 1000) emaDt = emaDt * 0.85 + dt * 0.15;
      if (emaDt > 28 && renderScale > 0.6) {
        if (++slowFrames > 5) { renderScale = Math.max(0.6, renderScale - 0.1); slowFrames = 0; }
      } else { slowFrames = 0;
        if (emaDt < 19 && renderScale < 1) renderScale = Math.min(1, renderScale + 0.01); }
    }
    lastNow = now;
    const dpr = Math.min(devicePixelRatio || 1, 2) * renderScale;  // HD Earth, capped for fast mobile render
    const W = heroW(), H = heroH();
    const _g = earthGeom(W, H);
    const Rcss = _g.R;
    const S = Math.ceil(Rcss * 2.24);        // disc bounding box (+rim)
    if (cv.width !== S * dpr || cv.height !== S * dpr) {
      cv.width = S * dpr; cv.height = S * dpr;
      cv.style.width = S + "px"; cv.style.height = S + "px";
      cv.style.left = (_g.cx - S / 2) + "px";
      cv.style.top = (_g.cy - S / 2) + "px";
      gl.viewport(0, 0, cv.width, cv.height);
    }
    const R = Rcss * dpr;
    window.__earthGeom = _g;
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(uCenter, S * dpr / 2, S * dpr / 2);
    gl.uniform1f(uRadius, R);
    const t = (now - t0) / 1000;
    const lonNow = startLon + speed * t;
    gl.uniform1f(uLon, lonNow);
    const sun = sunDirection(nowDate());            // real sun, updates with the clock
    gl.uniform3f(uSun, sun[0], sun[1], sun[2]);
    gl.uniform1f(uCloudLon, (t * 0.0032) % 1);
    gl.uniform1f(uTime, SIM_TIME ? 40 : t);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    /* Sun disc from the same vector, in view space:
       sunV = rotX(rotY(sun, -lon), tilt) — identical transform
       to the shader, so disc and lit side always agree. */
    const cy1 = Math.cos(-lonNow), sy1 = Math.sin(-lonNow);
    const rx = sun[0] * cy1 + sun[2] * sy1, ry = sun[1], rz = -sun[0] * sy1 + sun[2] * cy1;
    const cx1 = Math.cos(TILT), sx1 = Math.sin(TILT);
    const sunV = [rx, ry * cx1 - rz * sx1, ry * sx1 + rz * cx1];
    drawSun(sunV, _g.cx, _g.cy, Math.min(R / dpr, W * 0.42));
    window.__sunState = { sunV, lonDeg: lonNow * 180 / Math.PI,
                          subsolar: subsolarPoint(nowDate()) };
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

drawBackdrop();
addEventListener("resize", () => { _stars = null; });
Promise.all([loadImage("static/earth-day.jpg"), loadImage("static/earth-night.jpg"), loadImage("static/earth-clouds.jpg")])
  .then(([day, lights, clouds]) => { initEarth({ day, lights, clouds }); const pv=document.getElementById("earthPreview"); if(pv) pv.remove(); })
  .catch(() => { /* textures are embedded; this should never run */ });

/* ---------- Orbiting satellites: real orbital regimes ----------
   Thirty-six satellites circle the Earth (zoomed to match the
   approved thumbnail framing, diameter ~76% of frame width) the way
   real satellites circulate: each flies in its own orbital PLANE,
   defined by inclination + node, at a radius and speed set by its
   regime. Researched regimes: LEO (160-2,000 km, ~90-100 min laps,
   fastest), ISS-type 51.6 deg inclination, sun-synchronous polar
   ~97.4 deg (near pole-to-pole, slightly retrograde), MEO GPS-type
   55 deg (higher, slower), GEO equatorial (highest, slowest, hangs
   over one longitude). Angular speed follows Kepler: omega ~ r^-1.5,
   so higher satellites visibly move slower. Time is compressed for
   the visual, but the relative speeds and planes are real.
   Drawn on two canvases so each satellite passes behind the Earth
   on the far side of its orbit and in front on the near side. */
(function initSatellites() {
  const back = document.getElementById("satsBack");
  const front = document.getElementById("satsFront");
  if (!back || !front) return;
  const bctx = back.getContext("2d"), fctx = front.getContext("2d");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Orbital planes: inc = inclination (rad), node = plane rotation,
  // r = orbit radius rel. Earth radius, n = satellites, size = base
  // sprite size (a little smaller than the previous build).
  const PLANES = [
    { name: "LEO equatorial",  inc: 0.06, node: 0.3, r: 1.10, n: 5, size: 0.70 },
    { name: "LEO 28.5 deg",    inc: 0.50, node: 1.4, r: 1.13, n: 6, size: 0.66 },
    { name: "ISS 51.6 deg",    inc: 0.90, node: 2.6, r: 1.16, n: 6, size: 0.64 },
    { name: "SSO polar 97.4",  inc: 1.70, node: 0.9, r: 1.19, n: 7, size: 0.60 },
    { name: "MEO GPS 55 deg",  inc: 0.96, node: 4.2, r: 1.30, n: 7, size: 0.54 },
    { name: "GEO equatorial",  inc: 0.02, node: 5.5, r: 1.38, n: 5, size: 0.50 }
  ];
  const OMEGA0 = 0.16; // visual angular speed at r = 1.10 (LEO)
  for (const pl of PLANES) pl.omega = OMEGA0 * Math.pow(1.10 / pl.r, 1.5);
  const SATS = [];
  PLANES.forEach((plane, pi) => {
    for (let k = 0; k < plane.n; k++) {
      SATS.push({ plane, phase: (k / plane.n) * Math.PI * 2 + pi * 0.83,
                  seed: (pi * 7 + k) * 0.37 });
    }
  }); // 36 satellites across 6 real orbital planes

  // Pre-rendered REAL satellite sprite, modelled on real spacecraft:
  // boxy bus wrapped in gold MLI foil with panel seams, silver top deck,
  // two large blue solar-panel wings with cell grid + silver frames,
  // white parabolic dish with feed arm, antenna mast, adapter ring.
  const sprite = document.createElement("canvas");
  sprite.width = 1320; sprite.height = 960;
  (function paintSprite() {
    const ctx = sprite.getContext("2d");
    ctx.translate(660, 480); ctx.scale(12, 12);   // design space: 110 x 80, Ultra HD supersampled
    const rr = (x, y, w, h, r) => { ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); };
    /* ---- solar wings (behind bus) ---- */
    for (const dir of [-1, 1]) {
      // yoke / boom from bus to wing root
      ctx.strokeStyle = "#c8cfd6"; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(dir * 8, 0); ctx.lineTo(dir * 17, 0); ctx.stroke();
      ctx.strokeStyle = "rgba(140,150,160,0.9)"; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(dir * 8, -4); ctx.lineTo(dir * 17, 0);
      ctx.lineTo(dir * 8, 4); ctx.stroke();
      // three panel segments per wing
      for (let seg = 0; seg < 3; seg++) {
        const px = dir > 0 ? 17 + seg * 12.4 : -17 - (seg + 1) * 12.4;
        const grad = ctx.createLinearGradient(px, -13, px + 11.4, 13);
        grad.addColorStop(0, "#2a6db3"); grad.addColorStop(0.45, "#17497e");
        grad.addColorStop(0.75, "#1d5c9c"); grad.addColorStop(1, "#0e2f52");
        ctx.fillStyle = grad; rr(px, -13, 11.4, 26, 1.2); ctx.fill();
        // solar-cell grid
        ctx.strokeStyle = "rgba(150,210,255,0.42)"; ctx.lineWidth = 0.22;
        for (let i = 1; i < 8; i++) {
          ctx.beginPath(); ctx.moveTo(px + i * 1.425, -13);
          ctx.lineTo(px + i * 1.425, 13); ctx.stroke();
        }
        for (let i = 1; i < 14; i++) {
          ctx.beginPath(); ctx.moveTo(px, -13 + i * 1.857);
          ctx.lineTo(px + 11.4, -13 + i * 1.857); ctx.stroke();
        }
        // cell bus-bars + per-cell highlight dots (real panel detail)
        ctx.strokeStyle = "rgba(220,240,255,0.55)"; ctx.lineWidth = 0.3;
        for (let i = 1; i < 4; i++) {
          ctx.beginPath(); ctx.moveTo(px + i * 2.85, -13);
          ctx.lineTo(px + i * 2.85, 13); ctx.stroke();
        }
        ctx.fillStyle = "rgba(190,225,255,0.35)";
        for (let cx2 = 0; cx2 < 8; cx2++) for (let cy2 = 0; cy2 < 14; cy2++)
          ctx.fillRect(px + cx2 * 1.425 + 0.25, -13 + cy2 * 1.857 + 0.25, 0.5, 0.5);
        // specular sheen sweep
        const sheen = ctx.createLinearGradient(px, -13, px + 11.4, 13);
        sheen.addColorStop(0, "rgba(255,255,255,0.30)");
        sheen.addColorStop(0.35, "rgba(255,255,255,0.02)");
        sheen.addColorStop(1, "rgba(255,255,255,0.14)");
        ctx.fillStyle = sheen; rr(px, -13, 11.4, 26, 1.2); ctx.fill();
        // silver frame
        ctx.strokeStyle = "rgba(215,228,238,0.95)"; ctx.lineWidth = 1.0;
        rr(px, -13, 11.4, 26, 1.2); ctx.stroke();
      }
    }
    /* ---- bus: gold MLI foil box with 3D side face ---- */
    // right side face (darker gold)
    ctx.fillStyle = "#8a5f1e";
    ctx.beginPath(); ctx.moveTo(9, -13); ctx.lineTo(13, -9);
    ctx.lineTo(13, 12); ctx.lineTo(9, 15); ctx.closePath(); ctx.fill();
    // top deck (silver)
    const deck = ctx.createLinearGradient(-9, -16, 13, -9);
    deck.addColorStop(0, "#e8edf1"); deck.addColorStop(1, "#9aa7b1");
    ctx.fillStyle = deck;
    ctx.beginPath(); ctx.moveTo(-9, -13); ctx.lineTo(-5, -16.5);
    ctx.lineTo(13, -16.5); ctx.lineTo(9, -13); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(240,246,250,0.8)"; ctx.lineWidth = 0.7; ctx.stroke();
    // front face: crinkled gold foil
    const foil = ctx.createLinearGradient(-9, -13, 9, 15);
    foil.addColorStop(0, "#f7d774"); foil.addColorStop(0.3, "#d99a2b");
    foil.addColorStop(0.55, "#b97a1a"); foil.addColorStop(0.8, "#e5b84e");
    foil.addColorStop(1, "#96650f");
    ctx.fillStyle = foil; rr(-9, -13, 18, 28, 1.6); ctx.fill();
    // foil panel seams + crinkle highlights
    ctx.strokeStyle = "rgba(90,55,5,0.55)"; ctx.lineWidth = 0.6;
    for (const yy of [-6, 1, 8]) {
      ctx.beginPath(); ctx.moveTo(-9, yy); ctx.lineTo(9, yy); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(0, 15); ctx.stroke();
    ctx.strokeStyle = "rgba(255,240,190,0.5)";
    for (const [x1, y1, x2, y2] of [[-8,-11,-3,-7],[-2,-4,4,-8],[2,3,8,0],[-7,5,-2,9],[1,11,7,8],[-6,12,-1,13]]) {
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
    // dense crinkled-foil facets: tiny light/dark triangles like real MLI
    let fseed = 42;
    const frand = () => { fseed = (fseed * 16807) % 2147483647; return fseed / 2147483647; };
    for (let i = 0; i < 90; i++) {
      const fx = -8.6 + frand() * 17.2, fy = -12.6 + frand() * 27.2;
      const fs = 0.9 + frand() * 1.8;
      ctx.fillStyle = frand() > 0.5 ? "rgba(255,236,170,0.28)" : "rgba(110,66,8,0.26)";
      ctx.beginPath(); ctx.moveTo(fx, fy);
      ctx.lineTo(fx + fs, fy + fs * 0.4); ctx.lineTo(fx + fs * 0.3, fy + fs);
      ctx.closePath(); ctx.fill();
    }
    // sunlight shading: bright upper-left, shadow lower-right
    const shade = ctx.createLinearGradient(-9, -13, 9, 15);
    shade.addColorStop(0, "rgba(255,255,240,0.22)");
    shade.addColorStop(0.5, "rgba(255,255,255,0)");
    shade.addColorStop(1, "rgba(40,20,0,0.30)");
    ctx.fillStyle = shade; rr(-9, -13, 18, 28, 1.6); ctx.fill();
    ctx.strokeStyle = "rgba(255,244,205,0.95)"; ctx.lineWidth = 1.0;
    rr(-9, -13, 18, 28, 1.6); ctx.stroke();
    // equipment boxes + lens on the front face
    ctx.fillStyle = "#5c4a22"; rr(-7.5, -11, 6, 4.5, 0.8); ctx.fill();
    ctx.fillStyle = "#d7dee5"; rr(2.5, -11, 5, 4.5, 0.8); ctx.fill();
    ctx.fillStyle = "#10161c";
    ctx.beginPath(); ctx.arc(0, 4.5, 4.4, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = "#c8cfd6"; ctx.lineWidth = 1.1; ctx.stroke();
    ctx.fillStyle = "#7fd4ff";
    ctx.beginPath(); ctx.arc(-1.3, 3.2, 1.5, 0, 6.2832); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.beginPath(); ctx.arc(-1.8, 2.7, 0.6, 0, 6.2832); ctx.fill();
    /* ---- adapter ring + nozzle below bus ---- */
    ctx.fillStyle = "#aeb9c2"; rr(-6.5, 15, 13, 3.4, 1); ctx.fill();
    ctx.fillStyle = "#6e7a84";
    ctx.beginPath(); ctx.moveTo(-3.4, 18.4); ctx.lineTo(3.4, 18.4);
    ctx.lineTo(4.6, 22.5); ctx.lineTo(-4.6, 22.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#39434c";
    ctx.beginPath(); ctx.ellipse(0, 22.5, 4.6, 1.3, 0, 0, 6.2832); ctx.fill();
    /* ---- white parabolic dish on top deck, tilted toward viewer ---- */
    ctx.strokeStyle = "#d7dee5"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-3, -16); ctx.lineTo(-5.5, -20); ctx.stroke();
    const dish = ctx.createRadialGradient(-9, -27, 1, -5.5, -24, 11);
    dish.addColorStop(0, "#ffffff"); dish.addColorStop(0.7, "#dfe7ee");
    dish.addColorStop(1, "#a9b7c2");
    ctx.fillStyle = dish;
    ctx.beginPath(); ctx.ellipse(-5.5, -24, 10.5, 6.4, -0.5, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = "rgba(240,246,250,0.95)"; ctx.lineWidth = 1.0; ctx.stroke();
    ctx.strokeStyle = "rgba(140,155,168,0.85)"; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.ellipse(-5.5, -24, 6.8, 4.0, -0.5, 0, 6.2832); ctx.stroke();
    ctx.lineWidth = 0.45; ctx.strokeStyle = "rgba(150,165,180,0.6)";
    for (const rr2 of [3.4, 8.6]) {
      ctx.beginPath(); ctx.ellipse(-5.5, -24, rr2, rr2 * 0.61, -0.5, 0, 6.2832); ctx.stroke();
    }
    for (let i = 0; i < 8; i++) {  // radial dish ribs
      const ang = i / 8 * 6.2832;
      ctx.beginPath(); ctx.moveTo(-5.5, -24);
      ctx.lineTo(-5.5 + Math.cos(ang - 0.5) * 10.2, -24 + Math.sin(ang - 0.5) * 6.2);
      ctx.stroke();
    }
    // feed arm + receiver
    ctx.strokeStyle = "#e8edf1"; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(-5.5, -24); ctx.lineTo(-8.5, -29.5); ctx.stroke();
    ctx.fillStyle = "#39434c";
    ctx.beginPath(); ctx.arc(-8.5, -29.5, 1.7, 0, 6.2832); ctx.fill();
    ctx.fillStyle = "#ffd76a";
    ctx.beginPath(); ctx.arc(-8.5, -29.5, 0.8, 0, 6.2832); ctx.fill();
    /* ---- antenna mast + beacon base (blink drawn per-frame) ---- */
    ctx.strokeStyle = "#d7dee5"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(6, -16.5); ctx.lineTo(6, -24); ctx.stroke();
    ctx.fillStyle = "#ff5a4e";
    ctx.beginPath(); ctx.arc(6, -25, 1.9, 0, 6.2832); ctx.fill();
  })();

  /* Position on an orbital plane: u = angle along the orbit.
     Start in the equatorial plane, tilt by inclination, then rotate
     the whole plane by its node. Depth z>0 is the near side. */
  function orbitPoint(g, pl, u) {
    const cu = Math.cos(u), su = Math.sin(u);
    if (pl.ci === undefined) { pl.ci = Math.cos(pl.inc); pl.si = Math.sin(pl.inc);
      pl.cn = Math.cos(pl.node); pl.sn = Math.sin(pl.node); }
    const ci = pl.ci, si = pl.si, cn = pl.cn, sn = pl.sn;
    const x1 = pl.r * cu, y1 = pl.r * su * ci, z1 = pl.r * su * si;
    const X = x1 * cn + z1 * sn;
    const Z = -x1 * sn + z1 * cn;
    return { x: g.cx + X * g.R, y: g.cy - y1 * g.R, depth: Z / pl.r };
  }
  function drawRing(ctx, g, pl, frontHalf) {
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= 120; i++) {
      const u = (i / 120) * Math.PI * 2;
      const p = orbitPoint(g, pl, u);
      if ((p.depth >= 0) !== frontHalf) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; }
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = "rgba(87,220,255,0.16)";
    ctx.lineWidth = 1.0;
    ctx.stroke();
  }
  const t0 = performance.now();
  function frame(now) {
    const dpr = Math.min(devicePixelRatio || 1, 2);  // HD satellites, capped for mobile
    const W = heroW(), H = heroH();
    for (const cv of [back, front]) {
      if (cv.width !== W * dpr || cv.height !== H * dpr) {
        cv.width = W * dpr; cv.height = H * dpr;
      }
    }
    const g0 = window.__earthGeom || earthGeom(W, H);
    /* In close mode orbits hug the visible limb (like the thumbnail
       satellites at the frame corners) instead of flying off-screen. */
    const g = g0; window.__satCount = SATS.length;
    const t = reduceMotion ? 8 : Math.max(0, (now - t0) / 1000);
    const fit = Math.max(0.55, Math.min(1.1, g.R / 300));
    for (const [ctx, frontHalf] of [[bctx, false], [fctx, true]]) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
      ctx.clearRect(0, 0, W, H);
      for (const sat of SATS) {
        const o = sat.plane;
        const a = sat.phase + t * o.omega;
        const p = orbitPoint(g, o, a);
        if ((p.depth >= 0) !== frontHalf) continue;
        const p2 = orbitPoint(g, o, a + 0.02);
        const heading = Math.atan2(p2.y - p.y, p2.x - p.x);
        const depthK = (p.depth + 1) / 2;
        const scale = o.size * (0.72 + 0.45 * depthK) * fit;
        ctx.save();
        ctx.globalAlpha = 0.55 + 0.45 * depthK;
        ctx.translate(p.x, p.y);
        ctx.rotate(heading);
        // signal waves on the larger, nearer satellites only
        if (o.size >= 0.64) {
          for (let i = 0; i < 3; i++) {
            const k = (((t * 0.55 + sat.seed + i / 3) % 1) + 1) % 1;
            ctx.beginPath();
            ctx.arc(10 * scale, -8 * scale, (8 + k * 30) * scale, -2.25, -0.65);
            ctx.strokeStyle = "rgba(95,227,255," + (0.65 * (1 - k)).toFixed(3) + ")";
            ctx.lineWidth = 1.8;
            ctx.stroke();
          }
        }
        ctx.drawImage(sprite, -55 * scale, -40 * scale, 110 * scale, 80 * scale);
        if ((t * 1.4 + sat.seed) % 1 < 0.16) { // blinking beacon
          ctx.fillStyle = "#ffdf8a";
          ctx.beginPath(); ctx.arc(6 * scale, -25 * scale, 2.2 * scale + 0.6, 0, 6.2832); ctx.fill();
        }
        ctx.restore();
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();

/* ================= PHISHING LINK ENGINE (same proven rules) ================= */
const SHORTENERS = new Set(["bit.ly","tinyurl.com","t.co","rb.gy","cutt.ly","is.gd","v.gd","ow.ly","rebrand.ly","bl.ink","tiny.cc","s.id","shorturl.at","qr.ae","t.ly","clck.ru","gg.gg"]);
const BAD_TLDS = new Set(["tk","ml","ga","cf","gq","xyz","top","click","link","zip","mov","work","buzz","icu","rest","quest","cam","monster","online","site","fun","live","shop"]);
const BRANDS = {
  paypal:["paypal.com"], amazon:["amazon.com","amazon.co.uk","amazon.de","amazon.in"],
  google:["google.com","google.co.uk","google.com.pk"], microsoft:["microsoft.com","live.com","office.com"],
  apple:["apple.com","icloud.com"], facebook:["facebook.com","fb.com"], instagram:["instagram.com"],
  whatsapp:["whatsapp.com","wa.me"], netflix:["netflix.com"], easypaisa:["easypaisa.com.pk"],
  jazzcash:["jazzcash.com.pk"], binance:["binance.com"], coinbase:["coinbase.com"],
  linkedin:["linkedin.com"], github:["github.com"]
};
const KEYWORDS = ["login","verify","secure","update","confirm","wallet","prize","free","gift","claim","password","otp","account","signin","banking","suspended","urgent","winner","reward"];
const SLD = new Set(["com","co","org","net","gov","edu","ac"]);
function registrableDomain(host) {
  const p = host.split(".");
  if (p.length >= 3 && SLD.has(p[p.length - 2]) && p[p.length - 1].length === 2) return p.slice(-3).join(".");
  return p.length >= 2 ? p.slice(-2).join(".") : host;
}
function scanUrl(raw) {
  let url = (raw || "").trim();
  if (!url) return null;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(url)) url = "https://" + url;
  let u; try { u = new URL(url); } catch (e) { return null; }
  const host = u.hostname.toLowerCase(), domain = registrableDomain(host);
  const subdomain = host.endsWith("." + domain) ? host.slice(0, -(domain.length + 1)) : "";
  const path = u.pathname.toLowerCase();
  let score = 100; const flags = [];
  const deduct = (pts, text) => { score -= pts; flags.push([pts, text]); };
  const isIP = /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  if (isIP) deduct(30, "Link goes to a raw IP address, not a real domain");
  if (SHORTENERS.has(domain)) deduct(20, "Shortened link (" + domain + ") hides the real destination");
  const tld = host.includes(".") ? host.split(".").pop() : "";
  if (BAD_TLDS.has(tld)) deduct(15, "Suspicious domain ending (." + tld + ") often used by scammers");
  if (u.protocol !== "https:") deduct(15, "No HTTPS — connection is not encrypted");
  if (url.split("://")[1].split("/")[0].includes("@")) deduct(20, "'@' in the address hides the real destination");
  if (host.startsWith("xn--") || host.includes(".xn--")) deduct(15, "Punycode domain (xn--) can fake a trusted name");
  for (const [brand, official] of Object.entries(BRANDS)) {
    if (official.includes(domain)) continue;
    if (subdomain.includes(brand) || path.includes(brand) || domain.split(".")[0].includes(brand)) {
      deduct(25, "Pretends to be " + brand[0].toUpperCase() + brand.slice(1) + " but the domain is " + domain);
      break;
    }
  }
  if ((host.match(/\./g) || []).length >= 4) deduct(10, "Too many subdomains — a classic hiding trick");
  const label = domain.split(".")[0];
  if ((label.match(/-/g) || []).length >= 3) deduct(8, "Domain stuffed with hyphens");
  if (/\d/.test(label) && !isIP) deduct(5, "Numbers inside the domain name");
  if (url.length > 75) deduct(8, "Unusually long link");
  if (u.port && u.port !== "80" && u.port !== "443") deduct(10, "Non-standard port (" + u.port + ")");
  const hits = KEYWORDS.filter(k => path.includes(k) || subdomain.includes(k));
  if (hits.length) deduct(Math.min(5 * hits.length, 15), "Pressure words in the link: " + hits.slice(0, 3).join(", "));
  score = Math.max(0, score);
  const band = score >= 70 ? "LOW RISK" : score >= 40 ? "MEDIUM RISK" : "HIGH RISK";
  return { score, band, flags, url };
}
function isWebLink(text) {
  const t = text.trim();
  if (/\s/.test(t)) return false;
  if (/^https?:\/\/\S+$/i.test(t)) return true;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(t)) return false;
  return /^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(t);
}

/* ================= UI ================= */
let toastTimer;
function toast(msg) {
  const el = $("toast"); el.textContent = msg; el.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 3400);
}
let countAnim;
function runScan(value) {
  const res = scanUrl(value || "");
  if (!res) { toast("That does not look like a valid link. Paste the full link from the QR code."); return; }
  $("scanning").hidden = false;
  setTimeout(() => {
    $("scanning").hidden = true;
    const color = res.band === "LOW RISK" ? "#2ee66b" : res.band === "MEDIUM RISK" ? "#ffb02e" : "#ff5252";
    const arc = $("arc");
    arc.style.stroke = color;
    arc.style.strokeDashoffset = "326.7";
    requestAnimationFrame(() => requestAnimationFrame(() => {
      arc.style.strokeDashoffset = (326.7 * (1 - res.score / 100)).toFixed(1);
    }));
    if (countAnim) cancelAnimationFrame(countAnim);
    const numEl = $("scoreNum"), t0 = performance.now();
    $("scorePct").textContent = "%";
    (function tick(now) {
      const k = Math.min(1, (now - t0) / 1050), e = 1 - Math.pow(1 - k, 3);
      numEl.textContent = Math.round(res.score * e);
      if (k < 1) countAnim = requestAnimationFrame(tick); else numEl.textContent = res.score;
    })(t0);
    const bandEl = $("band");
    bandEl.textContent = res.score + " / 100 — " + res.band;
    bandEl.className = "band " + (res.band === "LOW RISK" ? "low" : res.band === "MEDIUM RISK" ? "med" : "high");
    $("checked").textContent = "Checked: " + res.url;
    $("flagsBox").innerHTML = res.flags.length
      ? "<ul class='flags'>" + res.flags.map((f, i) =>
          "<li style='animation-delay:" + (i * .18) + "s'><span class='warn'>⚠</span><span>" +
          f[1].replace(/</g, "&lt;") + "</span><span class='pts'>-" + f[0] + "</span></li>").join("") + "</ul>"
      : "<p class='clean'>✓ No red flags found in the link itself. Still never enter a password or code on a page a QR code sent you to.</p>";
    saveHistory(res);
    document.querySelector(".results").scrollIntoView({behavior: "smooth", block: "nearest"});
  }, 650);
}
function handleDecoded(text) {
  const box = $("extracted");
  box.hidden = false;
  $("extractedVal").textContent = text;
  if (isWebLink(text)) {
    $("extractedCap").textContent = "Link found inside the QR code";
    $("extractedWarn").hidden = true;
    $("url").value = text.trim();
    runScan(text.trim());
  } else {
    $("extractedCap").textContent = "Text found inside the QR code";
    const w = $("extractedWarn");
    w.textContent = "This QR code does not contain a web link, so there is no link to score. " +
      "Read it carefully before acting on it — never send money or codes because a QR code told you to.";
    w.hidden = false;
    box.scrollIntoView({behavior: "smooth", block: "nearest"});
  }
}
/* history (device only) */
function saveHistory(res) {
  try {
    const h = JSON.parse(localStorage.getItem("qr-history") || "[]");
    h.unshift({url: res.url, score: res.score, band: res.band, at: Date.now()});
    localStorage.setItem("qr-history", JSON.stringify(h.slice(0, 8)));
  } catch (e) {}
  renderHistory();
}
function renderHistory() {
  let h = [];
  try { h = JSON.parse(localStorage.getItem("qr-history") || "[]"); } catch (e) {}
  $("historyBox").hidden = !h.length;
  $("historyList").innerHTML = h.map(x =>
    "<li><span>" + x.url.replace(/</g, "&lt;") + "</span><b style='color:" +
    (x.score >= 70 ? "#2ee66b" : x.score >= 40 ? "#ffb02e" : "#ff5252") + "'>" + x.score + "/100</b></li>").join("");
}
renderHistory();
$("clearHistory").addEventListener("click", () => {
  try { localStorage.removeItem("qr-history"); } catch (e) {}
  renderHistory(); toast("History cleared from this device.");
});

/* ================= CAMERA + PHOTO DECODE ================= */
const decodeCanvas = document.createElement("canvas");
async function decodeSource(source, srcW, srcH) {
  if ("BarcodeDetector" in window) {
    try {
      const det = new BarcodeDetector({formats: ["qr_code"]});
      const codes = await det.detect(source);
      if (codes && codes.length && codes[0].rawValue) return codes[0].rawValue;
    } catch (e) { /* fall through to jsQR */ }
  }
  if (typeof jsQR !== "function") return null;
  const scale = Math.min(1, 900 / Math.max(srcW, srcH));
  decodeCanvas.width = Math.max(1, Math.round(srcW * scale));
  decodeCanvas.height = Math.max(1, Math.round(srcH * scale));
  const c = decodeCanvas.getContext("2d", {willReadFrequently: true});
  c.drawImage(source, 0, 0, decodeCanvas.width, decodeCanvas.height);
  const img = c.getImageData(0, 0, decodeCanvas.width, decodeCanvas.height);
  const code = jsQR(img.data, img.width, img.height, {inversionAttempts: "attemptBoth"});
  return code ? code.data : null;
}
let camStream = null, camTimer = null, camBusy = false;
function camMessage(m) { $("camMsg").textContent = m; }
async function startCamera() {
  camMessage("");
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    camMessage("This browser does not give web pages camera access. Upload a photo of the QR code, or paste its link.");
    return;
  }
  try {
    camStream = await navigator.mediaDevices.getUserMedia({video: {facingMode: "environment"}, audio: false});
  } catch (e) {
    camMessage(e && (e.name === "NotAllowedError" || e.name === "SecurityError")
      ? "Camera permission was not given. Allow camera access in your browser settings, or upload a photo instead."
      : "No camera was found on this device. Upload a photo of the QR code instead — it is checked the same way.");
    return;
  }
  const video = $("cam");
  video.srcObject = camStream;
  try { await video.play(); } catch (e) {}
  $("viewfinder").classList.add("live");
  $("scanLine").hidden = false;
  $("scanBtnText").textContent = "STOP CAMERA";
  camTimer = setInterval(async () => {
    if (camBusy || !camStream || video.readyState < 2 || !video.videoWidth) return;
    camBusy = true;
    try {
      const text = await decodeSource(video, video.videoWidth, video.videoHeight);
      if (text) { stopCamera(); handleDecoded(text); }
    } catch (e) {}
    camBusy = false;
  }, 140);
}
function stopCamera() {
  if (camTimer) { clearInterval(camTimer); camTimer = null; }
  if (camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; }
  $("cam").srcObject = null;
  $("viewfinder").classList.remove("live");
  $("scanLine").hidden = true;
  $("scanBtnText").textContent = "SCAN QR";
}
$("scanBtn").addEventListener("click", () => camStream ? stopCamera() : startCamera());
$("uploadBtn").addEventListener("click", () => $("qrFile").click());
$("qrFile").addEventListener("change", async e => {
  const file = e.target.files && e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = async () => {
    const text = await decodeSource(img, img.naturalWidth, img.naturalHeight);
    URL.revokeObjectURL(url);
    if (text) handleDecoded(text);
    else toast("No QR code found in that photo. Try a clearer, closer photo.");
  };
  img.onerror = () => { URL.revokeObjectURL(url); toast("That photo could not be opened."); };
  img.src = url;
});
$("checkBtn").addEventListener("click", () => runScan($("url").value));
$("url").addEventListener("keydown", e => { if (e.key === "Enter") runScan($("url").value); });
document.querySelectorAll("[data-demo]").forEach(b =>
  b.addEventListener("click", () => { $("url").value = b.dataset.demo; runScan(b.dataset.demo); }));
$("demoScam").addEventListener("click", () => {
  const demo = "http://paypal-secure-login.qr-link.tk/verify";
  $("url").value = demo; runScan(demo);
});
document.querySelectorAll(".proBtn").forEach(b => b.addEventListener("click", () =>
  toast("Subscription is locked in this free app. Message me on LinkedIn to activate a plan — no fake checkout here.")));
document.querySelectorAll(".pg-card").forEach(c => c.addEventListener("click", () =>
  toast(c.dataset.pro + " is a Pro Guard subscription feature. Message me on LinkedIn to activate it.")));

/* ================= PWA INSTALL + OFFLINE ================= */
let deferredInstall = null;
window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault(); deferredInstall = e; $("installBtn").hidden = false;
});
$("installBtn").addEventListener("click", async () => {
  if (!deferredInstall) { toast("Use your browser menu: Add to Home Screen / Install app."); return; }
  deferredInstall.prompt();
  const choice = await deferredInstall.userChoice;
  if (choice.outcome === "accepted") $("installBtn").hidden = true;
  deferredInstall = null;
});
window.addEventListener("appinstalled", () => { $("installBtn").hidden = true; toast("Installed. Check before you scan."); });
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
