/*
 * Temporia avatar renderer - legacy R6 OBJ rig in WebGL, no libraries.
 *
 *  - Uses the supplied six-part R6 Studio mesh and its diffuse atlas, with live BodyColors tinting
 *  - Classic shirts/pants use the standard 585x559 Roblox clothing template UV layout; T-shirts are a torso-front decal
 *  - Faces are decals on the head's front side
 *  - Accessories are .obj meshes (auto-centred + auto-scaled, with optional per-item offset / scale / rotation)
 *
 *  API
 *    var r = AvatarRenderer.create(canvas);       // interactive renderer on a canvas
 *    r.set(outfit).then(function(){ r.draw(); })  // load textures + meshes
 *    AvatarRenderer.thumb(outfit, {w,h,mode})     // -> Promise<dataURL>  (shared offscreen renderer)
 *    AvatarRenderer.outfit(colors, wornItems)     // build an outfit from API data
 */
(function (global) {
  'use strict';

  var DEFAULT_COLORS = { head: '#f5cd30', torso: '#0d69ac', leftArm: '#f5cd30', rightArm: '#f5cd30', leftLeg: '#a4bd47', rightLeg: '#a4bd47' };
  var BASIC_PALETTE = ['#f2f3f3', '#e5e4df', '#a3a2a5', '#635f62', '#1b2a35', '#c4281c', '#da8541', '#f5cd30', '#fdea8d', '#a4bd47', '#4b974b', '#287f47', '#0d69ac', '#6e99ca', '#04afec', '#203a56', '#6b327c', '#e8bac8', '#d7c59a', '#cc8e69', '#a05f35', '#694028', '#ffcc99', '#74869d'];
  var ADVANCED_PALETTE = ['#fffaf5','#fff0e5','#fcebdc','#f8e2d0','#f5ddc3','#f1d5b5','#edcba8','#e7bf98','#e2b487','#dba779','#d59a6d','#cf9061','#c78355','#bf794d','#b77043','#b0693e','#a45f38','#995633','#8f4e2d','#85472b','#7a4028','#703b26','#663622','#5d311f','#542c1c','#4b281a','#422318','#3a2017','#321c15','#2b1913','#241510','#fff7f0','#fce4d6','#f8d5c2','#f0c5a6','#e8b58f','#dca477','#c88a5b','#b8794d','#9e623f','#824d35','#6b3f2c','#4f3024', '#f4d9c6','#e9c4a8','#d6a582','#c18a65','#a87351','#8b5c40','#71452f','#503325', '#f8d8df','#f1b9c7','#e999af','#d77e98','#b95b7a','#93415e','#71314b', '#f7e5ff','#e7c8f5','#d3a4e8','#b77bd4','#9357b8','#713f92','#4d2d69', '#d9f4ff','#aee5f7','#7acde9','#42abd0','#2286b0','#1b6288','#16465f', '#dcf7e8','#b9edcf','#8cddb0','#5cc68b','#36a46a','#247f50','#165638', '#f8f2c8','#f1e38d','#e4cc4c','#c9a72e','#a8871b','#806711', '#ffe0b2','#ffc27d','#f39a54','#dc783a','#b95825','#8e3f1b', '#e5e7eb','#cbd5e1','#94a3b8','#64748b','#475569','#334155','#1e293b', '#ffd5d5','#fca5a5','#f87171','#ef4444','#b91c1c','#7f1d1d', '#d1fae5','#6ee7b7','#34d399','#059669','#065f46', '#dbeafe','#93c5fd','#60a5fa','#2563eb','#1e40af', '#ede9fe','#c4b5fd','#a78bfa','#7c3aed','#4c1d95', '#f5f5f4','#d6d3d1','#a8a29e','#78716c','#57534e','#292524'];
  var PALETTE = BASIC_PALETTE.concat(ADVANCED_PALETTE);

  /* ---- Roblox classic clothing template (585 x 559): [x, y, w, h] in pixels ---- */
  var TW = 585, TH = 559;
  var UV_TORSO = { top: [231, 8, 128, 64], bottom: [231, 204, 128, 64], right: [165, 74, 64, 128], front: [231, 74, 128, 128], left: [361, 74, 64, 128], back: [427, 74, 128, 128] };
  var UV_RLIMB = { top: [217, 289, 64, 64], bottom: [217, 483, 64, 64], right: [19, 355, 64, 128], back: [85, 355, 64, 128], left: [151, 355, 64, 128], front: [217, 355, 64, 128] };
  var UV_LLIMB = { top: [308, 289, 64, 64], bottom: [308, 483, 64, 64], front: [308, 355, 64, 128], right: [374, 355, 64, 128], back: [440, 355, 64, 128], left: [506, 355, 64, 128] };
  var HEAD_TW = 256, HEAD_TH = 128;
  var UV_HEAD = { front: [0, 0, 128, 128], back: [128, 0, 128, 128], right: [128, 0, 128, 128], left: [128, 0, 128, 128], top: [128, 0, 128, 128], bottom: [128, 0, 128, 128] };

  /* part: size (studs), centre, uv layout, clothing layers */
  var PARTS = [
    { id: 'rightLeg', size: [1, 2, 1], pos: [0.5, 1, 0], uv: UV_RLIMB, layers: ['pants'] },
    { id: 'leftLeg', size: [1, 2, 1], pos: [-0.5, 1, 0], uv: UV_LLIMB, layers: ['pants'] },
    { id: 'torso', size: [2, 2, 1], pos: [0, 3, 0], uv: UV_TORSO, layers: ['pants', 'shirt', 'tshirt'] },
    { id: 'rightArm', size: [1, 2, 1], pos: [1.5, 3, 0], uv: UV_RLIMB, layers: ['shirt'] },
    { id: 'leftArm', size: [1, 2, 1], pos: [-1.5, 3, 0], uv: UV_LLIMB, layers: ['shirt'] },
    { id: 'head', size: [2, 1, 1], pos: [0, 4.5, 0], uv: UV_HEAD, head: true }
  ];

  // Procedural R15 preview rig (15 segments). This is a browser-side visual rig;
  // the classic R6 OBJ and clothing templates remain unchanged.
  var R15_PARTS = [
    {id:'head',bodyId:'head',textureSlot:'head',size:[2,1,1],pos:[0,5.45,0],uv:UV_HEAD,head:true},
    {id:'upperTorso',bodyId:'torso',textureSlot:'torso',size:[1.9,1.45,0.9],pos:[0,4.15,0],uv:UV_TORSO},
    {id:'lowerTorso',bodyId:'torso',textureSlot:'torso',size:[1.65,0.9,0.82],pos:[0,3.0,0],uv:UV_TORSO},
    {id:'rightUpperArm',bodyId:'rightArm',textureSlot:'rightArm',size:[0.78,1.35,0.78],pos:[1.35,4.18,0],uv:UV_RLIMB},
    {id:'rightLowerArm',bodyId:'rightArm',textureSlot:'rightArm',size:[0.68,1.2,0.68],pos:[1.38,2.9,0],uv:UV_RLIMB},
    {id:'rightHand',bodyId:'rightArm',textureSlot:'rightArm',size:[0.68,0.48,0.68],pos:[1.38,2.12,0],uv:UV_RLIMB},
    {id:'leftUpperArm',bodyId:'leftArm',textureSlot:'leftArm',size:[0.78,1.35,0.78],pos:[-1.35,4.18,0],uv:UV_LLIMB},
    {id:'leftLowerArm',bodyId:'leftArm',textureSlot:'leftArm',size:[0.68,1.2,0.68],pos:[-1.38,2.9,0],uv:UV_LLIMB},
    {id:'leftHand',bodyId:'leftArm',textureSlot:'leftArm',size:[0.68,0.48,0.68],pos:[-1.38,2.12,0],uv:UV_LLIMB},
    {id:'rightUpperLeg',bodyId:'rightLeg',textureSlot:'rightLeg',size:[0.86,1.35,0.86],pos:[0.5,1.65,0],uv:UV_RLIMB},
    {id:'rightLowerLeg',bodyId:'rightLeg',textureSlot:'rightLeg',size:[0.78,1.1,0.78],pos:[0.5,0.48,0],uv:UV_RLIMB},
    {id:'rightFoot',bodyId:'rightLeg',textureSlot:'rightLeg',size:[0.86,0.38,1.15],pos:[0.5,0.19,-0.16],uv:UV_RLIMB},
    {id:'leftUpperLeg',bodyId:'leftLeg',textureSlot:'leftLeg',size:[0.86,1.35,0.86],pos:[-0.5,1.65,0],uv:UV_LLIMB},
    {id:'leftLowerLeg',bodyId:'leftLeg',textureSlot:'leftLeg',size:[0.78,1.1,0.78],pos:[-0.5,0.48,0],uv:UV_LLIMB},
    {id:'leftFoot',bodyId:'leftLeg',textureSlot:'leftLeg',size:[0.86,0.38,1.15],pos:[-0.5,0.19,-0.16],uv:UV_LLIMB}
  ];

  /* where each accessory type attaches (studs, avatar space; +X = character's right, front = -Z) */
  var ATTACH = {
    'Hat': [0, 5, 0], 'Hair': [0, 5, 0], 'Face Accessory': [0, 4.55, -0.55], 'Neck': [0, 4, 0], 'Shoulder': [1.5, 4, 0],
    'Front': [0, 3, -0.55], 'Back': [0, 3, 0.55], 'Waist': [0, 2, 0],
    // Gear is held at the right hand when the R6 gear pose is active (not attached to the waist).
    'Gear': [1.5, 3.05, -1.75]
  };
  var SIT_ON_BASE = { 'Hat': 1, 'Hair': 1 };   // bottom of the mesh sits on the attach point; others are centred

  /* ------------------------------------------------------------ matrices (column-major) */
  function ident() { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
  function mul(a, b) {
    var o = new Array(16);
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) {
      var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s;
    } return o;
  }
  function trans(x, y, z) { var m = ident(); m[12] = x; m[13] = y; m[14] = z; return m; }
  function scal(x, y, z) { var m = ident(); m[0] = x; m[5] = y; m[10] = z; return m; }
  function rotY(a) { var c = Math.cos(a), s = Math.sin(a), m = ident(); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; }
  function rotX(a) { var c = Math.cos(a), s = Math.sin(a), m = ident(); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; }
  function rotZ(a) { var c = Math.cos(a), s = Math.sin(a), m = ident(); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; }
  function persp(fovy, asp, n, f) {
    var t = 1 / Math.tan(fovy / 2), m = new Array(16).fill(0);
    m[0] = t / asp; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = 2 * f * n / (n - f); return m;
  }
  function hexRGBA(h) { h = String(h || '#cccccc').replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); return [parseInt(h.substr(0, 2), 16) / 255, parseInt(h.substr(2, 2), 16) / 255, parseInt(h.substr(4, 2), 16) / 255, 1]; }

  /* ------------------------------------------------------------ loading helpers */
  var imgCache = {}, objCache = {};
  function loadImage(url) {
    if (!url) return Promise.resolve(null);
    if (!imgCache[url]) imgCache[url] = new Promise(function (ok) {
      var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { ok(null); }; i.src = url;
    });
    return imgCache[url];
  }
  function loadOBJ(url) {
    if (!url) return Promise.resolve(null);
    if (!objCache[url]) objCache[url] = fetch(url, { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.text() : null; })
      .then(function (t) { return t ? parseOBJ(t) : null; }).catch(function () { return null; });
    return objCache[url];
  }
  function parseOBJ(text) {
    var v = [], vt = [], vn = [], pos = [], uv = [], nrm = [], lines = text.split('\n'), hasN = false;
    function idx(s, len) { var i = parseInt(s, 10); return i < 0 ? len + i : i - 1; }
    for (var li = 0; li < lines.length; li++) {
      var l = lines[li].trim(); if (!l || l[0] === '#') continue;
      var p = l.split(/\s+/), t = p[0];
      if (t === 'v') v.push([+p[1], +p[2], +p[3]]);
      else if (t === 'vt') vt.push([+p[1], +p[2]]);
      else if (t === 'vn') vn.push([+p[1], +p[2], +p[3]]);
      else if (t === 'f' && p.length >= 4) {
        var corners = [];
        for (var k = 1; k < p.length; k++) {
          var q = p[k].split('/');
          corners.push({ v: v[idx(q[0], v.length)], t: q[1] ? vt[idx(q[1], vt.length)] : null, n: q[2] ? vn[idx(q[2], vn.length)] : null });
        }
        for (var j = 1; j < corners.length - 1; j++) {
          var tri = [corners[0], corners[j], corners[j + 1]];
          if (!tri[0].v || !tri[1].v || !tri[2].v) continue;
          var a = tri[0].v, b = tri[1].v, c = tri[2].v;
          var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
          var fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx, fl = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1;
          for (var m = 0; m < 3; m++) {
            var cc = tri[m]; pos.push(cc.v[0], cc.v[1], cc.v[2]);
            uv.push(cc.t ? cc.t[0] : 0, cc.t ? 1 - cc.t[1] : 0);
            if (cc.n) { nrm.push(cc.n[0], cc.n[1], cc.n[2]); hasN = true; } else nrm.push(fx / fl, fy / fl, fz / fl);
          }
        }
      }
    }
    var min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (var i = 0; i < pos.length; i += 3) for (var d = 0; d < 3; d++) { if (pos[i + d] < min[d]) min[d] = pos[i + d]; if (pos[i + d] > max[d]) max[d] = pos[i + d]; }
    if (!pos.length) return null;
    return { pos: new Float32Array(pos), uv: new Float32Array(uv), nrm: new Float32Array(nrm), min: min, max: max };
  }


  /* Parse package OBJ files while preserving `g`/`o` groups. Package uploads may
     either contain a whole replacement body as one mesh, or body-part groups named
     Head/Torso/LeftArm/RightArm/LeftLeg/RightLeg (Rig1..Rig6 aliases are accepted). */
  var packageObjCache = {};
  function parsePackageOBJ(text) {
    var v = [], vt = [], vn = [], buckets = Object.create(null), active = 'default';
    function getBucket(name) {
      name = String(name || 'default').trim() || 'default';
      if (!buckets[name]) buckets[name] = { pos: [], uv: [], nrm: [], min: [Infinity,Infinity,Infinity], max: [-Infinity,-Infinity,-Infinity] };
      return buckets[name];
    }
    function idx(s, len) { var i = parseInt(s, 10); return i < 0 ? len + i : i - 1; }
    function addVertex(b, c, normal) {
      var pp=c.p;
      b.pos.push(pp[0], pp[1], pp[2]);
      b.uv.push(c.t ? c.t[0] : 0, c.t ? 1 - c.t[1] : 0);
      b.nrm.push(normal[0], normal[1], normal[2]);
      for (var d=0; d<3; d++) { if (pp[d] < b.min[d]) b.min[d] = pp[d]; if (pp[d] > b.max[d]) b.max[d] = pp[d]; }
    }
    var lines = String(text || '').split(/\r?\n/);
    for (var li=0; li<lines.length; li++) {
      var line = lines[li].trim(); if (!line || line[0] === '#') continue;
      var a = line.split(/\s+/), tag = a[0];
      if (tag === 'v') { var pv=[+a[1],+a[2],+a[3]]; v.push(pv.every(isFinite)?pv:null); }
      else if (tag === 'vt') { var tv=[+a[1],+a[2]]; vt.push(tv.every(isFinite)?tv:null); }
      else if (tag === 'vn') { var nv=[+a[1],+a[2],+a[3]]; vn.push(nv.every(isFinite)?nv:null); }
      else if (tag === 'g' || tag === 'o') { active = (a.slice(1).join('_') || 'default'); getBucket(active); }
      else if (tag === 'f' && a.length >= 4) {
        var corners = [];
        for (var k=1; k<a.length; k++) {
          var q = a[k].split('/');
          corners.push({ p: v[idx(q[0],v.length)], t: q[1] ? vt[idx(q[1],vt.length)] : null, n: q[2] ? vn[idx(q[2],vn.length)] : null });
        }
        var b = getBucket(active);
        for (var j=1; j<corners.length-1; j++) {
          var tri = [corners[0], corners[j], corners[j+1]];
          if (!tri[0].p || !tri[1].p || !tri[2].p) continue;
          var A=tri[0].p, B=tri[1].p, C=tri[2].p;
          var ux=B[0]-A[0], uy=B[1]-A[1], uz=B[2]-A[2], vx=C[0]-A[0], vy=C[1]-A[1], vz=C[2]-A[2];
          var nx=uy*vz-uz*vy, ny=uz*vx-ux*vz, nz=ux*vy-uy*vx, nl=Math.sqrt(nx*nx+ny*ny+nz*nz)||1;
          var faceN=[nx/nl,ny/nl,nz/nl];
          for (var m=0; m<3; m++) addVertex(b, {p:tri[m].p,t:tri[m].t}, tri[m].n || faceN);
        }
      }
    }
    var groups = Object.create(null), all = { pos: [], uv: [], nrm: [], min: [Infinity,Infinity,Infinity], max: [-Infinity,-Infinity,-Infinity] };
    Object.keys(buckets).forEach(function(name) {
      var b=buckets[name]; if (!b.pos.length) return;
      b.count=b.pos.length/3; b.pos=new Float32Array(b.pos); b.uv=new Float32Array(b.uv); b.nrm=new Float32Array(b.nrm);
      groups[name]=b;
      for (var i=0; i<b.pos.length; i++) { all.pos.push(b.pos[i]); all.nrm.push(b.nrm[i]); }
      for (var u=0; u<b.uv.length; u++) all.uv.push(b.uv[u]);
      for (var d=0; d<3; d++) { if (b.min[d]<all.min[d]) all.min[d]=b.min[d]; if (b.max[d]>all.max[d]) all.max[d]=b.max[d]; }
    });
    if (!all.pos.length) return null;
    all.count=all.pos.length/3; all.pos=new Float32Array(all.pos); all.uv=new Float32Array(all.uv); all.nrm=new Float32Array(all.nrm);
    return { groups: groups, all: all };
  }
  function loadPackageOBJ(url) {
    if (!url) return Promise.resolve(null);
    if (!packageObjCache[url]) packageObjCache[url] = fetch(url, { credentials: 'same-origin' })
      .then(function(r){ return r.ok ? r.text() : null; }).then(function(t){ return t ? parsePackageOBJ(t) : null; }).catch(function(){ return null; });
    return packageObjCache[url];
  }
  // Return the canonical R6 slot ID for item types, packagePart values, and OBJ group names.
  // Normalize spaces/punctuation because catalog items often use labels such as "Right Arm"
  // while the renderer's internal slot is "rightArm".
  function bodyIdForPackageGroup(name) {
    var n=String(name || '').toLowerCase().replace(/[^a-z0-9]/g,'').replace(/^r15/, '');
    var map={
      head:'head', headmesh:'head', bodyhead:'head', rig6:'head',
      torso:'torso', torsomesh:'torso', bodytorso:'torso', uppertorso:'torso', lowertorso:'torso', body:'torso', rig5:'torso',
      rightarm:'rightArm', armright:'rightArm', rarm:'rightArm', rightarmmesh:'rightArm', rightupperarm:'rightArm', rightlowerarm:'rightArm', righthand:'rightArm', rig3:'rightArm',
      leftarm:'leftArm', armleft:'leftArm', larm:'leftArm', leftarmmesh:'leftArm', leftupperarm:'leftArm', leftlowerarm:'leftArm', lefthand:'leftArm', rig4:'leftArm',
      rightleg:'rightLeg', legright:'rightLeg', rleg:'rightLeg', rightlegmesh:'rightLeg', rightupperleg:'rightLeg', rightlowerleg:'rightLeg', rightfoot:'rightLeg', rig1:'rightLeg',
      leftleg:'leftLeg', legleft:'leftLeg', lleg:'leftLeg', leftlegmesh:'leftLeg', leftupperleg:'leftLeg', leftlowerleg:'leftLeg', leftfoot:'leftLeg', rig2:'leftLeg'
    };
    return map[n] || null;
  }
  function rigNameForBodyId(id) { return ({rightLeg:'Rig1',leftLeg:'Rig2',rightArm:'Rig3',leftArm:'Rig4',torso:'Rig5',head:'Rig6'})[id]; }
  var R15_SLOT_CFG = {
    head:{id:'head',center:[0,5.45,0],half:[1,0.55,0.55],uv:UV_HEAD,clothing:false},
    torso:{id:'torso',center:[0,3.65,0],half:[1,1.30,0.45],uv:UV_TORSO,clothing:true},
    rightArm:{id:'rightArm',center:[1.37,3.35,0],half:[0.42,1.50,0.42],uv:UV_RLIMB,clothing:true},
    leftArm:{id:'leftArm',center:[-1.37,3.35,0],half:[0.42,1.50,0.42],uv:UV_LLIMB,clothing:true},
    rightLeg:{id:'rightLeg',center:[0.5,1.30,0],half:[0.46,1.30,0.50],uv:UV_RLIMB,clothing:true},
    leftLeg:{id:'leftLeg',center:[-0.5,1.30,0],half:[0.46,1.30,0.50],uv:UV_LLIMB,clothing:true}
  };
  function fitPackagePartData(mesh, bodyId, rigType) {
    var rigName=rigNameForBodyId(bodyId), cfg=String(rigType || '').toUpperCase()==='R15' ? R15_SLOT_CFG[bodyId] : RIG_PARTS[rigName];
    if (!cfg || !mesh || !mesh.pos || !mesh.pos.length) return null;
    var size=[mesh.max[0]-mesh.min[0],mesh.max[1]-mesh.min[1],mesh.max[2]-mesh.min[2]];
    for (var d=0;d<3;d++) if (!isFinite(size[d]) || size[d]<0.00001) size[d]=1;
    var shell=1.035, target=[cfg.half[0]*2*shell,cfg.half[1]*2*shell,cfg.half[2]*2*shell], scale=[target[0]/size[0],target[1]/size[1],target[2]/size[2]];
    var sourceC=[(mesh.min[0]+mesh.max[0])/2,(mesh.min[1]+mesh.max[1])/2,(mesh.min[2]+mesh.max[2])/2];
    var matrix=mul(trans(cfg.center[0],cfg.center[1],cfg.center[2]),mul(scal(scale[0],scale[1],scale[2]),trans(-sourceC[0],-sourceC[1],-sourceC[2])));
    var cuv=[], fittedNormals=[];
    for (var i=0;i<mesh.pos.length;i+=3) {
      var pt=[cfg.center[0]+(mesh.pos[i]-sourceC[0])*scale[0],cfg.center[1]+(mesh.pos[i+1]-sourceC[1])*scale[1],cfg.center[2]+(mesh.pos[i+2]-sourceC[2])*scale[2]];
      var nx=mesh.nrm[i]/scale[0], ny=mesh.nrm[i+1]/scale[1], nz=mesh.nrm[i+2]/scale[2], nl=Math.sqrt(nx*nx+ny*ny+nz*nz)||1;
      nx/=nl; ny/=nl; nz/=nl; fittedNormals.push(nx,ny,nz);
      var uv=rigClothingUV(rigName,pt,[nx,ny,nz],cfg); cuv.push(uv[0],uv[1]);
    }
    return { data:{pos:mesh.pos,nrm:new Float32Array(fittedNormals),uv:mesh.uv,cuv:new Float32Array(cuv),count:mesh.count}, matrix:matrix };
  }
  function hasRobloxHeadAtlasUV(mesh) {
    if (!mesh || !mesh.uv || mesh.uv.length < 6) return false;
    var minU=Infinity,maxU=-Infinity,maxV=-Infinity;
    for (var i=0;i<mesh.uv.length;i+=2) { minU=Math.min(minU,mesh.uv[i]); maxU=Math.max(maxU,mesh.uv[i]); maxV=Math.max(maxV,mesh.uv[i+1]); }
    // The supplied legacy R6 head uses the upper-right 128x128 tile of the 1024x512 atlas.
    return minU > 0.82 && maxU <= 1.02 && maxV < 0.40;
  }
  function fullPackageTransform(mesh, rigType) {
    var sx=mesh.max[0]-mesh.min[0], sy=mesh.max[1]-mesh.min[1], sz=mesh.max[2]-mesh.min[2];
    if (!isFinite(sx)||sx<0.00001) sx=1; if (!isFinite(sy)||sy<0.00001) sy=1; if (!isFinite(sz)||sz<0.00001) sz=1;
    var c=[(mesh.min[0]+mesh.max[0])/2,(mesh.min[1]+mesh.max[1])/2,(mesh.min[2]+mesh.max[2])/2];
    // Fit a one-piece package to the classic R6 avatar envelope (4 x 5.2 x 1.2 studs).
    var targetHeight=String(rigType || '').toUpperCase()==='R15'?6.0:5.2, targetCenter=targetHeight/2;
    return mul(trans(0,targetCenter,0),mul(scal(4/sx,targetHeight/sy,1.2/sz),trans(-c[0],-c[1],-c[2])));
  }

  /* ---- legacy R6 Studio-exported rig mesh + original diffuse atlas ----
     Groups are the six classic body parts; coordinates are already in R6 space. */
  var RIG_PARTS = {
    Rig1: { id: 'rightLeg', center: [0.5, 1, 0], half: [0.5, 1, 0.5], uv: UV_RLIMB, clothing: true },
    Rig2: { id: 'leftLeg', center: [-0.5, 1, 0], half: [0.5, 1, 0.5], uv: UV_LLIMB, clothing: true },
    Rig3: { id: 'rightArm', center: [1.5, 3, 0], half: [0.5, 1, 0.5], uv: UV_RLIMB, clothing: true },
    Rig4: { id: 'leftArm', center: [-1.5, 3, 0], half: [0.5, 1, 0.5], uv: UV_LLIMB, clothing: true },
    Rig5: { id: 'torso', center: [0, 3, 0], half: [1, 1, 0.5], uv: UV_TORSO, clothing: true },
    Rig6: { id: 'head', center: [0, 4.5, 0], half: [0.6, 0.6, 0.6], uv: null, clothing: false }
  };
  var rigResourcesPromise = null;
  function rigClothingUV(groupName, point, normal, cfgOverride) {
    var cfg = cfgOverride || RIG_PARTS[groupName];
    if (!cfg || !cfg.clothing) return [0, 0];
    var x = point[0] - cfg.center[0], y = point[1] - cfg.center[1], z = point[2] - cfg.center[2];
    var hx = cfg.half[0], hy = cfg.half[1], hz = cfg.half[2];
    var ax = Math.abs(normal[0]), ay = Math.abs(normal[1]), az = Math.abs(normal[2]);
    var face, u, v, r = cfg.uv;
    if (az >= ax && az >= ay) {
      // In this renderer's R6 rig, the avatar's front is the local -Z side.
      // Mapping +Z as the front puts the rear trouser/shirt panels on the visible side.
      face = normal[2] < 0 ? 'front' : 'back'; r = r[face];
      u = r[0] + (normal[2] < 0 ? (hx - x) / (2 * hx) : (x + hx) / (2 * hx)) * r[2];
      v = r[1] + (hy - y) / (2 * hy) * r[3];
    } else if (ax >= ay) {
      face = normal[0] > 0 ? 'right' : 'left'; r = r[face];
      u = r[0] + (normal[0] > 0 ? (hz - z) / (2 * hz) : (z + hz) / (2 * hz)) * r[2];
      v = r[1] + (hy - y) / (2 * hy) * r[3];
    } else {
      face = normal[1] > 0 ? 'top' : 'bottom'; r = r[face];
      u = r[0] + (hx - x) / (2 * hx) * r[2];
      v = r[1] + (normal[1] > 0 ? (hz - z) / (2 * hz) : (z + hz) / (2 * hz)) * r[3];
    }
    // `v` is already a top-origin pixel coordinate in the Roblox template. `makeTex`
    // uploads an HTML canvas without UNPACK_FLIP_Y_WEBGL, so preserve this convention.
    // Inverting V here sampled the limb panel (rows 355-483) when drawing the torso
    // (whose panel is rows 74-202), which is why jeans/sleeve art landed on the wrong parts.
    return [u / TW, v / TH];
  }
  function parseRigOBJ(text) {
    var v = [], vt = [], vn = [], groups = {}, group = null, lines = text.split('\n');
    function idx(s, len) { var n = parseInt(s, 10); return n < 0 ? len + n : n - 1; }
    function crossNormal(a, b, c) {
      var ux=b[0]-a[0], uy=b[1]-a[1], uz=b[2]-a[2], vx=c[0]-a[0], vy=c[1]-a[1], vz=c[2]-a[2];
      var nx=uy*vz-uz*vy, ny=uz*vx-ux*vz, nz=ux*vy-uy*vx, l=Math.sqrt(nx*nx+ny*ny+nz*nz)||1;
      return [nx/l,ny/l,nz/l];
    }
    for (var li=0; li<lines.length; li++) {
      var line=lines[li].trim(); if(!line || line[0]==='#') continue;
      var a=line.split(/\s+/), tag=a[0];
      if(tag==='v') v.push([+a[1],+a[2],+a[3]]);
      else if(tag==='vt') vt.push([+a[1],+a[2]]);
      else if(tag==='vn') vn.push([+a[1],+a[2],+a[3]]);
      else if(tag==='g') { group=a[1]; if(RIG_PARTS[group] && !groups[group]) groups[group]={pos:[],nrm:[],uv:[],cuv:[]}; }
      else if(tag==='f' && group && groups[group] && a.length>=4) {
        var cs=[];
        for(var k=1;k<a.length;k++) { var q=a[k].split('/'); cs.push({p:v[idx(q[0],v.length)], t:q[1]?vt[idx(q[1],vt.length)]:null, n:q[2]?vn[idx(q[2],vn.length)]:null}); }
        for(var j=1;j<cs.length-1;j++) {
          var tri=[cs[0],cs[j],cs[j+1]]; if(!tri[0].p||!tri[1].p||!tri[2].p) continue;
          var fn=crossNormal(tri[0].p,tri[1].p,tri[2].p), target=groups[group];
          for(var m=0;m<3;m++) {
            var c=tri[m], pp=c.p, nn=c.n||fn, cc=rigClothingUV(group,pp,fn);
            target.pos.push(pp[0],pp[1],pp[2]); target.nrm.push(nn[0],nn[1],nn[2]);
            target.uv.push(c.t?c.t[0]:0, c.t?1-c.t[1]:0); target.cuv.push(cc[0],cc[1]);
          }
        }
      }
    }
    Object.keys(groups).forEach(function(k){groups[k].count=groups[k].pos.length/3; groups[k].pos=new Float32Array(groups[k].pos);groups[k].nrm=new Float32Array(groups[k].nrm);groups[k].uv=new Float32Array(groups[k].uv);groups[k].cuv=new Float32Array(groups[k].cuv);});
    return groups;
  }
  function loadRigResources() {
    if (!rigResourcesPromise) {
      rigResourcesPromise = Promise.all([
        fetch('/avatar-model/BaseChar.obj', { credentials: 'same-origin' }).then(function(r){ return r.ok ? r.text() : null; }).catch(function(){return null;}),
        loadImage('/avatar-model/Rig1_diff.png'),
        fetch('/avatar-model/R15.obj', { credentials: 'same-origin' }).then(function(r){ return r.ok ? r.text() : null; }).catch(function(){return null;}),
        loadImage('/avatar-model/Roblox1_diff.png')
      ]).then(function(r){
        if(!r[0] || !r[1]) { console.warn('[Temporia avatar] Could not load /avatar-model/BaseChar.obj or Rig1_diff.png; using the box fallback.'); return null; }
        var groups=parseRigOBJ(r[0]);
        var ok=Object.keys(RIG_PARTS).every(function(k){return !!groups[k] && groups[k].count>0;});
        if(!ok) console.warn('[Temporia avatar] R6 mesh is missing one or more Rig1..Rig6 groups; using the box fallback.');
        var r15=null;
        if(r[2] && r[3]) { var parsed=parsePackageOBJ(r[2]); if(parsed && parsed.groups) r15={groups:parsed.groups,atlas:r[3]}; }
        return ok ? {groups:groups, atlas:r[1], r15:r15} : null;
      }).catch(function(e){ console.warn('[Temporia avatar] Rig mesh load failed; using the box fallback:', e); return null; });
    }
    return rigResourcesPromise;
  }
  function normalizeRigAtlas(img) {
    var cv=document.createElement('canvas'); cv.width=img.naturalWidth||img.width||1024; cv.height=img.naturalHeight||img.height||512;
    var cx=cv.getContext('2d'); cx.drawImage(img,0,0,cv.width,cv.height);
    try { var id=cx.getImageData(0,0,cv.width,cv.height), d=id.data;
      // The supplied Studio diffuse atlas uses neutral 50% gray as the skin mask. Lift it to white
      // so BodyColors can tint the mesh while the original black face details remain black.
      for(var i=0;i<d.length;i+=4){d[i]=Math.min(255,d[i]*2);d[i+1]=Math.min(255,d[i+1]*2);d[i+2]=Math.min(255,d[i+2]*2);}
      cx.putImageData(id,0,0);
    } catch(e) { /* if canvas pixels are blocked, keep the original atlas rather than failing rendering */ }
    return cv;
  }

  function boxData(hx, hy, hz, uv, tw, th) {
    var F = [
      // Match the R6 coordinate convention used by the accessory attachment points:
      // local -Z is the avatar's front, local +Z is the back.
      ['front', [0, 0, -1], [[hx, hy, -hz], [-hx, hy, -hz], [-hx, -hy, -hz], [hx, -hy, -hz]]],
      ['back', [0, 0, 1], [[-hx, hy, hz], [hx, hy, hz], [hx, -hy, hz], [-hx, -hy, hz]]],
      ['right', [1, 0, 0], [[hx, hy, hz], [hx, hy, -hz], [hx, -hy, -hz], [hx, -hy, hz]]],
      ['left', [-1, 0, 0], [[-hx, hy, -hz], [-hx, hy, hz], [-hx, -hy, hz], [-hx, -hy, -hz]]],
      ['top', [0, 1, 0], [[hx, hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [hx, hy, -hz]]],
      ['bottom', [0, -1, 0], [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, -hy, hz], [hx, -hy, hz]]]
    ], pos = [], nrm = [], uvs = [], order = [0, 1, 2, 0, 2, 3];
    F.forEach(function (f) {
      // Use the template's top-origin pixel coordinates consistently with canvas uploads.
      var r = uv[f[0]], u0 = r[0] / tw, v0 = r[1] / th, u1 = (r[0] + r[2]) / tw, v1 = (r[1] + r[3]) / th;
      var cuv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
      order.forEach(function (k) { var c = f[2][k]; pos.push(c[0], c[1], c[2]); nrm.push(f[1][0], f[1][1], f[1][2]); uvs.push(cuv[k][0], cuv[k][1]); });
    });
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(uvs) };
  }

  /* ------------------------------------------------------------ face decal (procedural default) */
  function drawDefaultFace(ctx) {
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(46, 54, 7, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(82, 54, 7, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.strokeStyle = '#000';
    ctx.beginPath(); ctx.arc(64, 62, 32, Math.PI * 0.18, Math.PI * 0.82); ctx.stroke();
  }

  // Fit a face decal into the classic 128x128 head-front region without stretching it.
  // Transparent PNG pixels reveal the selected skin tone beneath the decal.
  function drawFaceImage(ctx, img, x, y, w, h) {
    if (!img) return;
    var iw = img.naturalWidth || img.width || w, ih = img.naturalHeight || img.height || h;
    var scale = Math.min(w / iw, h / ih), dw = iw * scale, dh = ih * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }

  function colorsForPart(outfit, part) { return Object.assign({}, DEFAULT_COLORS, (outfit && outfit.colors) || {})[part] || DEFAULT_COLORS[part] || '#cccccc'; }

  /* ------------------------------------------------------------ renderer */
  var VS = 'attribute vec3 aPos;attribute vec3 aNrm;attribute vec2 aUV;attribute vec2 aCUV;uniform mat4 uMVP;uniform mat4 uNrm;varying vec2 vUV;varying vec2 vCUV;varying vec3 vN;' +
    'void main(){gl_Position=uMVP*vec4(aPos,1.0);vUV=aUV;vCUV=aCUV;vN=(uNrm*vec4(aNrm,0.0)).xyz;}';
  var FS = 'precision mediump float;uniform sampler2D uTex;uniform sampler2D uShirt;uniform sampler2D uPants;uniform sampler2D uFace;uniform vec4 uColor;uniform float uUseTex;uniform float uUseShirt;uniform float uUsePants;uniform float uUseFace;varying vec2 vUV;varying vec2 vCUV;varying vec3 vN;' +
    'void main(){vec4 c=uUseTex>0.5?texture2D(uTex,vUV)*uColor:uColor;' +
    'if(uUseShirt>0.5){vec4 sh=texture2D(uShirt,vCUV);c.rgb=mix(c.rgb,sh.rgb,sh.a);}' +
    'if(uUsePants>0.5){vec4 pa=texture2D(uPants,vCUV);c.rgb=mix(c.rgb,pa.rgb,pa.a);}' +
    'if(uUseFace>0.5){vec4 f=texture2D(uFace,vUV);c.rgb=mix(c.rgb,f.rgb,f.a);}' +
    'if(c.a<0.03)discard;float d=max(dot(normalize(vN),normalize(vec3(0.35,0.65,0.75))),0.0);float l=0.52+0.5*d;gl_FragColor=vec4(c.rgb*l,c.a);}';

  function create(canvas, opts) {
    opts = opts || {};
    var gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: true, preserveDrawingBuffer: true }) ||
      canvas.getContext('experimental-webgl', { alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) return null;

    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
    var prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    var A = { pos: gl.getAttribLocation(prog, 'aPos'), nrm: gl.getAttribLocation(prog, 'aNrm'), uv: gl.getAttribLocation(prog, 'aUV'), cuv: gl.getAttribLocation(prog, 'aCUV') };
    var U = { mvp: gl.getUniformLocation(prog, 'uMVP'), nrm: gl.getUniformLocation(prog, 'uNrm'), tex: gl.getUniformLocation(prog, 'uTex'), shirt: gl.getUniformLocation(prog, 'uShirt'), pants: gl.getUniformLocation(prog, 'uPants'), face: gl.getUniformLocation(prog, 'uFace'),
      color: gl.getUniformLocation(prog, 'uColor'), useTex: gl.getUniformLocation(prog, 'uUseTex'), useShirt: gl.getUniformLocation(prog, 'uUseShirt'), usePants: gl.getUniformLocation(prog, 'uUsePants'), useFace: gl.getUniformLocation(prog, 'uUseFace') };
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1i(U.tex, 0); gl.uniform1i(U.shirt, 1); gl.uniform1i(U.face, 2); gl.uniform1i(U.pants, 3);

    function buf(data) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; }
    function makeMesh(d) { return { p: buf(d.pos), n: buf(d.nrm), u: buf(d.uv), c: d.cuv ? buf(d.cuv) : null, count: d.count || d.pos.length / 3 }; }
    function makeTex(source) {
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }

    /* static body geometry */
    var geo = {};
    PARTS.forEach(function (p) {
      var tw = p.head ? HEAD_TW : TW, th = p.head ? HEAD_TH : TH;
      geo[p.id] = makeMesh(boxData(p.size[0] / 2, p.size[1] / 2, p.size[2] / 2, p.uv, tw, th));
    });
    var geoR15 = {};
    R15_PARTS.forEach(function (p) {
      var tw = p.head ? HEAD_TW : TW, th = p.head ? HEAD_TH : TH;
      geoR15[p.id] = makeMesh(boxData(p.size[0]/2,p.size[1]/2,p.size[2]/2,p.uv,tw,th));
    });

    var state = { outfit: null, rigType:'R6', partTex: {}, acc: [], gearEquipped: false, rigMeshes: null, rigBaseTex: null, rigFaceTex: null, shirtTex: null, pantsTex: null, hasShirt: false, hasPants: false, packageParts: {}, packageFull: null, r15Meshes: null, r15BaseTex: null, yaw: 0.44, pitch: 0.08, dist: 12.2, ty: 2.62, fov: 30, spin: !!opts.spin, raf: 0, dead: false };
    var accTexCache = {}, accMeshCache = {}, packageTexCache = {}, packageGpuCache = {}; 

    function freeTextures() {
      Object.keys(state.partTex).forEach(function (k) { gl.deleteTexture(state.partTex[k]); }); state.partTex = {};
      if (state.shirtTex) { gl.deleteTexture(state.shirtTex); state.shirtTex = null; }
      if (state.pantsTex) { gl.deleteTexture(state.pantsTex); state.pantsTex = null; }
      if (state.rigFaceTex) { gl.deleteTexture(state.rigFaceTex); state.rigFaceTex = null; }
      if (state.r15BaseTex) { gl.deleteTexture(state.r15BaseTex); state.r15BaseTex = null; }
    }

    function build(outfit, imgs, rigResources) {
      freeTextures();
      var colors = Object.assign({}, DEFAULT_COLORS, outfit.colors || {});
      if (rigResources) {
        if (!state.rigMeshes) { state.rigMeshes = {}; Object.keys(rigResources.groups).forEach(function(k){state.rigMeshes[k]=makeMesh(rigResources.groups[k]);}); }
        if (rigResources.r15 && !state.r15Meshes) {
          var map={Roblox1:'head',Roblox2:'lowerTorso',Roblox3:'rightUpperLeg',Roblox4:'rightLowerLeg',Roblox5:'rightFoot',Roblox6:'leftUpperLeg',Roblox7:'leftLowerLeg',Roblox8:'leftFoot',Roblox9:'upperTorso',Roblox10:'rightUpperArm',Roblox11:'rightLowerArm',Roblox12:'rightHand',Roblox13:'leftUpperArm',Roblox14:'leftLowerArm',Roblox15:'leftHand'};
          state.r15Meshes={};
          Object.keys(map).forEach(function(groupName){var src=rigResources.r15.groups[groupName];if(!src||!src.pos||!src.pos.length)return;var d={pos:new Float32Array(src.pos.length),nrm:new Float32Array(src.nrm),uv:new Float32Array(src.uv),count:src.count};for(var vi=0;vi<src.pos.length;vi+=3){d.pos[vi]=src.pos[vi]-66;d.pos[vi+1]=src.pos[vi+1]-2;d.pos[vi+2]=src.pos[vi+2]-31;}state.r15Meshes[map[groupName]]=makeMesh(d);});
        }
        if (state.rigBaseTex) gl.deleteTexture(state.rigBaseTex);
        var baseAtlas = normalizeRigAtlas(rigResources.atlas);
        if (imgs.face) {
          // Face tile is the top-right 128x128 atlas cell. Clear the stock smile, then
          // put the uploaded decal on a separate transparent atlas. This keeps RGB colour
          // and PNG alpha intact while BodyColors still tint the skin showing through.
          var faceCtx = baseAtlas.getContext('2d');
          faceCtx.fillStyle = '#fff'; faceCtx.fillRect(896, 0, 128, 128);
          var overlay = document.createElement('canvas'); overlay.width = baseAtlas.width; overlay.height = baseAtlas.height;
          var ov = overlay.getContext('2d'); ov.clearRect(0, 0, overlay.width, overlay.height);
          drawFaceImage(ov, imgs.face, 896, 0, 128, 128);
          state.rigFaceTex = makeTex(overlay);
        }
        state.rigBaseTex = makeTex(baseAtlas);
        if (rigResources.r15 && rigResources.r15.atlas) state.r15BaseTex = makeTex(rigResources.r15.atlas);
      }
      PARTS.forEach(function (p) {
        var cv = document.createElement('canvas'), ctx;
        if (p.head) {
          cv.width = HEAD_TW; cv.height = HEAD_TH; ctx = cv.getContext('2d');
          ctx.fillStyle = colors.head; ctx.fillRect(0, 0, HEAD_TW, HEAD_TH);
          ctx.save(); ctx.beginPath(); ctx.rect(0, 0, 128, 128); ctx.clip();
          if (imgs.face) drawFaceImage(ctx, imgs.face, 0, 0, 128, 128); else drawDefaultFace(ctx);
          ctx.restore();
        } else {
          cv.width = TW; cv.height = TH; ctx = cv.getContext('2d');
          ctx.fillStyle = colors[p.id]; ctx.fillRect(0, 0, TW, TH);
          p.layers.forEach(function (layer) {
            var im = imgs[layer]; if (!im) return;
            if (layer === 'tshirt') { var r = UV_TORSO.front; ctx.drawImage(im, r[0], r[1], r[2], r[3]); }
            else ctx.drawImage(im, 0, 0, TW, TH);
          });
        }
        state.partTex[p.id] = makeTex(cv);
      });
      // Keep classic shirt and pants templates separate. The same R6 limb UV island is
      // reused by shirts and pants, so compositing both templates into one texture causes
      // shirt sleeves to show on legs and pant legs to show on arms. The draw pass below
      // applies shirts only to torso/arms and pants only to torso/legs. T-shirts are folded
      // into the shirt layer only at the torso-front UV panel.
      var shirtCanvas = document.createElement('canvas'); shirtCanvas.width = TW; shirtCanvas.height = TH;
      var shctx = shirtCanvas.getContext('2d'); shctx.clearRect(0, 0, TW, TH);
      if (imgs.shirt) shctx.drawImage(imgs.shirt, 0, 0, TW, TH);
      if (imgs.tshirt) { var tr = UV_TORSO.front; shctx.drawImage(imgs.tshirt, tr[0], tr[1], tr[2], tr[3]); }
      var pantsCanvas = document.createElement('canvas'); pantsCanvas.width = TW; pantsCanvas.height = TH;
      var pctx = pantsCanvas.getContext('2d'); pctx.clearRect(0, 0, TW, TH);
      if (imgs.pants) pctx.drawImage(imgs.pants, 0, 0, TW, TH);
      state.hasShirt = !!(imgs.shirt || imgs.tshirt);
      state.hasPants = !!imgs.pants;
      state.shirtTex = makeTex(shirtCanvas);
      state.pantsTex = makeTex(pantsCanvas);
    }

    function accessoryGPU(a, mesh, texImg) {
      var key = a.meshUrl;
      if (!accMeshCache[key]) accMeshCache[key] = makeMesh(mesh);
      var tex = null;
      if (texImg) { if (!accTexCache[a.textureUrl]) accTexCache[a.textureUrl] = makeTex(texImg); tex = accTexCache[a.textureUrl]; }
      var off = a.offset || {}, type = a.type || 'Hat', at = type === 'Gear' && state.rigType === 'R15' ? [1.38, 3.80, -2.45] : (ATTACH[type] || ATTACH.Hat);
      // R15's head sits higher than the classic R6 head. Keep hair/hat attachments
      // on the crown instead of letting the mesh sink through the head.
      if (state.rigType === 'R15' && (type === 'Hat' || type === 'Hair')) at = [0, 5.12, 0];
      else if (state.rigType === 'R15' && type === 'Face Accessory') at = [0, 4.62, -0.57];
      else if (state.rigType === 'R15' && type === 'Neck') at = [0, 4.02, 0];
      var ext = Math.max(mesh.max[0] - mesh.min[0], mesh.max[1] - mesh.min[1], mesh.max[2] - mesh.min[2]) || 1;
      var defaultSize = (type === 'Hat' || type === 'Hair') ? 2.4 : (type === 'Gear' ? 3.0 : 2.2);
      var s = a.scale > 0 ? a.scale : defaultSize / ext;
      var cx = (mesh.min[0] + mesh.max[0]) / 2, cz = (mesh.min[2] + mesh.max[2]) / 2, cy = SIT_ON_BASE[type] ? mesh.min[1] : (mesh.min[1] + mesh.max[1]) / 2;
      // Gear is held in the raised hand. Keep Y rotation for depth alignment and
      // allow Z rotation for blades/tools that need their grip aligned to the arm.
      var rotation = type === 'Gear'
        ? mul(rotY((a.rotY || 0) * Math.PI / 180), rotZ((a.rot || 0) * Math.PI / 180))
        : rotY((a.rot || 0) * Math.PI / 180);
      var m = mul(trans(at[0] + (off.x || 0), at[1] + (off.y || 0), at[2] + (off.z || 0)), mul(rotation, mul(scal(s, s, s), trans(-cx, -cy, -cz))));
      return { mesh: accMeshCache[key], tex: tex, matrix: m, color: hexRGBA(a.color || '#b9bcc2') };
    }

    function packageTexture(url, image) {
      if (!image) return null;
      var key=url || '__package_texture__';
      if (!packageTexCache[key]) packageTexCache[key]=makeTex(image);
      return packageTexCache[key];
    }
    // Imported OBJ files often omit vt texture coordinates. Sampling a transparent
    // texture at (0,0) made the replacement part disappear, so only use a texture
    // when the specific mesh has a meaningful UV range.
    function packageMeshHasUV(mesh) {
      if (!mesh || !mesh.uv || mesh.uv.length < 6) return false;
      var minU=Infinity,maxU=-Infinity,minV=Infinity,maxV=-Infinity;
      for(var i=0;i<mesh.uv.length;i+=2){var u=mesh.uv[i],v=mesh.uv[i+1];if(!isFinite(u)||!isFinite(v))continue;minU=Math.min(minU,u);maxU=Math.max(maxU,u);minV=Math.min(minV,v);maxV=Math.max(maxV,v);}
      return isFinite(minU)&&isFinite(minV)&&(maxU-minU>0.0001)&&(maxV-minV>0.0001);
    }
    function inferredR6Groups(mesh) {
      if(!mesh || !mesh.pos || mesh.pos.length<900) return [];
      var min=mesh.min,max=mesh.max, sx=max[0]-min[0], sy=max[1]-min[1], sz=max[2]-min[2];
      var width=Math.max(sx,sz), depth=Math.min(sx,sz);
      // Only split an unlabelled, character-shaped mesh; never split a normal hat/gear.
      if(!isFinite(sy)||sy<0.001||width<0.001||sy/width<1.12||sx<sz*1.35) return [];
      var buckets={}, order=['head','torso','leftArm','rightArm','leftLeg','rightLeg'];
      order.forEach(function(id){buckets[id]={pos:[],uv:[],nrm:[],min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};});
      var mx=(min[0]+max[0])/2, halfX=sx/2||1;
      for(var i=0;i<mesh.pos.length;i+=9){
        var cx=(mesh.pos[i]+mesh.pos[i+3]+mesh.pos[i+6])/3, cy=(mesh.pos[i+1]+mesh.pos[i+4]+mesh.pos[i+7])/3;
        var nx=(cx-mx)/halfX, ny=(cy-min[1])/sy, id;
        if(ny<0.40) id=nx<0?'leftLeg':'rightLeg';
        else if(ny>0.79 && Math.abs(nx)<0.34) id='head';
        else if(Math.abs(nx)>0.34 && ny>0.32 && ny<0.82) id=nx<0?'leftArm':'rightArm';
        else if(ny>0.77 && Math.abs(nx)>=0.34) id=nx<0?'leftArm':'rightArm';
        else id='torso';
        var b=buckets[id];
        for(var v=0;v<3;v++){
          var off=i+v*3, x=mesh.pos[off],y=mesh.pos[off+1],z=mesh.pos[off+2];
          b.pos.push(x,y,z); b.nrm.push(mesh.nrm[off],mesh.nrm[off+1],mesh.nrm[off+2]); b.uv.push(mesh.uv[off*2/3],mesh.uv[off*2/3+1]);
          if(x<b.min[0])b.min[0]=x;if(y<b.min[1])b.min[1]=y;if(z<b.min[2])b.min[2]=z;if(x>b.max[0])b.max[0]=x;if(y>b.max[1])b.max[1]=y;if(z>b.max[2])b.max[2]=z;
        }
      }
      var out=[]; order.forEach(function(id){var b=buckets[id];if(b.pos.length>=9){b.count=b.pos.length/3;b.pos=new Float32Array(b.pos);b.uv=new Float32Array(b.uv);b.nrm=new Float32Array(b.nrm);out.push({id:id,name:'inferred-'+id,mesh:b});}});
      // Require a head, torso and both legs to avoid treating arbitrary tall meshes as avatars.
      var ids=out.map(function(x){return x.id;});
      return ['head','torso','leftLeg','rightLeg'].every(function(x){return ids.indexOf(x)>=0;})?out:[];
    }
    function mergePackageMeshes(entries) {
      if (!entries || !entries.length) return null;
      if (entries.length===1) return entries[0].mesh;
      var pos=[],uv=[],nrm=[],min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
      entries.forEach(function(entry){var m=entry.mesh;if(!m)return;for(var i=0;i<m.pos.length;i++)pos.push(m.pos[i]);for(var j=0;j<m.uv.length;j++)uv.push(m.uv[j]);for(var k=0;k<m.nrm.length;k++)nrm.push(m.nrm[k]);for(var d=0;d<3;d++){if(m.min[d]<min[d])min[d]=m.min[d];if(m.max[d]>max[d])max[d]=m.max[d];}});
      if(!pos.length)return null;
      return {pos:new Float32Array(pos),uv:new Float32Array(uv),nrm:new Float32Array(nrm),min:min,max:max,count:pos.length/3};
    }
    function preparePackage(model, textureImage, item, rigType) {
      var result={parts:{},full:null};
      if (!model || !model.all || !model.all.count) return result;
      var mappedById=Object.create(null);
      Object.keys(model.groups || {}).forEach(function(name) {
        var id=bodyIdForPackageGroup(name), mesh=model.groups[name];
        if (id && mesh && mesh.count) { if(!mappedById[id])mappedById[id]=[]; mappedById[id].push({name:name,id:id,mesh:mesh}); }
      });
      var mapped=Object.keys(mappedById).map(function(id){var entries=mappedById[id];return {id:id,name:entries.map(function(e){return e.name}).join('+'),mesh:mergePackageMeshes(entries)};}).filter(function(e){return !!e.mesh;});
      // Some exports have one generic OBJ object instead of six useful g/o labels.
      // Infer all six R6 regions where possible, even if a few of the exported group
      // names happened to match. Partial group matches must not silently restore the
      // default body over the missing limbs.
      var inferred=inferredR6Groups(model.all);
      var required=['head','torso','leftArm','rightArm','leftLeg','rightLeg'];
      function hasAllSlots(entries) {
        var found=Object.create(null);
        (entries || []).forEach(function(entry){ if(entry && entry.id) found[entry.id]=true; });
        return required.every(function(id){return !!found[id];});
      }
      var mappedComplete=hasAllSlots(mapped), inferredComplete=hasAllSlots(inferred);
      if (!mappedComplete && inferredComplete) { mapped=inferred; mappedComplete=true; }
      var requestedTex=packageTexture(item && item.textureUrl,textureImage);
      var url=item && item.meshUrl || 'package';
      var isWholePackage=String(item && item.type || '').toLowerCase()==='package' && !item.bodyPartItem;
      // A full Package is a body replacement. If its six R6 slots cannot be separated
      // safely, draw the uploaded model as one body instead of letting unmatched slots
      // fall through to the stock rig (which made the custom package look replaced).
      if (isWholePackage && !mappedComplete) {
        var wholeTex=packageMeshHasUV(model.all)?requestedTex:null;
        var wholeKey=url+'#full-'+(String(rigType || 'R6').toUpperCase()==='R15'?'R15':'R6');
        if (!packageGpuCache[wholeKey]) packageGpuCache[wholeKey]={mesh:makeMesh(model.all),matrix:fullPackageTransform(model.all,rigType)};
        result.full={mesh:packageGpuCache[wholeKey].mesh,matrix:packageGpuCache[wholeKey].matrix,tex:wholeTex,color:(item && item.color) || '#b9bcc2'};
        return result;
      }
      if (mapped.length) {
        mapped.forEach(function(entry) {
          var fit=fitPackagePartData(entry.mesh,entry.id,rigType); if(!fit) return;
          var key=url+'#'+entry.name+'-'+(String(rigType || 'R6').toUpperCase()==='R15'?'R15':'R6');
          if (!packageGpuCache[key]) packageGpuCache[key]={mesh:makeMesh(fit.data),matrix:fit.matrix};
          var partTex=packageMeshHasUV(entry.mesh)?requestedTex:null;
          result.parts[entry.id]={mesh:packageGpuCache[key].mesh,matrix:packageGpuCache[key].matrix,tex:partTex,color:(item && item.color) || '#b9bcc2',hasTexture:!!partTex,faceAtlas:entry.id==='head' && hasRobloxHeadAtlasUV(entry.mesh)};
        });
      } else {
        // Textureless fallback is intentional: an OBJ with no usable UVs should still
        // render in a solid color instead of sampling one transparent texel and vanishing.
        var allTex=packageMeshHasUV(model.all)?requestedTex:null;
        var allKey=url+'#full-'+(String(rigType || 'R6').toUpperCase()==='R15'?'R15':'R6');
        if (!packageGpuCache[allKey]) packageGpuCache[allKey]={mesh:makeMesh(model.all),matrix:fullPackageTransform(model.all,rigType)};
        result.full={mesh:packageGpuCache[allKey].mesh,matrix:packageGpuCache[allKey].matrix,tex:allTex,color:(item && item.color) || '#b9bcc2'};
      }
      return result;
    }

    function set(outfit) {
      outfit = outfit || {}; state.outfit = outfit;
      state.rigType = String(outfit.rigType || 'R6').toUpperCase()==='R15' ? 'R15' : 'R6';
      var allAccessories = outfit.accessories || [];
      state.packageParts = {}; state.packageFull = null;
      // A package is a body replacement, never an accessory floating beside the avatar.
      var packageItem = null;
      for (var pi=allAccessories.length-1; pi>=0; pi--) {
        if (String(allAccessories[pi].type || '').toLowerCase() === 'package' && allAccessories[pi].meshUrl) { packageItem=allAccessories[pi]; break; }
      }
      // Gear-equipped R6 pose is active as soon as a Gear inventory item is equipped.
      state.gearEquipped = !!outfit.gearEquipped || allAccessories.some(function (a) { return String(a.type || '').toLowerCase() === 'gear'; });
      var accs = allAccessories.filter(function (a) { return a.meshUrl && String(a.type || '').toLowerCase() !== 'package'; });
      return Promise.all([
        loadImage(outfit.shirt), loadImage(outfit.pants), loadImage(outfit.tshirt), loadImage(outfit.face),
        Promise.all(accs.map(function (a) { return Promise.all([loadOBJ(a.meshUrl), loadImage(a.textureUrl)]); })),
        loadRigResources(),
        packageItem ? loadPackageOBJ(packageItem.meshUrl) : Promise.resolve(null),
        packageItem ? loadImage(packageItem.textureUrl) : Promise.resolve(null),
        Promise.all((outfit.packageParts || []).map(function (part) { return Promise.all([loadPackageOBJ(part.meshUrl), loadImage(part.textureUrl)]); }))
      ]).then(function (r) {
        if (state.dead || state.outfit !== outfit) return;
        build(outfit, { shirt: r[0], pants: r[1], tshirt: r[2], face: r[3] }, r[5]);
        state.acc = [];
        accs.forEach(function (a, i) { var mesh = r[4][i][0]; if (mesh) state.acc.push(accessoryGPU(a, mesh, r[4][i][1])); });
        if (packageItem && r[6]) {
          var packageState=preparePackage(r[6],r[7],packageItem,state.rigType);
          state.packageParts=packageState.parts; state.packageFull=packageState.full;
        } else if (packageItem) {
          console.warn('[Temporia avatar] Package mesh could not be loaded:', packageItem.meshUrl);
        }
        // Individual package parts override only their corresponding body slot, even
        // when a full Package is also worn.
        (outfit.packageParts || []).forEach(function (part, idx) {
          var loaded = r[8] && r[8][idx];
          if (!loaded || !loaded[0]) { console.warn('[Temporia avatar] Package part could not be loaded:', part); return; }
          var partId = bodyIdForPackageGroup(part.id) || part.id;
          if (!partId) { console.warn('[Temporia avatar] Unknown Package body-part slot:', part.id); return; }
          var partForSlot = Object.assign({}, part, { id: partId, bodyPartItem: part.bodyPartItem !== false });
          var partState = preparePackage(loaded[0], loaded[1], partForSlot, state.rigType);
          if (partState.parts && partState.parts[partId]) state.packageParts[partId] = partState.parts[partId];
          else if (partForSlot.bodyPartItem && loaded[0].all) {
            // An ungrouped OBJ used by a virtual Package body-part card is still one
            // body part, not a complete avatar. Fit that mesh to the requested R6 slot.
            var fitted = fitPackagePartData(loaded[0].all, partId, state.rigType);
            if (fitted) {
              var tex = packageTexture(part.meshUrl + '#body-part', loaded[1]);
              var partKey = part.meshUrl + '#body-part-' + partId + '-' + state.rigType;
              if (!packageGpuCache[partKey]) packageGpuCache[partKey] = { mesh: makeMesh(fitted.data), matrix: fitted.matrix };
              state.packageParts[partId] = { mesh: packageGpuCache[partKey].mesh, matrix: packageGpuCache[partKey].matrix, tex: packageMeshHasUV(loaded[0].all) ? tex : null, color: part.color || '#b9bcc2', faceAtlas: partId === 'head' && hasRobloxHeadAtlasUV(loaded[0].all) };
            }
          }
        });
        // A one-piece full-body Package cannot have a hole cut out for an independent
        // slot mesh. Keep the full package as the body and suppress slot overlays in this
        // case; otherwise custom part meshes visibly intersect the full-body OBJ.
        if (state.packageFull) state.packageParts = {};
        draw();
      });
    }

    function bindMesh(m) {
      gl.bindBuffer(gl.ARRAY_BUFFER, m.p); gl.enableVertexAttribArray(A.pos); gl.vertexAttribPointer(A.pos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.n); gl.enableVertexAttribArray(A.nrm); gl.vertexAttribPointer(A.nrm, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.u); gl.enableVertexAttribArray(A.uv); gl.vertexAttribPointer(A.uv, 2, gl.FLOAT, false, 0, 0);
      if (m.c) { gl.bindBuffer(gl.ARRAY_BUFFER, m.c); gl.enableVertexAttribArray(A.cuv); gl.vertexAttribPointer(A.cuv, 2, gl.FLOAT, false, 0, 0); }
      else { gl.disableVertexAttribArray(A.cuv); gl.vertexAttrib2f(A.cuv, 0, 0); }
    }

    function draw(view) {
      if (state.dead) return;
      view = view || {};
      var w = canvas.width, h = canvas.height;
      gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!state.outfit) return;
      var yaw = view.yaw != null ? view.yaw : state.yaw, pitch = view.pitch != null ? view.pitch : state.pitch;
      var r15 = state.rigType === 'R15';
      var dist = view.dist || (state.dist + (r15 ? 0.8 : 0)), ty = view.ty != null ? view.ty : (r15 ? 3.0 : state.ty), fov = (view.fov || state.fov) * Math.PI / 180;
      // Give tall tools enough room in the frame. This applies to editor previews and
      // offscreen profile/catalog thumbnails, while leaving unarmed avatars unchanged.
      if (state.gearEquipped && view.fitGear !== false) { dist += 4.0; ty += 1.0; }
      var rot = mul(rotX(pitch), rotY(Math.PI + yaw));
      var V = mul(trans(0, 0, -dist), mul(rot, trans(0, -ty, 0)));
      var P = persp(fov, w / h, 0.5, 80), PV = mul(P, V);
      var sc = state.outfit.scale || {}, bw = sc.w || 1, bh = sc.h || 1, hs = sc.head || 1;
      var B = scal(bw, bh, bw);
      gl.uniform1i(U.tex, 0); gl.uniform1i(U.shirt, 1); gl.uniform1i(U.face, 2); gl.uniform1i(U.pants, 3); gl.uniformMatrix4fv(U.nrm, false, new Float32Array(rot));
      var rigColors = { Rig1:'rightLeg', Rig2:'leftLeg', Rig3:'rightArm', Rig4:'leftArm', Rig5:'torso', Rig6:'head' };
      // R6 gear pose: rotate the right arm forward around the shoulder joint. The avatar's
      // front is -Z, so a positive X-axis rotation swings the hanging arm forward rather than sideways.
      var gearArmPose = mul(trans(1.5, 4.0, 0), mul(rotX(68 * Math.PI / 180), trans(-1.5, -4.0, 0)));
      var gearArmPoseR15 = mul(trans(1.35, 4.85, 0), mul(rotX(68 * Math.PI / 180), trans(-1.35, -4.85, 0))); 
      // Package OBJ files are body geometry. Named groups replace their corresponding
      // R6 slots; a single full-body OBJ replaces the stock body entirely. Any body slot
      // not represented by a named group falls back to the standard rig.
      if (state.packageFull) {
        // A one-piece Package OBJ replaces the avatar body and is drawn below.
      } else if (state.rigType === 'R15') {
        var replacedSlots = Object.create(null);
        R15_PARTS.forEach(function(p) {
          var pkg=state.packageParts && state.packageParts[p.bodyId];
          if (pkg && pkg.mesh && pkg.mesh.count && pkg.matrix) { replacedSlots[p.bodyId]=true; return; }
          var useImported=state.r15Meshes && state.r15Meshes[p.id] && state.r15BaseTex;
          var partM=useImported?(p.head?mul(trans(0,4.5,0),mul(scal(hs,hs,hs),trans(0,-4.5,0))):ident()):mul(trans(p.pos[0],p.pos[1],p.pos[2]),p.head ? scal(hs,hs,hs) : ident());
          if (state.gearEquipped && p.bodyId === 'rightArm') partM=mul(gearArmPoseR15,partM);
          var M=mul(B,partM);
          gl.uniformMatrix4fv(U.mvp,false,new Float32Array(mul(PV,M)));
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,useImported?state.r15BaseTex:state.partTex[p.textureSlot]);
          gl.uniform1f(U.useTex,1); gl.uniform1f(U.useShirt,0); gl.uniform1f(U.usePants,0); gl.uniform1f(U.useFace,0);
          gl.uniform4fv(U.color,new Float32Array(hexRGBA(colorsForPart(state.outfit,p.bodyId))));
          var bodyMesh=useImported?state.r15Meshes[p.id]:geoR15[p.id];bindMesh(bodyMesh); gl.drawArrays(gl.TRIANGLES,0,bodyMesh.count);
        });
        // Draw each selected Package body slot once. R15's 15 segments for that slot are
        // all suppressed so the Package replaces them instead of overlaying the stock rig.
        Object.keys(replacedSlots).forEach(function(bodyId){
          var pkg=state.packageParts[bodyId]; if(!pkg || !pkg.mesh || !pkg.mesh.count || !pkg.matrix) return;
          var partM=pkg.matrix;
          if(bodyId==='head' && hs !== 1) partM=mul(mul(trans(0,5.45,0),mul(scal(hs,hs,hs),trans(0,-5.45,0))),partM);
          if(bodyId==='rightArm' && state.gearEquipped) partM=mul(gearArmPoseR15,partM);
          gl.uniformMatrix4fv(U.mvp,false,new Float32Array(mul(PV,mul(B,partM))));
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,pkg.tex || state.partTex[bodyId] || state.partTex.torso);
          gl.uniform1f(U.useTex,!!pkg.tex?1:0); gl.uniform1f(U.useShirt,0); gl.uniform1f(U.usePants,0); gl.uniform1f(U.useFace,0);
          gl.uniform4fv(U.color,new Float32Array(hexRGBA(pkg.tex?'#ffffff':(pkg.color||colorsForPart(state.outfit,bodyId)))));
          bindMesh(pkg.mesh); gl.drawArrays(gl.TRIANGLES,0,pkg.mesh.count);
        });
      } else if (state.rigMeshes && state.rigBaseTex) {
        Object.keys(RIG_PARTS).forEach(function (gname) {
          var p=RIG_PARTS[gname], baseMesh=state.rigMeshes[gname], bodyId=rigColors[gname];
          if(!baseMesh) return;
          var pkg=state.packageParts && state.packageParts[bodyId];
          var headXform=mul(trans(0,4.5,0),mul(scal(hs,hs,hs),trans(0,-4.5,0)));
          var baseM=B;
          if (gname === 'Rig3' && state.gearEquipped) baseM=mul(B,gearArmPose);
          if (gname === 'Rig6') baseM=mul(B,headXform);

          // A grouped Package mesh replaces its matching body part. Draw the stock
          // R6 part only when no custom mesh exists for that slot; rendering both made
          // heads/limbs look doubled and obscured the uploaded OBJ shape.
          if (!pkg || !pkg.mesh || !pkg.mesh.count || !pkg.matrix) {
            gl.uniformMatrix4fv(U.mvp, false, new Float32Array(mul(PV,baseM)));
            gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,state.rigBaseTex);
            gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,state.shirtTex);
            gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D,state.rigFaceTex || state.rigBaseTex);
            gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D,state.pantsTex);
            gl.uniform1f(U.useTex,1);
            gl.uniform1f(U.useShirt,(bodyId === 'torso' || bodyId === 'leftArm' || bodyId === 'rightArm') && state.hasShirt ? 1 : 0);
            gl.uniform1f(U.usePants,(bodyId === 'torso' || bodyId === 'leftLeg' || bodyId === 'rightLeg') && state.hasPants ? 1 : 0);
            gl.uniform1f(U.useFace,gname === 'Rig6' && !!state.rigFaceTex ? 1 : 0);
            gl.uniform4fv(U.color,new Float32Array(hexRGBA(colorsForPart(state.outfit,bodyId))));
            bindMesh(baseMesh); gl.drawArrays(gl.TRIANGLES,0,baseMesh.count);
            return;
          }
          var PM=mul(B,pkg.matrix);
          if (gname === 'Rig3' && state.gearEquipped) PM=mul(B,mul(gearArmPose,pkg.matrix));
          if (gname === 'Rig6') PM=mul(B,mul(headXform,pkg.matrix));
          gl.uniformMatrix4fv(U.mvp,false,new Float32Array(mul(PV,PM)));
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,pkg.tex || state.rigBaseTex);
          gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,state.shirtTex);
          gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D,state.rigFaceTex || state.rigBaseTex);
          gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D,state.pantsTex);
          gl.uniform1f(U.useTex,pkg.tex ? 1 : 0);
          gl.uniform1f(U.useShirt,(bodyId === 'torso' || bodyId === 'leftArm' || bodyId === 'rightArm') && state.hasShirt && !!pkg.mesh.c ? 1 : 0);
          gl.uniform1f(U.usePants,(bodyId === 'torso' || bodyId === 'leftLeg' || bodyId === 'rightLeg') && state.hasPants && !!pkg.mesh.c ? 1 : 0);
          gl.uniform1f(U.useFace,gname === 'Rig6' && !!state.rigFaceTex && !!pkg.faceAtlas ? 1 : 0);
          gl.uniform4fv(U.color,new Float32Array(hexRGBA(pkg.tex ? '#ffffff' : (pkg.color || colorsForPart(state.outfit,bodyId)))));
          bindMesh(pkg.mesh); gl.drawArrays(gl.TRIANGLES,0,pkg.mesh.count);
        });
      } else if (!state.packageFull) {
        gl.uniform1f(U.useFace, 0);
        PARTS.forEach(function (p) {
          var scalePart = p.head ? hs : 1, py = p.head ? 4 + 0.5 * hs : p.pos[1];
          var partM = mul(trans(p.pos[0], py, p.pos[2]), scal(scalePart, scalePart, scalePart));
          var pkg=state.packageParts && state.packageParts[p.id];
          var baseM=mul(B,partM);
          if (p.id === 'rightArm' && state.gearEquipped) baseM=mul(B,mul(gearArmPose,partM));
          if (!pkg || !pkg.mesh || !pkg.mesh.count || !pkg.matrix) {
            gl.uniformMatrix4fv(U.mvp,false,new Float32Array(mul(PV,baseM)));
            gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,state.partTex[p.id]);
            gl.uniform1f(U.useTex,1); gl.uniform1f(U.useShirt,0); gl.uniform1f(U.usePants,0);
            gl.uniform4fv(U.color,new Float32Array(hexRGBA('#ffffff')));
            bindMesh(geo[p.id]); gl.drawArrays(gl.TRIANGLES,0,geo[p.id].count);
            return;
          }
          var PM=mul(B,pkg.matrix);
          if (pkg && p.id === 'rightArm' && state.gearEquipped) PM=mul(B,mul(gearArmPose,pkg.matrix));
          if (pkg && p.id === 'head') PM=mul(B,mul(mul(trans(0,4.5,0),mul(scal(hs,hs,hs),trans(0,-4.5,0))),pkg.matrix));
          gl.uniformMatrix4fv(U.mvp,false,new Float32Array(mul(PV,PM)));
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,pkg.tex || state.partTex[p.id]);
          gl.uniform1f(U.useTex,pkg.tex ? 1 : 0); gl.uniform1f(U.useShirt,0); gl.uniform1f(U.usePants,0);
          gl.uniform4fv(U.color,new Float32Array(hexRGBA(pkg.tex ? '#ffffff' : (pkg.color || colorsForPart(state.outfit,p.id)))));
          bindMesh(pkg.mesh); gl.drawArrays(gl.TRIANGLES,0,pkg.mesh.count);
        });
      }
      if (state.packageFull) {
        var pf=state.packageFull, PM=mul(B,pf.matrix);
        gl.uniformMatrix4fv(U.mvp, false, new Float32Array(mul(PV,PM)));
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,pf.tex || state.rigBaseTex || state.partTex.torso);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,state.shirtTex);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D,state.rigFaceTex || state.rigBaseTex || state.partTex.head);
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D,state.pantsTex);
        gl.uniform1f(U.useTex,pf.tex?1:0); gl.uniform1f(U.useShirt,0); gl.uniform1f(U.usePants,0); gl.uniform1f(U.useFace,0);
        gl.uniform4fv(U.color,new Float32Array(hexRGBA(pf.tex?'#ffffff':(pf.color || colorsForPart(state.outfit,'torso')))));
        bindMesh(pf.mesh); gl.drawArrays(gl.TRIANGLES,0,pf.mesh.count);
        // A full-body OBJ cannot be cut into limbs without a real rig. Where an explicit
        // body-part replacement is also equipped, render that fitted part shell on top of
        // the full package instead of throwing away the package and restoring the stock rig.
        Object.keys(state.packageParts || {}).forEach(function(bodyId) {
          var part=state.packageParts[bodyId];
          if(!part || !part.mesh || !part.mesh.count || !part.matrix) return;
          var headXform=mul(trans(0,4.5,0),mul(scal(hs,hs,hs),trans(0,-4.5,0)));
          var partM=mul(B,part.matrix);
          if(bodyId==='head') partM=mul(B,mul(headXform,part.matrix));
          if(bodyId==='rightArm' && state.gearEquipped) partM=mul(B,mul(gearArmPose,part.matrix));
          gl.uniformMatrix4fv(U.mvp,false,new Float32Array(mul(PV,partM)));
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,part.tex || pf.tex || state.rigBaseTex || state.partTex.torso);
          gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,state.shirtTex);
          gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D,state.rigFaceTex || state.rigBaseTex || state.partTex.head);
          gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D,state.pantsTex);
          gl.uniform1f(U.useTex,part.tex?1:0);
          gl.uniform1f(U.useShirt,(bodyId==='torso'||bodyId==='leftArm'||bodyId==='rightArm')&&state.hasShirt&&!!part.mesh.c?1:0);
          gl.uniform1f(U.usePants,(bodyId==='torso'||bodyId==='leftLeg'||bodyId==='rightLeg')&&state.hasPants&&!!part.mesh.c?1:0);
          gl.uniform1f(U.useFace,bodyId==='head'&&!!state.rigFaceTex&&!!part.faceAtlas?1:0);
          gl.uniform4fv(U.color,new Float32Array(hexRGBA(part.tex?'#ffffff':(part.color||colorsForPart(state.outfit,bodyId)))));
          bindMesh(part.mesh); gl.drawArrays(gl.TRIANGLES,0,part.mesh.count);
        });
      }
      gl.uniform1f(U.useFace, 0);
      state.acc.forEach(function (a) {
        var M = mul(B, a.matrix);
        gl.uniformMatrix4fv(U.mvp, false, new Float32Array(mul(PV, M)));
        gl.uniform1f(U.useShirt, 0); gl.uniform1f(U.usePants, 0);
        if (a.tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a.tex); gl.uniform1f(U.useTex, 1); gl.uniform4fv(U.color, new Float32Array([1,1,1,1])); }
        else { gl.uniform1f(U.useTex, 0); gl.uniform4fv(U.color, new Float32Array(a.color)); }
        bindMesh(a.mesh); gl.drawArrays(gl.TRIANGLES, 0, a.mesh.count);
      });
    }

    /* interactive: drag to rotate, wheel to zoom, optional auto-spin */
    var drag = null;
    function down(e) { drag = { x: e.clientX, y: e.clientY, yaw: state.yaw, pitch: state.pitch }; state.spin = false; canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId); }
    function move(e) {
      if (!drag) return;
      state.yaw = drag.yaw + (e.clientX - drag.x) * 0.012;
      state.pitch = Math.max(-0.6, Math.min(0.9, drag.pitch + (e.clientY - drag.y) * 0.006)); draw();
    }
    function up() { drag = null; }
    function wheel(e) { e.preventDefault(); state.dist = Math.max(5, Math.min(24, state.dist + e.deltaY * 0.01)); draw(); }
    function loop() { if (state.dead) return; if (state.spin) { state.yaw += 0.012; draw(); } state.raf = requestAnimationFrame(loop); }
    var api = {
      set: set, draw: draw, state: state, canvas: canvas,
      interactive: function () {
        canvas.style.touchAction = 'none'; canvas.style.cursor = 'grab';
        canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move);
        canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('wheel', wheel, { passive: false });
        loop(); return api;
      },
      spin: function (on) { state.spin = !!on; },
      destroy: function () { state.dead = true; cancelAnimationFrame(state.raf); var x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
    };
    return api;
  }

  /* ------------------------------------------------------------ shared offscreen renderer for thumbnails */
  var shared = null, queue = Promise.resolve(), thumbCache = {};
  var MODES = { full: { dist: 12.2, ty: 2.62 }, bust: { dist: 5.9, ty: 3.8 }, head: { dist: 4.0, ty: 4.5 } };
  function thumb(outfit, o) {
    o = o || {}; var w = o.w || 200, h = o.h || 200, mode = MODES[o.mode || 'full'];
    var key = JSON.stringify([outfit, w, h, o.mode, o.yaw]);
    if (thumbCache[key]) return thumbCache[key];
    var p = queue.then(function () {
      if (!shared) { var c = document.createElement('canvas'); shared = create(c); }
      if (!shared) return null;
      shared.canvas.width = w; shared.canvas.height = h;
      return shared.set(outfit).then(function () {
        var r15=String(outfit.rigType||'R6').toUpperCase()==='R15';
        shared.draw({ yaw: o.yaw != null ? o.yaw : 0.3, pitch: 0.06, dist: mode.dist+(r15?0.8:0), ty: mode.ty+(r15?0.38:0) });
        return shared.canvas.toDataURL('image/png');
      });
    }).catch(function () { return null; });
    queue = p.then(function () { }, function () { });
    thumbCache[key] = p; return p;
  }

  /* build an outfit from API data: colors + worn items (each has type, imageUrl, render{meshUrl,textureUrl,offset,scale,rot,color}) */
  function outfit(colors, worn, rigType) {
    var o = { colors: colors || {}, rigType: String(rigType || 'R6').toUpperCase()==='R15' ? 'R15' : 'R6', accessories: [], packageParts: [], shirt: null, pants: null, tshirt: null, face: null, gearEquipped: false };
    (worn || []).forEach(function (it) {
      var t = it.type, texture = it.render && it.render.textureUrl;
      if (t === 'Gear') o.gearEquipped = true;
      // Package body-part cards are virtual selections from an owned Package. Normalize
      // the selected slot and mark it as a body-part mesh so ungrouped OBJ files are fitted
      // to that slot rather than ignored or rendered as a whole-avatar package.
      if (it.packagePart && it.render && it.render.meshUrl) {
        var packagePartId = bodyIdForPackageGroup(it.packagePart);
        if (packagePartId) o.packageParts.push({ id: packagePartId, meshUrl: it.render.meshUrl, textureUrl: texture || null, color: it.render.color || null, bodyPartItem: true });
        else console.warn('[Temporia avatar] Unknown packagePart value:', it.packagePart);
        return;
      }
      // All classic R6 body-part assets replace the matching slot, not a default-rig
      // part or a floating accessory. Catalog labels such as "Left Arm" are normalized.
      var standaloneBodyPartId = bodyIdForPackageGroup(t);
      if (standaloneBodyPartId && it.render && it.render.meshUrl) {
        o.packageParts.push({ id: standaloneBodyPartId, meshUrl: it.render.meshUrl, textureUrl: texture || null, color: it.render.color || null, bodyPartItem: true });
        return;
      }
      // Classic shirts/pants must be their real template texture, never a square catalog thumbnail.
      if (t === 'Shirt') o.shirt = texture || it.clothingTextureUrl || null;
      else if (t === 'Pants') o.pants = texture || it.clothingTextureUrl || null;
      else if (t === 'T-Shirt') o.tshirt = texture || it.imageUrl || null;
      else if (t === 'Face') o.face = texture || it.faceTextureUrl || it.imageUrl || null;
      else if (it.render && it.render.meshUrl) {
        // Package meshes are consumed by the body-part replacement renderer; they are
        // deliberately not rendered as a hat/accessory in front of the default avatar.
        o.accessories.push({ type: t, meshUrl: it.render.meshUrl, textureUrl: it.render.textureUrl || null, offset: it.render.offset, scale: it.render.scale, rot: it.render.rot, color: it.render.color });
      }
    });
    return o;
  }

  var supported = (function () { try { var c = document.createElement('canvas'); return !!(c.getContext('webgl') || c.getContext('experimental-webgl')); } catch (e) { return false; } })();
  global.AvatarRenderer = { create: create, thumb: thumb, outfit: outfit, supported: supported, PALETTE: PALETTE, DEFAULT_COLORS: DEFAULT_COLORS, ATTACH: ATTACH };
})(window);
