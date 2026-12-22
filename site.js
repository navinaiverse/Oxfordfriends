/* Shared script for பள்ளி நண்பர்கள் pages: renders data/site.json, counts visitors, hidden admin entry. */
(function () {
  var COLORS = { A:"#f0812f", B:"#3d6fd8", C:"#e67e22", D:"#16a085", E:"#2ecc71", F:"#9b59b6", G:"#1abc9c", H:"#e74c3c",
    I:"#8e44ad", J:"#c0392b", K:"#d4a017", L:"#27ae60", M:"#27ae60", N:"#e84393", O:"#f39c12", P:"#2980b9", Q:"#7f8c8d",
    R:"#d35400", S:"#6c5ce7", T:"#00b894", U:"#0984e3", V:"#00a8a8", W:"#fd79a8", X:"#636e72", Y:"#fdcb6e", Z:"#a29bfe" };
  window.OF = window.OF || {};
  OF.colorFor = function (n) { return COLORS[(n || "?").trim().charAt(0).toUpperCase()] || "#7f8c8d"; };
  OF.initials = function (n) { return (n || "?").trim().split(/\s+/).map(function (w) { return w.charAt(0); }).join("").slice(0, 2).toUpperCase(); };
  OF.esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]; }); };
  OF.byName = function (a, b) { return a.name.toLowerCase().localeCompare(b.name.toLowerCase()); };
  OF.load = function () { return fetch("data/site.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("data"); return r.json(); }); };
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(function () {});
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- visitor counter (abacus.jasoncameron.dev: counts only, no personal data) ---------- */
  var CNT = "https://abacus.jasoncameron.dev/", NS = "oxfordfriends-navinaiverse/";
  OF.counter = function (name, up) {
    return fetch(CNT + (up ? "hit/" : "get/") + NS + name, { cache: "no-store" })
      .then(function (r) { if (r.status === 404) return { value: 0 }; if (!r.ok) throw new Error("count"); return r.json(); })
      .then(function (j) { return (j && j.value) || 0; });
  };
  OF.isAdminDevice = function () { try { return !!(localStorage.getItem("ofAdminToken") || localStorage.getItem("ofAdminDevice")); } catch (e) { return false; } };
  if (!/admin\.html/.test(location.pathname)) {
    try {
      if (!OF.isAdminDevice()) {
        if (!sessionStorage.getItem("ofVisit")) { sessionStorage.setItem("ofVisit", "1"); OF.counter("visits", true).catch(function () {}); }
        if (!localStorage.getItem("ofSeen")) { localStorage.setItem("ofSeen", "1"); OF.counter("people", true).catch(function () {}); }
      }
    } catch (e) {}
  }

  /* ---------- five quick taps on the logo open Admin ---------- */
  var logo = document.querySelector(".logo"), taps = [];
  if (logo) logo.addEventListener("click", function () {
    var t = Date.now(); taps = taps.filter(function (x) { return t - x < 3000; }); taps.push(t);
    if (taps.length >= 5) { taps = []; location.href = "admin.html"; }
  });

  /* ---------- lightbox ---------- */
  var lb = $("lb");
  if (lb) {
    var li = lb.querySelector("img");
    document.addEventListener("click", function (e) { var im = e.target.closest && e.target.closest(".zoom"); if (im) { li.src = im.src; lb.classList.add("open"); } });
    lb.addEventListener("click", function () { lb.classList.remove("open"); });
  }

  function tabs(root) {
    root.querySelectorAll(".tab").forEach(function (b) {
      b.onclick = function () {
        root.querySelectorAll(".tab").forEach(function (x) { x.classList.toggle("active", x === b); });
        root.querySelectorAll(".pane").forEach(function (p) { p.classList.toggle("active", p.id === "p-" + b.dataset.t); });
      };
    });
  }

  /* ---------- Friends page ---------- */
  function liHTML(f, i) {
    return '<li><span class="num">' + i + '</span><span class="av" style="background:' + OF.colorFor(f.name) + '">' +
      OF.esc(OF.initials(f.name)) + '</span><span class="nm">' + OF.esc(f.name) + "</span></li>";
  }
  var fr = $("friends-root");
  if (fr) OF.load().then(function (d) {
    var all = (d.friends || []).slice().sort(OF.byName);
    var off = all.filter(function (f) { return !f.inContact; }), on = all.filter(function (f) { return f.inContact; });
    $("total").textContent = all.length;
    $("c-off").textContent = "(" + off.length + ")"; $("c-on").textContent = "(" + on.length + ")";
    $("l-off").innerHTML = off.map(function (f, i) { return liHTML(f, i + 1); }).join("") || '<li class="empty">No one here</li>';
    $("l-on").innerHTML = on.map(function (f, i) { return liHTML(f, i + 1); }).join("") || '<li class="empty">No one here</li>';
    tabs(fr);
  }).catch(function () { $("l-off").innerHTML = '<li class="empty">Could not load the list. Refresh the page.</li>'; tabs(fr); });

  /* ---------- Upcoming birthdays (home) ---------- */
  var MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  OF.nextBirthday = function (dob) {   // dob "YYYY-MM-DD" or "--MM-DD"
    var m = /(\d{2})-(\d{2})$/.exec(dob || ""); if (!m) return null;
    var mo = +m[1] - 1, da = +m[2], t = new Date(); t.setHours(0, 0, 0, 0);
    var n = new Date(t.getFullYear(), mo, da); if (n < t) n = new Date(t.getFullYear() + 1, mo, da);
    return { days: Math.round((n - t) / 864e5), label: da + " " + MON[mo] };
  };
  var br = $("bday-root");
  if (br) OF.load().then(function (d) {
    var list = (d.friends || []).filter(function (f) { return f.dob; }).map(function (f) { return { f: f, n: OF.nextBirthday(f.dob) }; })
      .filter(function (x) { return x.n; }).sort(function (a, b) { return a.n.days - b.n.days || OF.byName(a.f, b.f); });
    $("bday-list").innerHTML = list.map(function (x) {
      var d = x.n.days, left = d === 0 ? "🎉 Today!" : d === 1 ? "Tomorrow" : "in " + d + " days";
      return '<li' + (d === 0 ? ' class="today"' : "") + '><span class="av" style="background:' + OF.colorFor(x.f.name) + '">' + OF.esc(OF.initials(x.f.name)) +
        '</span><span class="who"><b>' + OF.esc(x.f.name) + "</b><span>" + x.n.label + '</span></span><span class="left">' + left + "</span></li>";
    }).join("") || '<li class="empty">No birthdays added yet.</li>';
  }).catch(function () { $("bday-list").innerHTML = '<li class="empty">Could not load birthdays. Refresh the page.</li>'; });

  /* ---------- Gallery page ---------- */
  var gr = $("gallery-root");
  if (gr) OF.load().then(function (d) {
    var school = d.school || [], reunions = (d.reunions || []).slice().sort(function (a, b) { return String(b.year).localeCompare(String(a.year)); });
    var rcount = reunions.reduce(function (s, r) { return s + (r.photos || []).length; }, 0);
    $("c-school").textContent = "(" + school.length + ")"; $("c-reunion").textContent = "(" + rcount + ")";
    $("p-school").innerHTML = school.map(function (p, i) {
      return '<figure class="gcard"><figcaption>Photo Taken Year: <b>' + OF.esc(p.year || "____") + "</b> <span>(" + OF.esc(p.std || "____") +
        ' Standard)</span></figcaption><img class="zoom" src="' + OF.esc(p.img) + '" alt="School group photo ' + (i + 1) + '" loading="lazy"></figure>';
    }).join("") || '<p class="empty">No photos yet.</p>';
    var albums = $("albums"), view = $("album-view");
    albums.innerHTML = reunions.map(function (r, i) {
      var cover = (r.photos || [])[0];
      return '<button class="album" data-i="' + i + '">' + (cover ? '<img src="' + OF.esc(cover) + '" alt="">' : '<div class="nocover">📷</div>') +
        '<div class="album-info"><b>' + OF.esc(r.year) + "</b><span>" + (r.photos || []).length + " photos</span></div></button>";
    }).join("") || '<p class="empty">No reunions yet.</p>';
    albums.querySelectorAll(".album").forEach(function (a) {
      a.onclick = function () {
        var r = reunions[+a.dataset.i];
        $("album-title").textContent = "Reunion " + r.year;
        $("album-grid").innerHTML = (r.photos || []).map(function (p) { return '<img class="zoom" src="' + OF.esc(p) + '" alt="Reunion ' + OF.esc(r.year) + '" loading="lazy">'; }).join("");
        albums.style.display = "none"; view.classList.add("open"); window.scrollTo(0, 0);
      };
    });
    view.querySelector(".back").onclick = function () { view.classList.remove("open"); albums.style.display = ""; };
    tabs(gr);
  }).catch(function () { $("p-school").innerHTML = '<p class="empty">Could not load photos. Refresh the page.</p>'; tabs(gr); });
})();
