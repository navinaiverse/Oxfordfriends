/* Admin for பள்ளி நண்பர்கள்: edits data/site.json and photos in the GitHub repo with a token kept only in this browser. */
(function () {
  var REPO = "navinaiverse/Oxfordfriends", BRANCH = "main", API = "https://api.github.com/repos/" + REPO;
  var TOKEN_KEY = "ofAdminToken", DATA = "data/site.json";
  var $ = function (id) { return document.getElementById(id); };
  var esc = OF.esc;
  try { localStorage.setItem("ofAdminDevice", "1"); } catch (e) {}   // this phone is never counted as a visitor

  var st = { data: null, saved: "", sha: "", tab: "off", busy: false, toDelete: [] };

  /* ---------- helpers ---------- */
  function getToken() { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch (e) { return ""; } }
  function setToken(v) { try { if (v) localStorage.setItem(TOKEN_KEY, v); else localStorage.removeItem(TOKEN_KEY); } catch (e) {} }
  var tt = 0;
  function toast(msg, bad) { var t = $("toast"); t.textContent = msg; t.className = "toast show" + (bad ? " bad" : ""); clearTimeout(tt); tt = setTimeout(function () { t.className = "toast"; }, bad ? 7000 : 3500); }
  function gh(path, opts) {
    opts = opts || {};
    var h = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
    var tk = getToken(); if (tk) h.Authorization = "Bearer " + tk;
    if (opts.body) h["Content-Type"] = "application/json";
    return fetch(API + path, { method: opts.method || "GET", headers: h, body: opts.body ? JSON.stringify(opts.body) : undefined, cache: "no-store" })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) { var e = new Error(j.message || ("HTTP " + r.status)); e.status = r.status; throw e; }
          return j;
        });
      });
  }
  function toB64(str) { var b = new TextEncoder().encode(str), s = ""; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); }
  function fromB64(b64) { var bin = atob(String(b64).replace(/\s/g, "")), b = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return new TextDecoder().decode(b); }
  function blobToB64(blob) { return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(String(fr.result).split(",")[1]); }; fr.onerror = function () { rej(new Error("Could not read that photo")); }; fr.readAsDataURL(blob); }); }
  function putFile(path, b64, msg, sha) { var body = { message: msg, content: b64, branch: BRANCH }; if (sha) body.sha = sha; return gh("/contents/" + path, { method: "PUT", body: body }); }
  function deleteFile(path) {
    return gh("/contents/" + path + "?ref=" + BRANCH).then(function (f) {
      return gh("/contents/" + path, { method: "DELETE", body: { message: "Admin: remove " + path, sha: f.sha, branch: BRANCH } });
    }).catch(function (e) { if (e.status !== 404) throw e; });
  }
  function err(e) {
    if (e && e.status === 401) { setToken(""); init(); toast("GitHub did not accept the token. Paste a new one.", true); }
    else if (e && e.status === 403) toast("GitHub refused this change. The token needs Contents: Read and write on Oxfordfriends.", true);
    else if (e && e.status === 409) toast("The data changed on GitHub meanwhile. Reload this page and try again.", true);
    else toast((e && e.message) || "Something went wrong. Try again.", true);
  }
  function busy(b) { st.busy = b; $("adm").classList.toggle("busy", b); $("savebar").classList.toggle("busy", b); }
  function dirty() { return JSON.stringify(st.data) !== st.saved || st.toDelete.length > 0; }
  function refreshBar() { $("savebar").classList.toggle("show", dirty()); }
  function armed(btn, label, fn) {   // tap twice to confirm a removal
    if (!btn.classList.contains("arm")) {
      btn.classList.add("arm"); var old = btn.textContent; btn.textContent = label;
      setTimeout(function () { btn.classList.remove("arm"); btn.textContent = old; }, 3000); return;
    }
    fn();
  }

  /* photos are resized on the phone before upload (max 1600 px, about 400 KB) */
  function loadBitmap(file) {
    function viaImg() { return new Promise(function (res, rej) { var u = URL.createObjectURL(file), im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { rej(new Error("Could not open that photo. Try a JPG or PNG.")); }; im.src = u; }); }
    return window.createImageBitmap ? createImageBitmap(file, { imageOrientation: "from-image" }).catch(viaImg) : viaImg();
  }
  function compress(file) {
    return loadBitmap(file).then(function (bm) {
      var w = bm.width || bm.naturalWidth, h = bm.height || bm.naturalHeight, s = Math.min(1, 1600 / Math.max(w, h));
      var c = document.createElement("canvas"); c.width = Math.round(w * s); c.height = Math.round(h * s);
      var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(bm, 0, 0, c.width, c.height);
      var qs = [0.85, 0.78, 0.7, 0.62];
      function tryQ(i) { return new Promise(function (r) { c.toBlob(r, "image/jpeg", qs[i]); }).then(function (b) { if (!b) throw new Error("Could not process that photo."); return (b.size <= 400000 || i === qs.length - 1) ? b : tryQ(i + 1); }); }
      return tryQ(0);
    });
  }
  function uploadPhotos(files, folder) {
    var out = [];
    return Array.prototype.reduce.call(files, function (p, f, i) {
      return p.then(function () {
        $("save-msg").textContent = "Uploading photo " + (i + 1) + " of " + files.length + "…";
        return compress(f).then(blobToB64).then(function (b64) {
          var path = folder + "/" + Date.now().toString(36) + "-" + i + ".jpg";
          return putFile(path, b64, "Admin: add photo " + path).then(function () { out.push(path); });
        });
      });
    }, Promise.resolve()).then(function () { $("save-msg").textContent = "You have unsaved changes"; return out; });
  }
  function slug(y) { return String(y).replace(/[^0-9A-Za-z-]/g, "") || "reunion"; }

  var MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  function dobLabel(dob, edit) {   // "YYYY-MM-DD" or "--MM-DD"
    var m = /^(\d{4}|-)-(\d{2})-(\d{2})$/.exec(dob || ""); if (!m) return "";
    if (edit) return m[3] + "-" + m[2] + (m[1] !== "-" ? "-" + m[1] : "");
    return (+m[3]) + " " + MON[+m[2] - 1];
  }

  /* ---------- render ---------- */
  function renderFriends() {
    var all = st.data.friends.slice().sort(OF.byName);
    var off = all.filter(function (f) { return !f.inContact; }), on = all.filter(function (f) { return f.inContact; });
    $("f-total").textContent = "(" + all.length + ")";
    $("f-c-off").textContent = "(" + off.length + ")"; $("f-c-on").textContent = "(" + on.length + ")";
    var list = st.tab === "on" ? on : off;
    $("f-list").innerHTML = list.map(function (f) {
      var i = st.data.friends.indexOf(f);
      return '<div class="frow" data-i="' + i + '"><span class="av" style="background:' + OF.colorFor(f.name) + '">' + esc(OF.initials(f.name)) +
        '</span><span class="nm">' + esc(f.name) + '</span><label class="sw" title="In contact"><input type="checkbox"' + (f.inContact ? " checked" : "") +
        '><i></i></label><button class="bd" title="Birthday">' + (f.dob ? "🎂 " + dobLabel(f.dob) : "🎂 +") + '</button><button class="x">Remove</button></div>';
    }).join("") || '<p class="muted small" style="padding:10px 0">No one in this list.</p>';
    $("f-list").querySelectorAll(".frow").forEach(function (row) {
      var f = st.data.friends[+row.dataset.i];
      row.querySelector("input").onchange = function () {
        f.inContact = this.checked; renderFriends(); refreshBar();
        toast(f.name + " → " + (f.inContact ? "In Contact" : "Not in Contact"));
      };
      row.querySelector(".x").onclick = function () { var b = this; armed(b, "Tap again", function () { st.data.friends.splice(st.data.friends.indexOf(f), 1); renderFriends(); refreshBar(); }); };
      row.querySelector(".bd").onclick = function () {
        var cur = f.dob ? dobLabel(f.dob, true) : "";
        var v = prompt("Birthday of " + f.name + "\nType DD-MM-YYYY, or DD-MM if the year is not known.\nLeave empty to remove.", cur);
        if (v == null) return; v = v.trim();
        if (!v) { delete f.dob; renderFriends(); refreshBar(); return; }
        var m = /^(\d{1,2})[-\/. ](\d{1,2})(?:[-\/. ](\d{4}))?$/.exec(v);
        if (!m || +m[2] < 1 || +m[2] > 12 || +m[1] < 1 || +m[1] > 31) { toast("Use DD-MM-YYYY, for example 04-12-1982", true); return; }
        var dd = ("0" + m[1]).slice(-2), mm = ("0" + m[2]).slice(-2);
        f.dob = (m[3] || "-") + "-" + mm + "-" + dd; renderFriends(); refreshBar();
      };
      row.querySelector(".nm").onclick = function () {
        var n = prompt("Edit name", f.name); if (n == null) return; n = n.trim(); if (!n) return;
        f.name = n; renderFriends(); refreshBar();
      };
    });
    $("f-seg").querySelectorAll("button").forEach(function (b) { b.classList.toggle("on", b.dataset.s === st.tab); });
  }
  function renderSchool() {
    var s = st.data.school;
    $("s-count").textContent = "(" + s.length + ")";
    $("s-list").innerHTML = s.map(function (p, i) {
      return '<div class="pcard" data-i="' + i + '"><img src="' + esc(p.img) + '" alt=""><div class="fields">' +
        '<label>Year<input type="text" inputmode="numeric" data-k="year" value="' + esc(p.year) + '" placeholder="____"></label>' +
        '<label>Standard<input type="text" data-k="std" value="' + esc(p.std) + '" placeholder="e.g. 8th"></label>' +
        '<button class="x">Remove photo</button></div></div>';
    }).join("") || '<p class="muted small">No photos yet.</p>';
    $("s-list").querySelectorAll(".pcard").forEach(function (c) {
      var p = s[+c.dataset.i];
      c.querySelectorAll("input").forEach(function (inp) { inp.oninput = function () { p[inp.dataset.k] = inp.value.trim(); refreshBar(); }; });
      c.querySelector(".x").onclick = function () { armed(this, "Tap again to remove", function () { s.splice(s.indexOf(p), 1); st.toDelete.push(p.img); renderSchool(); refreshBar(); }); };
    });
  }
  function renderReunions() {
    var R = st.data.reunions;
    R.sort(function (a, b) { return String(b.year).localeCompare(String(a.year)); });
    $("r-list").innerHTML = R.map(function (r, i) {
      return '<div class="album-ed" data-i="' + i + '"><div class="row"><b style="font-size:18px;color:var(--accent)">' + esc(r.year) + '</b>' +
        '<span class="muted small" style="flex:1">' + r.photos.length + ' photos</span><button class="x del-album">Delete reunion</button></div>' +
        '<div class="thumbs">' + r.photos.map(function (p, j) { return '<div class="t"><img src="' + esc(p) + '" alt=""><button data-j="' + j + '" aria-label="Remove">×</button></div>'; }).join("") + "</div>" +
        '<span class="btn ghost filebtn">＋ Add photos to ' + esc(r.year) + '<input type="file" accept="image/*" multiple></span></div>';
    }).join("") || '<p class="muted small">No reunions yet.</p>';
    $("r-list").querySelectorAll(".album-ed").forEach(function (el) {
      var r = R[+el.dataset.i];
      el.querySelectorAll(".thumbs button").forEach(function (b) {
        b.onclick = function () { armed(b, "✓", function () { var p = r.photos.splice(+b.dataset.j, 1)[0]; st.toDelete.push(p); renderReunions(); refreshBar(); }); };
      });
      el.querySelector(".del-album").onclick = function () {
        armed(this, "Tap again to delete all " + r.photos.length, function () { st.toDelete = st.toDelete.concat(r.photos); R.splice(R.indexOf(r), 1); renderReunions(); refreshBar(); });
      };
      el.querySelector("input[type=file]").onchange = function () {
        var files = this.files; if (!files.length) return; busy(true); $("savebar").classList.add("show");
        uploadPhotos(files, "images/reunion-" + slug(r.year)).then(function (paths) {
          r.photos = r.photos.concat(paths); renderReunions(); refreshBar(); toast(paths.length + " photo(s) added. Tap Save to publish.");
        }).catch(err).then(function () { busy(false); refreshBar(); });
        this.value = "";
      };
    });
  }
  function renderAll() { renderFriends(); renderSchool(); renderReunions(); refreshBar(); }

  /* ---------- actions ---------- */
  $("f-seg").querySelectorAll("button").forEach(function (b) { b.onclick = function () { st.tab = b.dataset.s; renderFriends(); }; });
  function addFriend() {
    var n = $("f-name").value.trim(); if (!n) return;
    if (st.data.friends.some(function (f) { return f.name.toLowerCase() === n.toLowerCase(); }) && !confirm(n + " is already in the list. Add again?")) return;
    st.data.friends.push({ name: n, inContact: st.tab === "on" }); $("f-name").value = ""; renderFriends(); refreshBar();
    toast(n + " added to " + (st.tab === "on" ? "In Contact" : "Not in Contact"));
  }
  $("f-add").onclick = addFriend;
  $("f-name").addEventListener("keydown", function (e) { if (e.key === "Enter") addFriend(); });

  $("s-add").onchange = function () {
    var files = this.files; if (!files.length) return; busy(true); $("savebar").classList.add("show");
    uploadPhotos(files, "images/gallery").then(function (paths) {
      paths.forEach(function (p) { st.data.school.push({ img: p, year: "", std: "" }); });
      renderSchool(); toast(paths.length + " photo(s) added. Fill the year, then tap Save.");
    }).catch(err).then(function () { busy(false); refreshBar(); });
    this.value = "";
  };
  $("r-new").onclick = function () {
    var y = $("r-year").value.trim(); if (!y) { toast("Type the reunion year first.", true); return; }
    if (st.data.reunions.some(function (r) { return String(r.year) === y; })) { toast("Reunion " + y + " is already there.", true); return; }
    st.data.reunions.push({ year: y, photos: [] }); $("r-year").value = ""; renderReunions(); refreshBar();
    toast("Reunion " + y + " created. Add photos to it, then Save.");
  };
  $("discard").onclick = function () {
    if (!confirm("Undo all changes since the last save? Photos already uploaded stay in the repo.")) return;
    st.data = JSON.parse(st.saved); st.toDelete = []; renderAll();
  };
  $("save").onclick = function () {
    busy(true); $("save-msg").textContent = "Saving…";
    var text = JSON.stringify(st.data, null, 1) + "\n";
    putFile(DATA, toB64(text), "Admin: update site data", st.sha).then(function (r) {
      st.sha = r.content && r.content.sha; st.saved = JSON.stringify(st.data);
      var del = st.toDelete.slice(); st.toDelete = [];
      return del.reduce(function (p, path) { return p.then(function () { return deleteFile(path); }); }, Promise.resolve());
    }).then(function () { toast("Saved ✓ The site updates in about a minute."); })
      .catch(err).then(function () { busy(false); $("save-msg").textContent = "You have unsaved changes"; refreshBar(); });
  };
  window.addEventListener("beforeunload", function (e) { if (st.data && dirty()) { e.preventDefault(); e.returnValue = ""; } });

  /* ---------- login / load ---------- */
  function loadVisitors() {
    OF.counter("people").then(function (n) { $("v-people").textContent = n; }).catch(function () { $("v-people").textContent = "–"; });
    OF.counter("visits").then(function (n) { $("v-visits").textContent = n; }).catch(function () { $("v-visits").textContent = "–"; });
  }
  function load() {
    busy(true);
    gh("/contents/" + DATA + "?ref=" + BRANCH).then(function (f) {
      st.sha = f.sha; st.data = JSON.parse(fromB64(f.content));
      st.data.friends = st.data.friends || []; st.data.school = st.data.school || []; st.data.reunions = st.data.reunions || [];
      st.saved = JSON.stringify(st.data); renderAll();
    }).catch(err).then(function () { busy(false); });
    loadVisitors();
  }
  function init() {
    var tk = getToken();
    $("login").hidden = !!tk; $("main").hidden = !tk;
    if (tk) load();
  }
  $("tk-go").onclick = function () {
    var v = $("tk").value.trim(); if (!v) return;
    setToken(v);
    gh("").then(function (j) {
      if (j.permissions && j.permissions.push === false) { setToken(""); toast("This token can read but not change the repo. Give it Contents: Read and write.", true); return; }
      $("tk").value = ""; init(); toast("Connected ✓");
    }).catch(function (e) { setToken(""); toast(e.status === 401 ? "GitHub did not accept that token." : e.status === 404 ? "That token cannot see the Oxfordfriends repo." : "Could not reach GitHub: " + e.message, true); });
  };
  $("logout").onclick = function () { if (!confirm("Remove the token from this phone?")) return; setToken(""); st.data = null; init(); toast("Token removed from this phone."); };
  init();
})();
