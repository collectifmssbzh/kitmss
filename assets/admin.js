/* =====================================================================
   Kit collectif MSS BZH — connexion, formulaire de contact, administration
   ---------------------------------------------------------------------
   • Connexion : comptes définis dans comptes.txt (empreintes PBKDF2).
     Protection simple : sur un site statique, elle dissuade mais n'est
     pas une vraie sécurité.
   • Formulaire « Nous contacter » : envoi par FormSubmit (formsubmit.co),
     pièces jointes comprises (10 Mo au total).
   • Administration (rôle admin) : sauvegardes du dépôt GitHub
     (téléchargement d'un zip, points de sauvegarde, restauration).
     Les écritures sur GitHub demandent un jeton personnel, gardé
     seulement le temps de la session dans ce navigateur.
   ===================================================================== */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var CLE_SESSION = "kit-session", CLE_JETON = "kit-jeton-github";
  var EMAIL_COLLECTIF = "collectifmssbzh@gmail.com";
  var reglages = { depot: "", email: EMAIL_COLLECTIF };

  /* session : le temps de l'onglet, ou sur l'appareil si « Rester connecté » est coché */
  function lireSession() { try { return JSON.parse(sessionStorage.getItem(CLE_SESSION) || localStorage.getItem(CLE_SESSION) || "null"); } catch (e) { return null; } }
  function ecrireSession(s, garder) {
    try {
      sessionStorage.removeItem(CLE_SESSION); localStorage.removeItem(CLE_SESSION);
      if (s) (garder ? localStorage : sessionStorage).setItem(CLE_SESSION, JSON.stringify(s));
    } catch (e) {}
  }
  /* connexion obligatoire : le kit reste masqué tant que personne n'est connecté */
  function verrouiller() { document.body.classList.add("verrou"); ouvrirConnexion(null, true); }
  function appliquerRole() { if (window.KitRole) window.KitRole(role()); }
  function role() { var s = lireSession(); return s ? s.role : ""; }

  /* ---------- comptes ---------- */
  var comptes = null;
  function chargerComptes() {
    if (comptes) return Promise.resolve(comptes);
    return fetch("comptes.txt", { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (t) {
      var liste = t.split(/\r?\n/).filter(function (l) { return l.trim() && l.trim().charAt(0) !== "#"; }).map(function (l) {
        var p = l.split("|").map(function (x) { return x.trim(); });
        return { role: p[0], id: (p[1] || "").toLowerCase(), sel: p[2], iter: parseInt(p[3], 10) || 150000, emp: (p[4] || "").toLowerCase() };
      }).filter(function (c) { return c.id && c.sel && c.emp; });
      /* liste vide (fichier pas encore publié, réseau…) : on ne la garde pas, on réessaiera */
      if (liste.length) comptes = liste;
      return liste;
    });
  }
  function hex2buf(h) { var a = new Uint8Array(h.length / 2); for (var i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16); return a; }
  function buf2hex(b) { return Array.prototype.map.call(new Uint8Array(b), function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }
  function empreinte(id, mdp, sel, iter) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey("raw", enc.encode(id.toLowerCase() + ":" + mdp), "PBKDF2", false, ["deriveBits"]).then(function (k) {
      return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: hex2buf(sel), iterations: iter }, k, 256);
    }).then(buf2hex);
  }
  function verifier(id, mdp) {
    id = String(id || "").trim().toLowerCase(); mdp = String(mdp || "").replace(/^\s+|\s+$/g, "");
    return chargerComptes().then(function (cs) {
      if (!cs.length) throw new Error("comptes");
      var c = cs.filter(function (x) { return x.id === id; })[0];
      if (!c) return null;
      return empreinte(id, mdp, c.sel, c.iter).then(function (e) { return e === c.emp ? { role: c.role, id: c.id } : null; });
    });
  }

  /* ---------- barre de connexion (bas du menu) ---------- */
  function majBarre() {
    var me = $("lnkModeEmploi"); if (me) me.hidden = role() !== "admin";
    var box = $("compteBox"); if (!box) return;
    var s = lireSession();
    if (!s) { box.innerHTML = '<a href="#" id="lnkConnexion">🔒 Connexion</a>'; $("lnkConnexion").onclick = function (e) { e.preventDefault(); ouvrirConnexion(); }; }
    else {
      box.innerHTML = '<span class="compte-nom">👤 ' + esc({ admin: "Administrateur", mss: "Compte MSS", partenaire: "Compte partenaire" }[s.role] || s.role) + "</span>" +
        (s.role === "admin" ? ' · <a href="#/admin">⚙️ Administration</a>' : "") + ' · <a href="#" id="lnkDeconnexion">Déconnexion</a>';
      setTimeout(majNotif, 0);
      $("lnkDeconnexion").onclick = function (e) { e.preventDefault(); ecrireSession(null); toastMontre = false; document.querySelectorAll(".notif-toast").forEach(function (t) { t.remove(); }); try { sessionStorage.removeItem(CLE_JETON); } catch (x) {} if (location.hash === "#/admin") location.hash = "#/accueil"; appliquerRole(); majBarre(); majFormulaires(); verrouiller(); };
    }
  }
  function ouvrirConnexion(apres, obligatoire) {
    var m = $("loginModal"); m.hidden = false; $("loginMsg").textContent = ""; $("loginId").value = ""; $("loginMdp").value = ""; $("loginId").focus();
    m.classList.toggle("obligatoire", !!obligatoire); $("loginAnnuler").hidden = !!obligatoire;
    $("loginAnnuler").onclick = function () { if (!document.body.classList.contains("verrou")) m.hidden = true; };
    $("loginForm").onsubmit = function (e) {
      e.preventDefault(); $("loginMsg").textContent = "Vérification…";
      verifier($("loginId").value, $("loginMdp").value).then(function (c) {
        if (!c) { $("loginMsg").textContent = "Identifiant ou mot de passe incorrect."; return; }
        ecrireSession({ role: c.role, id: c.id }, $("loginGarder") && $("loginGarder").checked); m.hidden = true;
        document.body.classList.remove("verrou"); appliquerRole(); majBarre(); majFormulaires();
        if (apres) apres();
      }).catch(function (err) { $("loginMsg").textContent = err && err.message === "comptes" ? "La liste des comptes n'est pas encore disponible (site en cours de publication ?). Réessayez dans une minute." : "Connexion impossible dans ce navigateur."; });
    };
  }

  /* ---------- formulaire « Nous contacter » (FormSubmit) ---------- */
  var formsActifs = [];
  function majFormulaires() { formsActifs.forEach(function (f) { if (document.body.contains(f)) f._maj(); }); }
  function initForm(box, r) {
    var f = box.querySelector("#formContact"); if (!f) return;
    var dest = String((r && r.cfg && r.cfg.val("Email du formulaire")) || reglages.email).trim();
    var reservee = /^oui/i.test(String((r && r.cfg && r.cfg.val("Proposition réservée")) || "oui"));
    f.action = "https://formsubmit.co/" + dest; f.method = "POST"; f.enctype = "multipart/form-data";
    f.querySelectorAll(".fc-adresse").forEach(function (x) { x.textContent = dest; });
    var statut = f.querySelector(".fc-statut");
    if (/[?&]envoye=1/.test(location.hash)) { statut.className = "fc-statut ok"; statut.textContent = "✅ Merci, votre message a bien été envoyé au collectif."; }
    f._maj = function () {
      var connecte = !!role(), opt = f.querySelector('input[value="Proposition de modification d\'un outil"]'), lab = opt && opt.closest("label");
      if (lab) {
        var bloque = reservee && !connecte; opt.disabled = bloque; lab.classList.toggle("fc-bloque", bloque);
        var note = lab.querySelector(".fc-reserve"); if (note) note.hidden = !bloque;
        if (bloque && opt.checked) { f.querySelector("input[name=type]").checked = true; }
      }
      var t = (f.querySelector("input[name=type]:checked") || {}).value || "";
      f.querySelector(".fc-outil").hidden = !/^Proposition/.test(t);
    };
    f.querySelectorAll("input[name=type]").forEach(function (x) { x.addEventListener("change", f._maj); });
    f.querySelectorAll(".fc-lien-connexion").forEach(function (a) { a.onclick = function (e) { e.preventDefault(); ouvrirConnexion(function () { f._maj(); }); }; });
    formsActifs.push(f); f._maj();
    f.addEventListener("submit", function (e) {
      var t = (f.querySelector("input[name=type]:checked") || {}).value || "Contact";
      var manque = [];
      ["emetteur", "email", "objet", "message"].forEach(function (n) { if (!String(f.elements[n].value || "").trim()) manque.push(f.elements[n].getAttribute("data-nom") || n); });
      if (f.elements.email.value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.elements.email.value.trim())) manque.push("email valide");
      var total = 0; f.querySelectorAll("input[type=file]").forEach(function (i) { Array.prototype.forEach.call(i.files || [], function (fi) { total += fi.size; }); });
      if (total > 10 * 1024 * 1024) manque.push("pièces jointes de 10 Mo au total maximum");
      if (manque.length) { e.preventDefault(); statut.className = "fc-statut erreur"; statut.textContent = "À compléter : " + manque.join(", ") + "."; return; }
      e.preventDefault();
      f.elements._subject.value = "[Kit MSS] " + t + " – " + f.elements.objet.value.trim();
      /* page de retour minuscule sur le site : si l'iframe y arrive, FormSubmit a accepté le message */
      var base = location.href.split("#")[0].replace(/[^\/]*$/, "");
      f.elements._next.value = base + "merci.html";
      f.elements.compte.value = role() ? (role() === "admin" ? "Administrateur" : "Compte MSS") : "Visiteur";
      envoyer(f, dest, t, total, statut);
    });
  }

  /* ---------- envoi avec solution de secours ----------
     Le formulaire est envoyé à FormSubmit dans un cadre invisible. Si la page
     merci.html du site revient dans ce cadre, l'envoi a réussi. Sinon (panne
     du service, délai dépassé, formulaire pas encore activé), le visiteur
     reste sur la page et peut ouvrir sa messagerie avec le message prérempli. */
  function envoyer(f, dest, t, total, statut) {
    var bouton = f.querySelector(".fc-envoyer"), secours = f.querySelector(".fc-secours");
    if (secours) secours.remove();
    bouton.disabled = true;
    statut.className = "fc-statut"; statut.textContent = "⏳ Envoi en cours…";
    var nom = "fcCadre" + Date.now(), cadre = document.createElement("iframe");
    cadre.name = nom; cadre.className = "fc-cadre"; cadre.setAttribute("aria-hidden", "true"); cadre.tabIndex = -1;
    document.body.appendChild(cadre);
    var fini = false, delai, chargements = 0;
    function terminer(ok) {
      if (fini) return; fini = true; clearTimeout(delai); bouton.disabled = false;
      setTimeout(function () { cadre.remove(); }, 1000);
      if (ok) {
        statut.className = "fc-statut ok"; statut.textContent = "✅ Merci, votre message a bien été envoyé au collectif.";
        f.reset(); if (f._maj) f._maj();
      } else afficherSecours(f, dest, t, total, statut);
    }
    cadre.addEventListener("load", function () {
      chargements++;
      var adresse = "";
      try { adresse = cadre.contentWindow.location.href; } catch (x) { adresse = "autre-site"; }
      if (/merci\.html/.test(adresse)) terminer(true);
      else if (adresse !== "about:blank" && chargements > 0) {
        /* une page de FormSubmit (erreur, activation…) s'est affichée à la place de merci.html */
        setTimeout(function () { terminer(false); }, 6000);
      }
    });
    delai = setTimeout(function () { terminer(false); }, total > 2 * 1024 * 1024 ? 60000 : 25000);
    f.target = nom;
    HTMLFormElement.prototype.submit.call(f);
  }

  function texteMessage(f, t) {
    var v = function (n) { var e = f.elements[n]; return e ? String(e.value || "").trim() : ""; };
    var l = ["Type de demande : " + t, "Émetteur : " + v("emetteur"), "Email : " + v("email")];
    if (/^Proposition/.test(t)) l.push("Outil concerné : " + (v("outil_concerne") || "—"), "Type de modification : " + (v("type_modification") || "—"));
    l.push("", v("message"), "", "— Message envoyé depuis le Kit collectif MSS BZH");
    return l.join("\n");
  }
  function afficherSecours(f, dest, t, total, statut) {
    statut.className = "fc-statut erreur";
    statut.textContent = "⚠️ Le service d'envoi ne répond pas pour le moment : votre message n'est pas parti.";
    var sujet = f.elements._subject.value, corps = texteMessage(f, t);
    var noms = []; f.querySelectorAll("input[type=file]").forEach(function (i) { Array.prototype.forEach.call(i.files || [], function (fi) { noms.push(fi.name); }); });
    var box = document.createElement("div"); box.className = "fc-secours";
    box.innerHTML = "<p><b>Envoyez-le directement depuis votre messagerie</b> : le message est déjà rédigé, adressé à <b>" + esc(dest) + "</b>." +
      (noms.length ? " Pensez à y joindre vos fichiers : <b>" + noms.map(esc).join(", ") + "</b>." : "") + "</p>" +
      '<div class="fc-actions"><a class="fc-envoyer" href="mailto:' + esc(dest) + "?subject=" + encodeURIComponent(sujet) + "&body=" + encodeURIComponent(corps) + '">✉️ Ouvrir ma messagerie</a>' +
      '<button type="button" class="fc-copier">📋 Copier le message</button></div>' +
      '<p class="fc-aide">Messagerie en ligne (Gmail, Outlook…) : cliquez sur « Copier le message », puis collez-le dans un nouveau courriel à cette adresse. Vous pouvez aussi réessayer « Envoyer au collectif » dans quelques minutes.</p>';
    statut.parentNode.insertBefore(box, statut.nextSibling);
    box.querySelector(".fc-copier").onclick = function () {
      var texte = "À : " + dest + "\nObjet : " + sujet + "\n\n" + corps;
      var ok = function () { box.querySelector(".fc-copier").textContent = "✅ Message copié"; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texte).then(ok, function () { copieSecours(texte); ok(); });
      else { copieSecours(texte); ok(); }
    };
  }
  function copieSecours(t) { var ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch (x) {} ta.remove(); }

  /* ---------- GitHub ---------- */
  function jeton() { try { return sessionStorage.getItem(CLE_JETON) || ""; } catch (e) { return ""; } }
  function gh(chemin, opts) {
    opts = opts || {};
    var h = { "Accept": "application/vnd.github+json" };
    if (jeton()) h.Authorization = "Bearer " + jeton();
    if (opts.body) h["Content-Type"] = "application/json";
    return fetch("https://api.github.com/repos/" + reglages.depot + chemin, { method: opts.method || "GET", headers: h, body: opts.body ? JSON.stringify(opts.body) : undefined, cache: "no-store" })
      .then(function (r) {
        return r.text().then(function (t) {
          var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
          if (!r.ok) { var err = new Error((j && j.message) || ("Erreur GitHub " + r.status)); err.status = r.status; throw err; }
          return j;
        });
      });
  }
  var infoDepot = null;
  function depot() { return infoDepot ? Promise.resolve(infoDepot) : gh("").then(function (d) { infoDepot = d; return d; }); }
  function tete() { return depot().then(function (d) { return gh("/git/ref/heads/" + d.default_branch).then(function (r) { return { branche: d.default_branch, sha: r.object.sha }; }); }); }
  function arbre(commitSha) { return gh("/git/commits/" + commitSha).then(function (c) { return gh("/git/trees/" + c.tree.sha + "?recursive=1").then(function (t) { return { commit: c, tree: t }; }); }); }
  function nouveauCommit(arbreSha, message) {
    return tete().then(function (h) {
      return gh("/git/commits", { method: "POST", body: { message: message, tree: arbreSha, parents: [h.sha] } }).then(function (c) {
        return gh("/git/refs/heads/" + h.branche, { method: "PATCH", body: { sha: c.sha } }).then(function () { return c; });
      });
    });
  }

  /* lecture d'un fichier texte du dépôt (null s'il n'existe pas) */
  function lireFichierDepot(chemin) {
    var h = { "Accept": "application/vnd.github.raw" }; if (jeton()) h.Authorization = "Bearer " + jeton();
    return fetch("https://api.github.com/repos/" + reglages.depot + "/contents/" + chemin.split("/").map(encodeURIComponent).join("/") + "?t=" + Date.now(), { headers: h, cache: "no-store" })
      .then(function (r) { if (r.status === 404) return null; if (!r.ok) throw new Error("Erreur GitHub " + r.status); return r.text(); });
  }
  /* enregistre plusieurs fichiers en un seul envoi GitHub ; une valeur null supprime le fichier */
  function commitFichiers(fichiers, message) {
    return tete().then(function (h) {
      return gh("/git/commits/" + h.sha).then(function (c) {
        var chemins = Object.keys(fichiers);
        return Promise.all(chemins.map(function (ch) {
          if (fichiers[ch] === null) return Promise.resolve({ path: ch, mode: "100644", type: "blob", sha: null });
          return gh("/git/blobs", { method: "POST", body: { content: b64(new TextEncoder().encode(fichiers[ch])), encoding: "base64" } })
            .then(function (bl) { return { path: ch, mode: "100644", type: "blob", sha: bl.sha }; });
        })).then(function (entrees) {
          return gh("/git/trees", { method: "POST", body: { base_tree: c.tree.sha, tree: entrees } });
        }).then(function (t) {
          return gh("/git/commits", { method: "POST", body: { message: message, tree: t.sha, parents: [h.sha] } });
        }).then(function (nc) { return gh("/git/refs/heads/" + h.branche, { method: "PATCH", body: { sha: nc.sha } }); });
      });
    });
  }

  /* ---------- zip (écriture sans compression, lecture stockée ou deflate) ---------- */
  var TABLE = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u) { var c = 0xffffffff; for (var i = 0; i < u.length; i++) c = TABLE[(c ^ u[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function creerZip(fichiers) {
    var enc = new TextEncoder(), parts = [], central = [], offset = 0, d = new Date();
    var dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff, dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff;
    fichiers.forEach(function (f) {
      var nom = enc.encode(f.chemin), data = f.donnees, crc = crc32(data);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
      h.setUint16(26, nom.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), nom, data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, dt, true); c.setUint16(14, dd, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
      c.setUint16(28, nom.length, true); c.setUint32(38, f.executable ? (0o100755 << 16) >>> 0 : (0o100644 << 16) >>> 0, true); c.setUint16(4, 0x0314, true); c.setUint32(42, offset, true);
      central.push(new Uint8Array(c.buffer), nom);
      offset += 30 + nom.length + data.length;
    });
    var taille = central.reduce(function (s, x) { return s + x.length; }, 0);
    var fin = new DataView(new ArrayBuffer(22));
    fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, fichiers.length, true); fin.setUint16(10, fichiers.length, true); fin.setUint32(12, taille, true); fin.setUint32(16, offset, true);
    return new Blob(parts.concat(central, [new Uint8Array(fin.buffer)]), { type: "application/zip" });
  }
  function lireZip(buf) {
    var v = new DataView(buf), u = new Uint8Array(buf), dec = new TextDecoder(), i = buf.byteLength - 22;
    while (i >= 0 && v.getUint32(i, true) !== 0x06054b50) i--;
    if (i < 0) return Promise.reject(new Error("Ce fichier n'est pas un zip valide."));
    var n = v.getUint16(i + 10, true), p = v.getUint32(i + 16, true), entrees = [];
    for (var k = 0; k < n; k++) {
      var methode = v.getUint16(p + 10, true), tc = v.getUint32(p + 20, true), ln = v.getUint16(p + 28, true), le = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true);
      var attr = v.getUint32(p + 38, true), off = v.getUint32(p + 42, true), nom = dec.decode(u.subarray(p + 46, p + 46 + ln));
      entrees.push({ nom: nom, methode: methode, tc: tc, off: off, exe: ((attr >>> 16) & 0o111) !== 0 });
      p += 46 + ln + le + lc;
    }
    return Promise.all(entrees.filter(function (e) { return !/\/$/.test(e.nom); }).map(function (e) {
      var deb = e.off + 30 + v.getUint16(e.off + 26, true) + v.getUint16(e.off + 28, true), brut = u.slice(deb, deb + e.tc);
      if (e.methode === 0) return Promise.resolve({ chemin: e.nom, donnees: brut, executable: e.exe });
      if (e.methode !== 8) return Promise.reject(new Error("Compression non prise en charge pour " + e.nom));
      if (typeof DecompressionStream === "undefined") return Promise.reject(new Error("Navigateur trop ancien pour lire ce zip compressé."));
      return new Response(new Blob([brut]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer().then(function (b) { return { chemin: e.nom, donnees: new Uint8Array(b), executable: e.exe }; });
    }));
  }
  function blobSha(data) {
    var tete = new TextEncoder().encode("blob " + data.length + "\0"), tout = new Uint8Array(tete.length + data.length);
    tout.set(tete); tout.set(data, tete.length);
    return crypto.subtle.digest("SHA-1", tout).then(buf2hex);
  }
  function b64(u) { var s = "", pas = 0x8000; for (var i = 0; i < u.length; i += pas) s += String.fromCharCode.apply(null, u.subarray(i, i + pas)); return btoa(s); }
  function parLots(liste, n, fn, prog) {
    var i = 0, fait = 0, res = new Array(liste.length);
    return new Promise(function (ok, ko) {
      var actifs = 0, fini = false;
      function suite() {
        if (fini) return;
        if (fait === liste.length) { fini = true; ok(res); return; }
        while (actifs < n && i < liste.length) {
          (function (k) {
            actifs++;
            fn(liste[k], k).then(function (r) { res[k] = r; actifs--; fait++; if (prog) prog(fait, liste.length); suite(); }, function (e) { fini = true; ko(e); });
          })(i++);
        }
      }
      suite();
    });
  }

  /* ---------- page Administration ---------- */
  function journal(t, type) { var j = $("admJournal"); if (!j) return; var p = document.createElement("div"); p.className = "adm-ligne " + (type || ""); p.textContent = new Date().toLocaleTimeString("fr-FR") + " — " + t; j.prepend(p); }
  function occupe(on) { document.querySelectorAll("#viewAdmin button").forEach(function (b) { b.disabled = on; }); }

  function afficher() {
    var v = $("viewAdmin");
    if (role() !== "admin") {
      v.innerHTML = '<div class="adm-carte"><h2>🔒 Administration</h2><p>Cette page est réservée à l\'administrateur du collectif.</p><button class="btn-primaire" id="admCnx">Se connecter</button></div>';
      $("admCnx").onclick = function () { ouvrirConnexion(afficher); };
      return;
    }
    v.innerHTML =
      '<div class="adm-onglets" role="tablist"><button type="button" class="adm-onglet actif" data-onglet="admSauv" role="tab">💾 Sauvegardes et comptes</button><button type="button" class="adm-onglet" data-onglet="admNotif" role="tab">🔔 Notifications</button><button type="button" class="adm-onglet" data-onglet="admValid" role="tab">✅ Validations</button><button type="button" class="adm-onglet" data-onglet="admStats" role="tab">📊 Statistiques</button><a class="adm-onglet" href="mode-emploi.html" target="_blank">📘 Mode d\'emploi</a></div>' +
      '<div id="admStats" class="adm-panneau" hidden></div><div id="admValid" class="adm-panneau" hidden></div><div id="admNotif" class="adm-panneau" hidden></div><div id="admSauv" class="adm-panneau">' +
      '<div class="adm-carte"><h2>🔑 Accès GitHub</h2>' +
      '<p>Le site est stocké sur GitHub, dépôt <b>' + esc(reglages.depot || "non configuré") + '</b>. Télécharger une sauvegarde ne demande rien. Pour <b>créer un point de sauvegarde, restaurer ou changer un mot de passe</b>, collez un jeton GitHub personnel (droit « Contents : Read and write » sur ce dépôt). Il reste dans ce navigateur jusqu\'à la déconnexion ou la fermeture de l\'onglet.</p>' +
      '<div class="adm-ligne-form"><input type="password" id="admJeton" placeholder="Jeton GitHub (github_pat_…)" autocomplete="off"><button id="admJetonOk" class="btn-primaire">Enregistrer</button><button id="admJetonSuppr" class="btn-ghost">Effacer</button></div>' +
      '<p class="adm-etat" id="admJetonEtat"></p>' +
      '<details class="adm-aide"><summary>Comment créer ce jeton ?</summary><ol><li>Sur GitHub, connecté avec le compte propriétaire du dépôt : photo de profil › <b>Settings</b> › <b>Developer settings</b> › <b>Personal access tokens</b> › <b>Fine-grained tokens</b> › <b>Generate new token</b>.</li><li>Nom : « Kit MSS sauvegarde » ; durée : 90 jours par exemple.</li><li>Repository access : <b>Only select repositories</b> › ' + esc(reglages.depot.split("/")[1] || "kit-mss") + '.</li><li>Permissions › Repository permissions › <b>Contents : Read and write</b>.</li><li>Generate token, copiez la valeur (elle n\'est affichée qu\'une fois) et collez-la ci-dessus.</li></ol></details></div>' +

      '<div class="adm-carte"><h2>💾 Sauvegarder</h2>' +
      '<p><b>Télécharger une sauvegarde</b> : un fichier zip avec tout le contenu actuel du site, à garder sur votre ordinateur.</p>' +
      '<p><b>Créer un point de sauvegarde</b> : enregistre l\'état actuel sur GitHub sous un nom daté, pour pouvoir y revenir plus tard.</p>' +
      '<div class="adm-ligne-form"><button id="admZip" class="btn-primaire">⬇️ Télécharger une sauvegarde (zip)</button><input type="text" id="admNomPoint" placeholder="Note (facultatif), ex. avant mise à jour"><button id="admPoint" class="btn-primaire">📌 Créer un point de sauvegarde</button></div>' +
      '<div class="adm-prog" id="admProg" hidden><div></div></div></div>' +

      '<div class="adm-carte"><h2>♻️ Restaurer</h2>' +
      '<p>Restaurer remplace tout le contenu du site par celui de la sauvegarde choisie. L\'état actuel n\'est pas perdu : il reste dans l\'historique et peut être restauré à son tour. Le site en ligne est mis à jour une à deux minutes après.</p>' +
      '<h3>Points de sauvegarde</h3><div id="admPoints" class="adm-liste">Chargement…</div>' +
      '<h3>Dernières modifications (historique automatique)</h3><div id="admHisto" class="adm-liste">Chargement…</div>' +
      '<h3>Depuis un fichier zip</h3><div class="adm-ligne-form"><input type="file" id="admFichierZip" accept=".zip,application/zip"><button id="admRestZip" class="btn-danger">♻️ Restaurer ce zip</button></div></div>' +

      '<div class="adm-carte"><h2>👥 Comptes</h2><p>Changer le mot de passe d\'un compte (la modification est enregistrée dans <code>comptes.txt</code> sur GitHub).</p>' +
      '<div class="adm-ligne-form"><select id="admCompte"></select><input type="password" id="admMdp1" placeholder="Nouveau mot de passe" autocomplete="new-password"><input type="password" id="admMdp2" placeholder="Confirmer" autocomplete="new-password"><button id="admMdpOk" class="btn-primaire">Enregistrer</button></div></div>' +

      '<div class="adm-carte"><h2>📝 Journal</h2><div id="admJournal" class="adm-journal"></div></div></div>';
    v.querySelectorAll(".adm-onglet[data-onglet]").forEach(function (b) {
      b.onclick = function () {
        v.querySelectorAll(".adm-onglet[data-onglet]").forEach(function (x) { x.classList.toggle("actif", x === b); });
        v.querySelectorAll(".adm-panneau").forEach(function (p) { p.hidden = p.id !== b.getAttribute("data-onglet"); });
        if (b.getAttribute("data-onglet") === "admStats") afficherStats();
        if (b.getAttribute("data-onglet") === "admValid") afficherValidations();
        if (b.getAttribute("data-onglet") === "admNotif") afficherNotifications();
      };
    });
    oeilMotsDePasse(v);
    majNotif();
    if (/notifications/.test(location.hash) || notifications().length) { var on = v.querySelector('[data-onglet="admNotif"]'); if (on) on.click(); }

    var majJeton = function () { $("admJetonEtat").textContent = jeton() ? "✅ Jeton enregistré pour cette session." : "Aucun jeton : seules la consultation et le téléchargement sont possibles."; };
    majJeton();
    $("admJetonOk").onclick = function () {
      var t = $("admJeton").value.trim(); if (!t) return;
      try { sessionStorage.setItem(CLE_JETON, t); } catch (e) {}
      $("admJeton").value = ""; $("admJetonEtat").textContent = "Vérification du jeton…";
      gh("").then(function (d) {
        if (!d.permissions || !d.permissions.push) { $("admJetonEtat").textContent = "⚠️ Jeton reconnu mais sans droit d'écriture sur ce dépôt."; return; }
        majJeton(); journal("Jeton GitHub vérifié (droit d'écriture).", "ok");
      }).catch(function (e) { try { sessionStorage.removeItem(CLE_JETON); } catch (x) {} $("admJetonEtat").textContent = "❌ Jeton refusé par GitHub : " + e.message; });
    };
    $("admJetonSuppr").onclick = function () { try { sessionStorage.removeItem(CLE_JETON); } catch (e) {} majJeton(); };
    $("admZip").onclick = telechargerSauvegarde;
    $("admPoint").onclick = creerPoint;
    $("admRestZip").onclick = restaurerZip;
    $("admMdpOk").onclick = changerMdp;
    chargerComptes().then(function (cs) { $("admCompte").innerHTML = cs.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.role + " – " + c.id) + "</option>"; }).join(""); });
    listerSauvegardes();
  }

  function exigerJeton() { if (jeton()) return true; journal("Collez d'abord un jeton GitHub (carte « Accès GitHub »).", "erreur"); alert("Cette action demande un jeton GitHub : voir la carte « Accès GitHub » en haut de la page."); return false; }
  function progression(f, t) { var p = $("admProg"); if (!p) return; p.hidden = false; p.firstChild.style.width = Math.round(100 * f / t) + "%"; p.setAttribute("data-txt", f + " / " + t); }
  function finProgression() { var p = $("admProg"); if (p) setTimeout(function () { p.hidden = true; }, 800); }
  function dateFr(s) { var d = new Date(s); return d.toLocaleDateString("fr-FR") + " " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }); }

  function listerSauvegardes() {
    if (!reglages.depot) { $("admPoints").textContent = "Dépôt GitHub non configuré (ligne « Dépôt GitHub » de menu.txt)."; $("admHisto").textContent = ""; return; }
    gh("/git/matching-refs/tags/sauvegarde-").then(function (tags) {
      if (!tags.length) { $("admPoints").innerHTML = '<p class="adm-vide">Aucun point de sauvegarde pour l\'instant.</p>'; return; }
      return Promise.all(tags.slice(-30).reverse().map(function (t) {
        return gh("/git/commits/" + t.object.sha).then(function (c) { return { nom: t.ref.replace("refs/tags/", ""), sha: t.object.sha, date: c.committer.date, msg: c.message }; }).catch(function () { return { nom: t.ref.replace("refs/tags/", ""), sha: t.object.sha, date: "", msg: "" }; });
      })).then(function (pts) {
        $("admPoints").innerHTML = pts.map(function (p) {
          var note = (p.nom.match(/^sauvegarde-\d{4}-\d{2}-\d{2}-\d{4}-?(.*)$/) || [])[1] || "";
          return '<div class="adm-item"><span><b>' + (p.date ? dateFr(p.date) : esc(p.nom)) + "</b>" + (note ? " — " + esc(note.replace(/-/g, " ")) : "") + '</span><button class="btn-ghost" data-restaurer="' + p.sha + '" data-lib="le point de sauvegarde du ' + esc(p.date ? dateFr(p.date) : p.nom) + '">Restaurer</button></div>';
        }).join("");
        brancherRestaurer($("admPoints"));
      });
    }).catch(function (e) { $("admPoints").textContent = "Impossible de lire les points de sauvegarde : " + e.message; });
    gh("/commits?per_page=20").then(function (cs) {
      $("admHisto").innerHTML = cs.map(function (c, i) {
        return '<div class="adm-item"><span><b>' + dateFr(c.commit.committer.date) + "</b> — " + esc(c.commit.message.split("\n")[0]) + (i === 0 ? ' <em class="adm-actuel">version actuelle</em>' : "") + "</span>" +
          (i === 0 ? "" : '<button class="btn-ghost" data-restaurer="' + c.sha + '" data-lib="la version du ' + dateFr(c.commit.committer.date) + '">Restaurer</button>') + "</div>";
      }).join("");
      brancherRestaurer($("admHisto"));
    }).catch(function (e) { $("admHisto").textContent = "Impossible de lire l'historique : " + e.message; });
  }
  function brancherRestaurer(box) {
    box.querySelectorAll("[data-restaurer]").forEach(function (b) {
      b.onclick = function () {
        if (!exigerJeton()) return;
        var sha = b.getAttribute("data-restaurer"), lib = b.getAttribute("data-lib");
        if (!confirm("Restaurer " + lib + " ?\n\nTout le contenu du site sera remplacé par cette version. L'état actuel restera dans l'historique.")) return;
        occupe(true); journal("Restauration en cours : " + lib + "…");
        gh("/git/commits/" + sha).then(function (c) { return nouveauCommit(c.tree.sha, "Restauration : " + lib + " (Administration du kit)"); })
          .then(function () { journal("✅ Restauration terminée (" + lib + "). Le site en ligne sera à jour dans une à deux minutes.", "ok"); listerSauvegardes(); })
          .catch(function (e) { journal("❌ Restauration impossible : " + e.message, "erreur"); })
          .then(function () { occupe(false); });
      };
    });
  }

  function telechargerSauvegarde() {
    if (!reglages.depot) { journal("Dépôt GitHub non configuré.", "erreur"); return; }
    occupe(true); journal("Préparation de la sauvegarde…");
    tete().then(function (h) { return arbre(h.sha); }).then(function (a) {
      if (a.tree.truncated) throw new Error("le dépôt est trop grand pour être listé en une fois");
      var fics = a.tree.tree.filter(function (x) { return x.type === "blob"; });
      return parLots(fics, 6, function (x) {
        var url = "https://raw.githubusercontent.com/" + reglages.depot + "/" + a.commit.sha + "/" + x.path.split("/").map(encodeURIComponent).join("/");
        return fetch(url).then(function (r) { if (!r.ok) throw new Error("fichier illisible : " + x.path); return r.arrayBuffer(); })
          .then(function (b) { return { chemin: x.path, donnees: new Uint8Array(b), executable: x.mode === "100755" }; });
      }, progression);
    }).then(function (fichiers) {
      var d = new Date(), nom = "kit-mss-sauvegarde-" + d.toISOString().slice(0, 10) + "-" + ("0" + d.getHours()).slice(-2) + ("0" + d.getMinutes()).slice(-2) + ".zip";
      var a = document.createElement("a"); a.href = URL.createObjectURL(creerZip(fichiers)); a.download = nom; document.body.appendChild(a); a.click(); a.remove();
      journal("✅ Sauvegarde téléchargée : " + nom + " (" + fichiers.length + " fichiers).", "ok");
    }).catch(function (e) { journal("❌ Sauvegarde impossible : " + e.message, "erreur"); })
      .then(function () { occupe(false); finProgression(); });
  }

  function creerPoint() {
    if (!exigerJeton()) return;
    var d = new Date(), p2 = function (n) { return ("0" + n).slice(-2); };
    var note = $("admNomPoint").value.trim().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    var nom = "sauvegarde-" + d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()) + "-" + p2(d.getHours()) + p2(d.getMinutes()) + (note ? "-" + note : "");
    occupe(true);
    tete().then(function (h) { return gh("/git/refs", { method: "POST", body: { ref: "refs/tags/" + nom, sha: h.sha } }); })
      .then(function () { journal("✅ Point de sauvegarde créé : " + nom, "ok"); $("admNomPoint").value = ""; listerSauvegardes(); })
      .catch(function (e) { journal("❌ Point de sauvegarde impossible : " + e.message, "erreur"); })
      .then(function () { occupe(false); });
  }

  function restaurerZip() {
    if (!exigerJeton()) return;
    var f = $("admFichierZip").files[0]; if (!f) { journal("Choisissez d'abord un fichier zip.", "erreur"); return; }
    if (!confirm("Restaurer le contenu de « " + f.name + " » ?\n\nTout le site sera remplacé par le contenu de ce zip. L'état actuel restera dans l'historique.")) return;
    occupe(true); journal("Lecture de " + f.name + "…");
    var actuel;
    f.arrayBuffer().then(lireZip).then(function (fics) {
      fics = fics.filter(function (x) { return !/(^|\/)(\.git|__MACOSX)(\/|$)|(^|\/)\.DS_Store$/.test(x.chemin); });
      /* un zip téléchargé depuis GitHub contient un dossier racine (kit-mss-main/…) : on le retire */
      var racines = {}; fics.forEach(function (x) { racines[x.chemin.split("/")[0]] = 1; });
      var r = Object.keys(racines);
      if (r.length === 1 && fics.every(function (x) { return x.chemin.indexOf("/") > 0; })) fics.forEach(function (x) { x.chemin = x.chemin.slice(r[0].length + 1); });
      if (!fics.some(function (x) { return x.chemin === "index.html"; }) || !fics.some(function (x) { return x.chemin === "menu.txt"; })) throw new Error("ce zip ne ressemble pas à une sauvegarde du kit (index.html ou menu.txt absent)");
      journal(fics.length + " fichiers trouvés. Comparaison avec le site actuel…");
      return tete().then(function (h) { return arbre(h.sha); }).then(function (a) {
        actuel = {}; a.tree.tree.forEach(function (x) { if (x.type === "blob") actuel[x.path] = x.sha; });
        return parLots(fics, 8, function (x) { return blobSha(x.donnees).then(function (s) { x.sha = s; return x; }); });
      });
    }).then(function (fics) {
      var aEnvoyer = fics.filter(function (x) { return actuel[x.chemin] !== x.sha; });
      journal(aEnvoyer.length + " fichier(s) à envoyer sur GitHub.");
      return parLots(aEnvoyer, 4, function (x) {
        return gh("/git/blobs", { method: "POST", body: { content: b64(x.donnees), encoding: "base64" } }).then(function (b) { x.sha = b.sha; });
      }, progression).then(function () {
        var entrees = fics.map(function (x) { return { path: x.chemin, mode: x.executable || /\.command$/.test(x.chemin) ? "100755" : "100644", type: "blob", sha: x.sha }; });
        return gh("/git/trees", { method: "POST", body: { tree: entrees } });
      });
    }).then(function (t) { return nouveauCommit(t.sha, "Restauration depuis le fichier " + f.name + " (Administration du kit)"); })
      .then(function () { journal("✅ Sauvegarde « " + f.name + " » restaurée. Le site en ligne sera à jour dans une à deux minutes.", "ok"); $("admFichierZip").value = ""; listerSauvegardes(); })
      .catch(function (e) { journal("❌ Restauration impossible : " + e.message, "erreur"); })
      .then(function () { occupe(false); finProgression(); });
  }

  function changerMdp() {
    if (!exigerJeton()) return;
    var id = $("admCompte").value, m1 = $("admMdp1").value, m2 = $("admMdp2").value;
    if (m1.length < 10) { journal("Le mot de passe doit faire au moins 10 caractères.", "erreur"); return; }
    if (m1 !== m2) { journal("Les deux mots de passe ne sont pas identiques.", "erreur"); return; }
    var sel = buf2hex(crypto.getRandomValues(new Uint8Array(16)));
    occupe(true);
    Promise.all([empreinte(id, m1, sel, 150000), gh("/contents/comptes.txt")]).then(function (r) {
      var texte = new TextDecoder().decode(Uint8Array.from(atob(r[1].content.replace(/\n/g, "")), function (c) { return c.charCodeAt(0); }));
      var lignes = texte.split("\n").map(function (l) {
        var p = l.split("|").map(function (x) { return x.trim(); });
        return p.length >= 5 && p[1].toLowerCase() === id ? p[0] + " | " + p[1] + " | " + sel + " | 150000 | " + r[0] : l;
      });
      var nouveau = new TextEncoder().encode(lignes.join("\n"));
      return gh("/contents/comptes.txt", { method: "PUT", body: { message: "Changement du mot de passe du compte " + id + " (Administration du kit)", content: b64(nouveau), sha: r[1].sha } });
    }).then(function () { comptes = null; $("admMdp1").value = $("admMdp2").value = ""; journal("✅ Mot de passe du compte « " + id + " » changé. Actif dans une à deux minutes.", "ok"); })
      .catch(function (e) { journal("❌ Changement impossible : " + e.message, "erreur"); })
      .then(function () { occupe(false); });
  }

  /* ---------- afficher / masquer les mots de passe ---------- */
  function oeilMotsDePasse(racine) {
    racine.querySelectorAll('input[type=password]:not([data-oeil])').forEach(function (inp) {
      inp.setAttribute("data-oeil", "1");
      var w = document.createElement("span"); w.className = "mdp-champ";
      inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
      var b = document.createElement("button"); b.type = "button"; b.className = "mdp-oeil"; b.textContent = "👁"; b.title = "Afficher le mot de passe"; b.setAttribute("aria-label", "Afficher le mot de passe");
      b.onclick = function () {
        var voir = inp.type === "password"; inp.type = voir ? "text" : "password";
        b.textContent = voir ? "🙈" : "👁"; b.title = voir ? "Masquer le mot de passe" : "Afficher le mot de passe"; b.setAttribute("aria-label", b.title); inp.focus();
      };
      w.appendChild(b);
    });
  }

  /* ---------- date de la dernière mise à jour (dernier dépôt sur GitHub) ---------- */
  function derniereMaj() {
    var box = $("derniereMaj"); if (!box) return;
    var ecrire = function (d) { if (!d || isNaN(d)) return; box.textContent = "Mise à jour le " + d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) + " à " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }); box.hidden = false; };
    var cle = "kit-derniere-maj", c = null;
    try { c = JSON.parse(sessionStorage.getItem(cle) || "null"); } catch (e) {}
    if (c && Date.now() - c.lu < 10 * 60 * 1000) { ecrire(new Date(c.date)); return; }
    var secours = function () { return fetch("menu.txt", { method: "HEAD", cache: "no-store" }).then(function (r) { var lm = r.headers.get("Last-Modified"); if (lm) ecrire(new Date(lm)); }).catch(function () {}); };
    if (!reglages.depot) { secours(); return; }
    fetch("https://api.github.com/repos/" + reglages.depot + "/commits?per_page=1", { headers: { Accept: "application/vnd.github+json" } })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (j) { var d = j && j[0] && j[0].commit && j[0].commit.committer.date; if (!d) throw 0; try { sessionStorage.setItem(cle, JSON.stringify({ date: d, lu: Date.now() })); } catch (e) {} ecrire(new Date(d)); })
      .catch(secours);
  }

  /* ---------- statistiques de fréquentation (GoatCounter, sans cookie) ---------- */
  function cheminPage() { return location.pathname + (location.hash || "#/accueil").split("?")[0]; }
  function compterVisites() {
    if (!reglages.goat || location.protocol === "file:" || /^(localhost|127\.)/.test(location.hostname)) return;
    window.goatcounter = { no_onload: true };
    var envoyer = function () {
      if (role() === "admin" || /#\/admin/.test(location.hash)) return;   /* les passages de l'administrateur ne sont pas comptés */
      if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: cheminPage(), title: document.title.replace(/ – .*$/, "") });
    };
    var sc = document.createElement("script"); sc.async = true; sc.src = "https://gc.zgo.at/count.js";
    sc.setAttribute("data-goatcounter", "https://" + reglages.goat + ".goatcounter.com/count");
    sc.onload = function () { setTimeout(envoyer, 300); };
    document.head.appendChild(sc);
    window.addEventListener("hashchange", function () { setTimeout(envoyer, 300); });
  }
  var CLE_GOAT = "kit-cle-goatcounter";
  function cleGoat() { try { return sessionStorage.getItem(CLE_GOAT) || ""; } catch (e) { return ""; } }
  function goat(chemin, params) {
    var q = Object.keys(params || {}).map(function (k) { return k + "=" + encodeURIComponent(params[k]); }).join("&");
    return fetch("https://" + reglages.goat + ".goatcounter.com/api/v0" + chemin + (q ? "?" + q : ""), { headers: { Authorization: "Bearer " + cleGoat(), "Content-Type": "application/json" } })
      .then(function (r) { return r.text().then(function (t) { var j = null; try { j = JSON.parse(t); } catch (e) {} if (!r.ok) { var err = new Error((j && (j.error || (j.errors && JSON.stringify(j.errors)))) || ("Erreur " + r.status)); err.status = r.status; throw err; } return j; }); });
  }
  function isoHeure(d) { var x = new Date(d); x.setMinutes(0, 0, 0); return x.toISOString().replace(/\.\d{3}Z$/, "Z"); }
  var periodeStats = "30";
  function afficherStats() {
    var p = $("admStats"); if (!p) return;
    if (!reglages.goat) {
      p.innerHTML = '<div class="adm-carte"><h2>📊 Statistiques de fréquentation</h2><p>Les statistiques ne sont pas encore activées. Elles utilisent <b>GoatCounter</b>, un service gratuit pour les associations, sans cookie et sans bandeau de consentement.</p><ol class="adm-etapes"><li>Créez un compte sur <a href="https://www.goatcounter.com/signup" target="_blank" rel="noopener">goatcounter.com</a> avec l\'adresse du collectif. Choisissez un code de site, par exemple <b>kitmss</b> (le tableau de bord sera https://kitmss.goatcounter.com).</li><li>Dans <code>menu.txt</code>, complétez la ligne <code>Statistiques GoatCounter :</code> avec ce code, puis publiez le fichier sur GitHub. Le comptage commence aussitôt.</li><li>Pour voir les chiffres ici : sur GoatCounter, menu de votre compte › <b>API</b> › créez une clé avec le droit « Read statistics », puis collez-la dans cet onglet.</li></ol></div>';
      return;
    }
    var tableau = "https://" + reglages.goat + ".goatcounter.com";
    p.innerHTML =
      '<div class="adm-carte"><h2>📊 Statistiques de fréquentation</h2>' +
      '<p>Pages vues comptées par GoatCounter (sans cookie ; les passages de l\'administrateur ne sont pas comptés). Tableau de bord complet : <a href="' + tableau + '" target="_blank" rel="noopener">' + esc(tableau.replace("https://", "")) + "</a>.</p>" +
      '<div class="adm-ligne-form"><input type="password" id="admCleGoat" placeholder="Clé API GoatCounter (lecture des statistiques)" autocomplete="off"><button id="admCleGoatOk" class="btn-primaire">Enregistrer</button></div>' +
      '<div class="adm-ligne-form adm-periodes">' + [["7", "7 jours"], ["30", "30 jours"], ["90", "3 mois"], ["365", "12 mois"]].map(function (x) { return '<button type="button" class="btn-ghost' + (x[0] === periodeStats ? " actif" : "") + '" data-periode="' + x[0] + '">' + x[1] + "</button>"; }).join("") + '<button type="button" class="btn-ghost" id="admStatsCsv">⬇️ Export CSV</button></div>' +
      '<p class="adm-etat" id="admStatsEtat"></p></div><div id="admStatsCorps"></div>';
    oeilMotsDePasse(p);
    $("admCleGoatOk").onclick = function () { var t = $("admCleGoat").value.trim(); if (!t) return; try { sessionStorage.setItem(CLE_GOAT, t); } catch (e) {} $("admCleGoat").value = ""; chargerStats(); };
    p.querySelectorAll("[data-periode]").forEach(function (b) { b.onclick = function () { periodeStats = b.getAttribute("data-periode"); p.querySelectorAll("[data-periode]").forEach(function (x) { x.classList.toggle("actif", x === b); }); chargerStats(); }; });
    $("admStatsCsv").onclick = exporterStats;
    chargerStats();
  }
  var dernieresStats = null;
  function chargerStats() {
    var etat = $("admStatsEtat"), corps = $("admStatsCorps"); if (!etat) return;
    if (!cleGoat()) { etat.textContent = "Collez la clé API GoatCounter pour afficher les chiffres ici (ou ouvrez le tableau de bord complet ci-dessus)."; corps.innerHTML = ""; return; }
    etat.textContent = "⏳ Chargement des statistiques…";
    var jours = parseInt(periodeStats, 10), fin = new Date(Date.now() + 3600 * 1000), debut = new Date(Date.now() - jours * 86400 * 1000);
    var prm = { start: isoHeure(debut), end: isoHeure(fin) };
    var groupe = jours > 120 ? "week" : "day";
    var autres = ["toprefs", "browsers", "systems", "sizes", "locations"];
    Promise.all([
      goat("/stats/total", prm),
      goat("/stats/hits", Object.assign({ limit: 100, group: groupe }, prm))
    ].concat(autres.map(function (k) { return goat("/stats/" + k, Object.assign({ limit: 10 }, prm)).catch(function () { return { stats: [] }; }); })))
      .then(function (r) {
        var total = r[0] || {}, hits = (r[1] && r[1].hits) || [];
        dernieresStats = { hits: hits, debut: debut, fin: fin };
        var serie = (total.stats || []).map(function (s) { return { jour: s.day, n: s.daily != null ? s.daily : (s.hourly || []).reduce(function (a, b) { return a + b; }, 0) }; });
        var totalVues = total.total != null ? total.total : hits.reduce(function (a, h) { return a + (h.count || 0); }, 0);
        var moy = serie.length ? Math.round(totalVues / serie.length * 10) / 10 : 0;
        var meilleur = serie.reduce(function (m, s) { return s.n > (m ? m.n : -1) ? s : m; }, null);
        var html = '<div class="adm-kpis">' +
          kpi("Pages vues", totalVues) + kpi("Moyenne par jour", String(moy).replace(".", ",")) + kpi("Pages consultées", hits.length) +
          kpi("Meilleur jour", meilleur && meilleur.n ? new Date(meilleur.jour).toLocaleDateString("fr-FR") + " (" + meilleur.n + ")" : "—") + "</div>";
        html += '<div class="adm-carte"><h3>Évolution des pages vues</h3>' + histogramme(serie) + "</div>";
        var maxP = hits.reduce(function (m, h) { return Math.max(m, h.count || 0); }, 0) || 1;
        html += '<div class="adm-carte"><h3>Fréquentation de chaque page</h3><table class="adm-table"><tr><th>Page</th><th class="num">Vues</th><th class="num">Part</th><th>Répartition</th><th>Tendance</th></tr>' +
          (hits.length ? hits.map(function (h) {
            var pts = (h.stats || []).map(function (s) { return s.daily != null ? s.daily : (s.weekly != null ? s.weekly : (s.hourly || []).reduce(function (a, b) { return a + b; }, 0)); });
            return "<tr><td><b>" + esc(h.title || nomPage(h.path)) + '</b><br><span class="adm-chemin">' + esc(nomPage(h.path)) + '</span></td><td class="num">' + (h.count || 0) + '</td><td class="num">' + (totalVues ? Math.round(100 * (h.count || 0) / totalVues) : 0) + ' %</td><td><span class="adm-barre"><span style="width:' + Math.round(100 * (h.count || 0) / maxP) + '%"></span></span></td><td>' + sparkline(pts) + "</td></tr>";
          }).join("") : '<tr><td colspan="5" class="adm-vide">Aucune visite sur la période.</td></tr>') + "</table></div>";
        var titres = { toprefs: "🔗 D'où viennent les visiteurs", browsers: "🌐 Navigateurs", systems: "💻 Systèmes", sizes: "📱 Tailles d'écran", locations: "📍 Pays" };
        html += '<div class="adm-grille-stats">' + autres.map(function (k, i) {
          var st = (r[2 + i] && r[2 + i].stats) || [], tot = st.reduce(function (a, s) { return a + (s.count || 0); }, 0) || 1;
          return '<div class="adm-carte"><h3>' + titres[k] + "</h3>" + (st.length ? '<table class="adm-table compacte">' + st.map(function (s) { return "<tr><td>" + esc(s.name || "(direct ou inconnu)") + '</td><td class="num">' + (s.count || 0) + '</td><td class="num">' + Math.round(100 * (s.count || 0) / tot) + " %</td></tr>"; }).join("") + "</table>" : '<p class="adm-vide">Pas de données.</p>') + "</div>";
        }).join("") + "</div>";
        corps.innerHTML = html;
        etat.textContent = "Période : du " + debut.toLocaleDateString("fr-FR") + " au " + new Date().toLocaleDateString("fr-FR") + ".";
      })
      .catch(function (e) {
        corps.innerHTML = "";
        etat.textContent = e.status === 401 || e.status === 403 ? "❌ Clé API refusée par GoatCounter : vérifiez-la (droit « Read statistics »)." : "❌ Statistiques indisponibles : " + e.message + ". Le tableau de bord complet reste accessible par le lien ci-dessus.";
        if (e.status === 401 || e.status === 403) { try { sessionStorage.removeItem(CLE_GOAT); } catch (x) {} }
      });
  }
  function kpi(lib, val) { return '<div class="adm-kpi"><span class="adm-kpi-val">' + esc(val) + '</span><span class="adm-kpi-lib">' + esc(lib) + "</span></div>"; }
  function nomPage(p) { var h = String(p || "").split("#")[1] || "/accueil"; return h.replace(/^\/r\//, "").replace(/^\//, "") || "accueil"; }
  function histogramme(serie) {
    if (!serie.length) return '<p class="adm-vide">Pas de données.</p>';
    var max = serie.reduce(function (m, s) { return Math.max(m, s.n); }, 0) || 1, w = 760, h = 160, bw = w / serie.length;
    var barres = serie.map(function (s, i) {
      var bh = Math.round((h - 20) * s.n / max), d = new Date(s.jour);
      return '<rect x="' + (i * bw + 1).toFixed(1) + '" y="' + (h - 18 - bh) + '" width="' + Math.max(1, bw - 2).toFixed(1) + '" height="' + bh + '" rx="2"><title>' + d.toLocaleDateString("fr-FR") + " : " + s.n + " vue" + (s.n > 1 ? "s" : "") + "</title></rect>";
    }).join("");
    var pas = Math.max(1, Math.ceil(serie.length / 8)), etiq = serie.map(function (s, i) { return i % pas ? "" : '<text x="' + (i ? (i * bw + bw / 2).toFixed(1) : 0) + '" y="' + (h - 4) + '" text-anchor="' + (i ? "middle" : "start") + '">' + new Date(s.jour).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + "</text>"; }).join("");
    return '<svg class="adm-histo" viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none" role="img" aria-label="Pages vues par jour">' + barres + etiq + '<text x="0" y="10" class="adm-max">max ' + max + "</text></svg>";
  }
  function sparkline(pts) {
    if (!pts.length) return "";
    var max = Math.max.apply(null, pts) || 1, w = 110, h = 24;
    var d = pts.map(function (v, i) { return (i ? "L" : "M") + (pts.length > 1 ? (i * w / (pts.length - 1)).toFixed(1) : 0) + " " + (h - 2 - (h - 4) * v / max).toFixed(1); }).join(" ");
    return '<svg class="adm-spark" viewBox="0 0 ' + w + " " + h + '"><path d="' + d + '"/></svg>';
  }
  function exporterStats() {
    if (!dernieresStats) { alert("Chargez d'abord les statistiques."); return; }
    var lignes = [["Page", "Chemin", "Vues"]].concat(dernieresStats.hits.map(function (h) { return [h.title || nomPage(h.path), h.path, h.count || 0]; }));
    var csv = "\ufeff" + lignes.map(function (l) { return l.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(";"); }).join("\r\n");
    var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "statistiques-kit-mss-" + new Date().toISOString().slice(0, 10) + ".csv"; document.body.appendChild(a); a.click(); a.remove();
  }

  /* ---------- validation des fiches (administrateur) ---------- */
  var enAttente = {};   /* id → { action: "valider" | "retirer", nom, emp } */
  function trouverFiche(id) { var S = window.KitDonnees.S, b = null; (S.toutesRubriques || S.rubriques).forEach(function (r) { r.blocs.forEach(function (x) { if (x.id === id) b = x; }); }); return b; }
  function aujourdhui() { return new Date().toISOString().slice(0, 10); }
  function basculer(id, forcerValider) {
    var D = window.KitDonnees, b = trouverFiche(id); if (!b) return;
    var valide = D.statut(b) === "valide";
    if (forcerValider && valide) return;
    if (valide) { delete D.S.valid[id]; enAttente[id] = { action: "retirer", nom: b.nom }; }
    else { D.S.valid[id] = { id: id, origine: "admin", date: aujourdhui(), emp: b.emp, nom: b.nom }; enAttente[id] = { action: "valider", nom: b.nom, emp: b.emp }; }
  }
  function clicValidation(e) {
    var bt = e.target.closest && e.target.closest(".btn-valider, .btn-valider-tout"); if (!bt || role() !== "admin") return;
    e.preventDefault();
    if (bt.classList.contains("btn-valider")) basculer(bt.getAttribute("data-id"));
    else document.querySelectorAll("#rcards .card[data-id]").forEach(function (c) { if (c.offsetParent !== null && !c.hidden) basculer(c.getAttribute("data-id"), true); });
    var y = window.scrollY; window.KitDonnees.rafraichir(); window.scrollTo(0, y); majBarreValidation();
  }
  function majBarreValidation() {
    var n = Object.keys(enAttente).length, bar = $("validBar");
    if (!bar) { bar = document.createElement("div"); bar.id = "validBar"; bar.className = "valid-bar"; document.body.appendChild(bar); }
    if (!n) { bar.hidden = true; return; }
    bar.hidden = false;
    bar.innerHTML = "<span><b>" + n + "</b> changement" + (n > 1 ? "s" : "") + " de validation non enregistré" + (n > 1 ? "s" : "") + '</span><button type="button" class="btn-primaire" id="validSave">💾 Enregistrer sur GitHub</button><button type="button" class="btn-ghost" id="validCancel">Annuler</button><span class="valid-msg" id="validMsg"></span>';
    $("validSave").onclick = enregistrerValidations;
    $("validCancel").onclick = function () {
      enAttente = {};
      fetch("validations.txt", { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (t) { window.KitDonnees.S.valid = window.KitDonnees.lireValidations(t); window.KitDonnees.rafraichir(); majBarreValidation(); });
    };
  }
  function texteValidations(v) {
    var tete = ["# =====================================================================",
      "#  TABLE DES INFORMATIONS VALIDÉES — Kit collectif MSS BZH",
      "#  Une ligne par fiche validée : rubrique/fiche | origine | date | empreinte | nom",
      "#  origine : « développeur » (informations transmises par le collectif) ou « admin »",
      "#  (validées dans l'interface d'administration). Les fiches listées ici ne doivent",
      "#  PAS être modifiées lors d'une mise à jour automatique : signaler les écarts.",
      "#  L'empreinte permet au site de repérer une fiche modifiée après sa validation.",
      "# =====================================================================", ""];
    return tete.concat(Object.keys(v).sort().map(function (k) { var x = v[k]; return [x.id, x.origine || "admin", x.date || "", x.emp || "", (x.nom || "").replace(/\|/g, "/")].join(" | "); })).join("\n") + "\n";
  }
  function enregistrerValidations() {
    var msg = $("validMsg");
    if (!jeton()) { msg.innerHTML = 'Un jeton GitHub est nécessaire : <a href="#/admin">Administration › Accès GitHub</a>.'; return; }
    $("validSave").disabled = true; msg.textContent = "Enregistrement…";
    var n = Object.keys(enAttente).length, modifs = enAttente;
    majValidations(function (v, snap) {
      Object.keys(modifs).forEach(function (id) {
        var a = modifs[id], b = trouverFiche(id);
        if (a.action === "retirer") { delete v[id]; delete snap[id]; }
        else { v[id] = { id: id, origine: "admin", date: aujourdhui(), emp: a.emp, nom: a.nom }; if (b) snap[id] = b.brut; }
      });
    }, {}, "Validation de " + n + " fiche" + (n > 1 ? "s" : "") + " (Administration du kit)")
      .then(function () { enAttente = {}; majBarreValidation(); window.KitDonnees.rafraichir(); majNotif(); })
      .catch(function (e) { msg.textContent = "❌ " + e.message; var b = $("validSave"); if (b) b.disabled = false; });
  }
  /* relit validations.txt et validations-contenu.json sur GitHub, applique « modifier », puis enregistre
     ces deux fichiers et les éventuels fichiers supplémentaires en un seul envoi */
  function majValidations(modifier, autres, message) {
    var D = window.KitDonnees;
    return Promise.all([lireFichierDepot("validations.txt"), lireFichierDepot("validations-contenu.json")]).then(function (x) {
      var v = D.lireValidations(x[0] || ""), snap = {};
      try { snap = JSON.parse(x[1] || "{}") || {}; } catch (e) { snap = {}; }
      modifier(v, snap);
      var f = { "validations.txt": texteValidations(v), "validations-contenu.json": JSON.stringify(snap, Object.keys(snap).sort(), 1) };
      Object.keys(autres || {}).forEach(function (k) { f[k] = autres[k]; });
      return commitFichiers(f, message).then(function () { D.S.valid = v; D.S.snap = snap; });
    });
  }

  /* ---------- notifications : nouvelles informations sur des fiches validées ---------- */
  function notifications() {
    var D = window.KitDonnees; if (!D || !D.S.rubriques) return [];
    var l = [];
    Object.keys(D.S.props || {}).forEach(function (k) {
      var p = D.S.props[k], b = trouverFiche(p.id);
      if (b) l.push({ type: "prop", id: k, b: b, p: p });
      else if (p.nouvelle || !b) l.push({ type: "nouvelle", id: k, p: p });
    });
    (D.S.toutesRubriques || D.S.rubriques).forEach(function (r) { r.blocs.forEach(function (b) { if (!b.erreur && D.statut(b) === "modifie") l.push({ type: "modif", id: b.id, b: b }); }); });
    return l;
  }
  var toastMontre = false;
  function majNotif() {
    var n = role() === "admin" ? notifications().length : 0;
    var a = document.querySelector('#compteBox a[href="#/admin"]');
    if (a) a.innerHTML = "⚙️ Administration" + (n ? ' <span class="notif-pastille" title="Notifications">🔔 ' + n + "</span>" : "");
    var tp = $("tabPastille"); if (tp) { tp.hidden = !n; tp.textContent = n; }
    var o = document.querySelector('.adm-onglet[data-onglet="admNotif"]'); if (o) o.innerHTML = "🔔 Notifications" + (n ? ' <span class="notif-pastille">' + n + "</span>" : "");
    if (n && !toastMontre) {
      toastMontre = true;
      var t = document.createElement("div"); t.className = "notif-toast";
      t.innerHTML = "<b>🔔 " + n + " notification" + (n > 1 ? "s" : "") + "</b><span>Nouvelles fiches ou nouvelles informations à valider.</span>" +
        '<a href="#/admin?notifications" class="btn-primaire">Voir</a><button type="button" class="btn-ghost" aria-label="Fermer">✕</button>';
      t.querySelector("button").onclick = function () { t.remove(); }; t.querySelector("a").onclick = function () { t.remove(); };
      document.body.appendChild(t);
    }
    if (!n) document.querySelectorAll(".notif-toast").forEach(function (t) { t.remove(); });
  }
  function valeurChamp(texte, cleCherchee) {
    var c = norm(cleCherchee), r = "";
    String(texte || "").split(/\r?\n/).forEach(function (l) { if (l.trim().charAt(0) === "#") return; var i = l.indexOf(":"); if (i > 0 && norm(l.slice(0, i)) === c) r = l.slice(i + 1).trim(); });
    return r;
  }
  function norm(x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, ""); }
  /* applique les champs proposés au texte de la fiche : remplace la ligne « Clé : … » ou l'ajoute */
  function appliquerChamps(texte, champs) {
    var lignes = String(texte || "").replace(/\r/g, "").replace(/\n+$/, "").split("\n");
    champs.forEach(function (c) {
      var trouve = false;
      lignes = lignes.map(function (l) { var i = l.indexOf(":"); if (!trouve && l.trim().charAt(0) !== "#" && i > 0 && norm(l.slice(0, i)) === norm(c[0])) { trouve = true; return c[0] + " : " + c[1]; } return l; });
      if (!trouve) lignes.push(c[0] + " : " + c[1]);
    });
    return lignes.join("\n") + "\n";
  }
  function texteProps(props) {
    var D = window.KitDonnees, h = D.S.propsEntete || ["# =====================================================================",
      "#  PROPOSITIONS DE MISE À JOUR — Kit collectif MSS BZH",
      "#  Une fiche validée par l'administrateur n'est jamais modifiée directement :",
      "#  les nouvelles informations sont écrites ici, l'administrateur les accepte",
      "#  ou les refuse dans Administration › Notifications.",
      "#    [rubrique/fiche]",
      "#    Date : AAAA-MM-JJ",
      "#    Source : texte | adresse",
      "#    Clé : nouvelle valeur",
      "# ====================================================================="].join("\n");
    return h + "\n\n" + Object.keys(props).sort().map(function (id) {
      var p = props[id];
      return ["[" + (p.nouvelle ? "+ " + p.id : p.id) + "]"].concat(p.date ? ["Date : " + p.date] : [], p.source ? ["Source : " + p.source] : [], p.champs.map(function (c) { return c[0] + " : " + c[1]; })).join("\n");
    }).join("\n\n") + "\n";
  }
  function cheminConfig(b) { return b.base + "config.txt"; }
  /* ajoute un dossier à la fin de la section [Blocs] du config.txt d'une rubrique */
  function insererBloc(texte, dossier) {
    var l = String(texte || "").replace(/\r/g, "").split("\n"), i = l.findIndex(function (x) { return /^\s*\[blocs\]\s*$/i.test(x); });
    if (i < 0) { l.push("", "[Blocs]", dossier); return l.join("\n"); }
    var j = i + 1; while (j < l.length && !/^\s*\[/.test(l[j])) j++;
    var k = j; while (k > i + 1 && (!l[k - 1].trim() || l[k - 1].trim().charAt(0) === "#")) k--;
    if (l.slice(i + 1, j).some(function (x) { return x.trim() === dossier; })) return l.join("\n");
    l.splice(k, 0, dossier); return l.join("\n");
  }
  function nomDossier(t) { return String(t || "fiche").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 \-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "fiche"; }
  function sansProp(id) { var p = {}, s = window.KitDonnees.S.props; Object.keys(s).forEach(function (k) { if (k !== id) p[k] = s[k]; }); return p; }
  function actionNotif(type, id, bouton) {
    if (!exigerJeton()) return;
    var D = window.KitDonnees, S = D.S, b = S.props[id] ? trouverFiche(S.props[id].id) : trouverFiche(id);
    if (!b && type !== "creer" && type !== "refuser") return;
    var carte = bouton.closest(".notif-carte"), msg = carte.querySelector(".notif-msg");
    carte.querySelectorAll("button").forEach(function (x) { x.disabled = true; }); msg.textContent = "Enregistrement sur GitHub…";
    var travail;
    if (type === "creer") {
      var pr = S.props[id], parts = pr.id.split("/"), rubD = parts[0], dos = nomDossier(parts.slice(1).join("/")), cid = rubD + "/" + dos;
      var src = pr.source ? pr.source.split("|")[0].trim() : "mise à jour hebdomadaire";
      var champsN = pr.champs.filter(function (c) { return !/^ajout[ée]e le$/i.test(c[0]); });
      var texte = "# Fiche créée par l'administration — source : " + src + " (relevé du " + (pr.date || aujourdhui()) + ")\n" + champsN.map(function (c) { return c[0] + " : " + c[1]; }).join("\n") + "\nAjoutée le : " + aujourdhui() + "\n";
      var empN = D.empreinte(texte), props0 = sansProp(id);
      travail = lireFichierDepot("rubriques/" + rubD + "/config.txt").then(function (cfgRub) {
        if (cfgRub === null) throw new Error("rubrique « " + rubD + " » introuvable");
        var f0 = {}; f0["rubriques/" + rubD + "/" + dos + "/config.txt"] = texte; f0["rubriques/" + rubD + "/config.txt"] = insererBloc(cfgRub, dos); f0["propositions.txt"] = texteProps(props0);
        return majValidations(function (v, snap) { v[cid] = { id: cid, origine: "admin", date: aujourdhui(), emp: empN, nom: (pr.champs.filter(function (c) { return /^nom$/i.test(c[0]); })[0] || [0, dos])[1] }; snap[cid] = texte; }, f0, "Nouvelle fiche « " + dos + " » créée et validée (" + rubD + ")");
      }).then(function () { S.props = props0; D.ajouterBloc(rubD, dos, texte); });
    } else if (type === "accepter") {
      var nouveau = appliquerChamps(b.brut, S.props[id].champs), emp = D.empreinte(nouveau), props = sansProp(id), f = {}, fid = b.id;
      f[cheminConfig(b)] = nouveau; f["propositions.txt"] = texteProps(props);
      travail = majValidations(function (v, snap) { v[fid] = { id: fid, origine: "admin", date: aujourdhui(), emp: emp, nom: b.nom }; snap[fid] = nouveau; }, f, "Fiche « " + b.nom + " » : nouvelles informations acceptées et validées")
        .then(function () { S.props = props; D.majBloc(fid, nouveau); });
    } else if (type === "refuser") {
      var props2 = sansProp(id);
      travail = commitFichiers({ "propositions.txt": texteProps(props2) }, (b ? "Fiche « " + b.nom + " » : proposition refusée" : "Nouvelle fiche refusée : " + S.props[id].id)).then(function () { S.props = props2; });
    } else if (type === "revalider") {
      travail = majValidations(function (v, snap) { v[id] = { id: id, origine: "admin", date: aujourdhui(), emp: b.emp, nom: b.nom }; snap[id] = b.brut; }, {}, "Fiche « " + b.nom + " » : nouvelle version validée");
    } else if (type === "restaurer") {
      var ancien = S.snap[id], f2 = {}; f2[cheminConfig(b)] = ancien;
      travail = commitFichiers(f2, "Fiche « " + b.nom + " » : version validée restaurée").then(function () { D.majBloc(id, ancien); });
    }
    travail.then(function () { afficherNotifications(); majNotif(); journal("✅ Enregistré. Visible en ligne dans une à deux minutes.", "ok"); })
      .catch(function (e) { msg.textContent = "❌ " + e.message; carte.querySelectorAll("button").forEach(function (x) { x.disabled = false; }); });
  }
  function diffLignes(avant, apres) {
    var net = function (t) { return String(t || "").replace(/\r/g, "").split("\n").map(function (l) { return l.trim(); }).filter(function (l) { return l && l.charAt(0) !== "#"; }); };
    var a = net(avant), b = net(apres);
    return a.filter(function (l) { return b.indexOf(l) < 0; }).map(function (l) { return '<div class="diff-moins">− ' + esc(l) + "</div>"; }).join("") +
      b.filter(function (l) { return a.indexOf(l) < 0; }).map(function (l) { return '<div class="diff-plus">+ ' + esc(l) + "</div>"; }).join("");
  }
  function afficherNotifications() {
    var p = $("admNotif"), D = window.KitDonnees; if (!p || !D) return;
    var l = notifications();
    p.innerHTML = '<div class="adm-carte"><h2>🔔 Notifications</h2><p>Une fiche <b>validée par l\'administrateur</b> n\'est jamais écrasée par une mise à jour : les nouvelles informations trouvées arrivent ici. Acceptez-les (la fiche est modifiée et reste validée) ou refusez-les (la fiche validée est conservée telle quelle). Un jeton GitHub est nécessaire pour enregistrer.</p>' +
      (l.length ? "" : '<p class="adm-vide">✅ Aucune notification : toutes les fiches validées sont à jour.</p>') + "</div>" +
      '<div class="adm-carte"><h3>📥 Importer des propositions</h3><p>Le rapport de la mise à jour hebdomadaire fournit un fichier <code>propositions.txt</code>. Importez-le ici : ses propositions s\'ajoutent à celles déjà en attente.</p><div class="adm-ligne-form"><input type="file" id="admPropFichier" accept=".txt,text/plain"><button type="button" class="btn-primaire" id="admPropImport">📥 Importer</button></div><p class="notif-msg" id="admPropMsg"></p></div>' +
      l.map(function (n) {
        if (n.type === "nouvelle") {
          var rubT = n.p.id.split("/")[0], champs = n.p.champs.map(function (c) { return "<tr><td><b>" + esc(c[0]) + "</b></td><td>" + esc(c[1]) + "</td></tr>"; }).join("");
          var sr = n.p.source ? n.p.source.split("|").map(function (x) { return x.trim(); }) : [];
          return '<div class="adm-carte notif-carte"><div class="notif-tete"><b>🆕 ' + esc((n.p.champs.filter(function (c) { return /^nom$/i.test(c[0]); })[0] || [0, n.p.id.split("/").slice(1).join("/")])[1]) + '</b><span class="badge">' + esc(rubT) + '</span><span class="badge etat-notif">Nouvelle fiche</span></div>' +
            '<p class="notif-sous">Nouvelle fiche trouvée' + (n.p.date ? " le " + esc(n.p.date) : "") + (sr.length ? " · source : " + (sr[1] ? '<a href="' + esc(sr[1]) + '" target="_blank" rel="noopener">' + esc(sr[0]) + "</a>" : esc(sr[0])) : "") + "</p>" +
            '<table class="adm-table">' + champs + "</table>" +
            '<div class="adm-ligne-form"><button type="button" class="btn-primaire" data-notif="creer" data-id="' + esc(n.id) + '">✅ Créer et valider la fiche</button><button type="button" class="btn-ghost" data-notif="refuser" data-id="' + esc(n.id) + '">✖ Refuser</button></div><p class="notif-msg"></p></div>';
        }
        var b = n.b, tete = '<div class="notif-tete"><b>' + esc(b.nom) + '</b><span class="badge">' + esc(b.rubrique) + "</span>" + (D.statut(b) === "valide" ? '<span class="badge etat-fiche etat-valide">✅ Validée par l\'administrateur</span>' : "") + "</div>";
        if (n.type === "prop") {
          var lignes = n.p.champs.map(function (c) { var avant = valeurChamp(b.brut, c[0]); return "<tr><td><b>" + esc(c[0]) + "</b></td><td>" + (esc(avant) || "<i>vide</i>") + '</td><td class="notif-nouveau">' + esc(c[1]) + "</td></tr>"; }).join("");
          var src = n.p.source ? n.p.source.split("|").map(function (x) { return x.trim(); }) : [];
          return '<div class="adm-carte notif-carte">' + tete + '<p class="notif-sous">📰 Nouvelles informations proposées' + (n.p.date ? " le " + esc(n.p.date) : "") +
            (src.length ? " · source : " + (src[1] ? '<a href="' + esc(src[1]) + '" target="_blank" rel="noopener">' + esc(src[0]) + "</a>" : esc(src[0])) : "") + "</p>" +
            '<table class="adm-table"><tr><th>Champ</th><th>Information validée</th><th>Nouvelle information</th></tr>' + lignes + "</table>" +
            '<div class="adm-ligne-form"><button type="button" class="btn-primaire" data-notif="accepter" data-id="' + esc(n.id) + '">✅ Accepter et garder la fiche validée</button><button type="button" class="btn-ghost" data-notif="refuser" data-id="' + esc(n.id) + '">✖ Refuser, garder l\'information validée</button></div><p class="notif-msg"></p></div>';
        }
        var snap = D.S.snap[n.id];
        return '<div class="adm-carte notif-carte">' + tete + '<p class="notif-sous">⚠️ Cette fiche a été modifiée après sa validation' + (D.S.valid[n.id] && D.S.valid[n.id].date ? " (validée le " + esc(D.S.valid[n.id].date) + ")" : "") + ".</p>" +
          (snap ? '<div class="diff">' + (diffLignes(snap, b.brut) || "<i>Seule la mise en forme a changé.</i>") + "</div>" : '<p class="adm-vide">La version validée n\'a pas été conservée (fiche validée avant la mise en place de la copie) : comparez avec l\'historique GitHub.</p>') +
          '<div class="adm-ligne-form"><button type="button" class="btn-primaire" data-notif="revalider" data-id="' + esc(n.id) + '">✅ Valider la nouvelle version</button>' +
          (snap ? '<button type="button" class="btn-ghost" data-notif="restaurer" data-id="' + esc(n.id) + '">↩️ Restaurer la version validée</button>' : "") + '</div><p class="notif-msg"></p></div>';
      }).join("");
    p.querySelectorAll("[data-notif]").forEach(function (bt) { bt.onclick = function () { actionNotif(bt.getAttribute("data-notif"), bt.getAttribute("data-id"), bt); }; });
    $("admPropImport").onclick = function () {
      var fi = $("admPropFichier").files[0], m = $("admPropMsg"); if (!fi) { m.textContent = "Choisissez d'abord le fichier."; return; }
      if (!exigerJeton()) return;
      m.textContent = "Import…";
      fi.text().then(function (t) {
        var nouv = D.lirePropositions(t).props, n = Object.keys(nouv).length;
        if (!n) throw new Error("aucune proposition dans ce fichier");
        return lireFichierDepot("propositions.txt").then(function (actuel) {
          var x = D.lirePropositions(actuel || ""); D.S.propsEntete = x.entete || D.S.propsEntete;
          Object.keys(nouv).forEach(function (k) { x.props[k] = nouv[k]; });
          return commitFichiers({ "propositions.txt": texteProps(x.props) }, "Import de " + n + " proposition" + (n > 1 ? "s" : "") + " de mise à jour").then(function () { D.S.props = x.props; afficherNotifications(); majNotif(); });
        });
      }).catch(function (e) { m.textContent = "❌ " + e.message; });
    };
  }

  function afficherValidations() {
    var p = $("admValid"), D = window.KitDonnees; if (!p || !D) return;
    var rubs = D.S.toutesRubriques || D.S.rubriques, lignes = [], resume = [];
    rubs.forEach(function (r) {
      var c = { valide: 0, "a-confirmer": 0, modifie: 0 };
      r.blocs.forEach(function (b) { if (b.erreur) return; var st = D.statut(b); c[st]++; var v = D.S.valid[b.id]; lignes.push({ r: r.titre, b: b, st: st, v: v }); });
      if (r.blocs.length) resume.push("<tr><td><b>" + esc(r.titre) + '</b></td><td class="num">' + c.valide + '</td><td class="num">' + c["a-confirmer"] + '</td><td class="num">' + c.modifie + '</td><td><span class="adm-barre"><span style="width:' + Math.round(100 * c.valide / r.blocs.length) + '%"></span></span></td></tr>');
    });
    var tot = lignes.length, val = lignes.filter(function (l) { return l.st === "valide"; }).length;
    p.innerHTML = '<div class="adm-carte"><h2>✅ Validation des fiches</h2><p>Toutes les fiches sont affichées grisées « à confirmer » tant qu\'elles ne sont pas validées. Pour valider, ouvrez une rubrique : chaque fiche a un bouton « ✅ Valider », et « Valider toutes les fiches affichées » valide d\'un coup celles qui restent visibles après filtrage. Enregistrez ensuite avec la barre en bas de l\'écran (jeton GitHub nécessaire).</p>' +
      '<p>La table des informations validées est le fichier <code>validations.txt</code> : il liste les informations transmises par le collectif (origine « développeur ») et celles validées ici (origine « admin »). Une mise à jour ne doit jamais les modifier ; une fiche validée puis modifiée repasse en « à reconfirmer ».</p>' +
      '<div class="adm-kpis">' + kpi("Fiches validées", val + " / " + tot) + kpi("À confirmer", lignes.filter(function (l) { return l.st === "a-confirmer"; }).length) + kpi("Modifiées depuis validation", lignes.filter(function (l) { return l.st === "modifie"; }).length) + "</div>" +
      '<table class="adm-table"><tr><th>Rubrique</th><th class="num">Validées</th><th class="num">À confirmer</th><th class="num">Modifiées</th><th>Avancement</th></tr>' + resume.join("") + "</table></div>" +
      '<div class="adm-carte"><h3>Table des informations validées</h3><div class="adm-ligne-form"><select id="admValFiltre"><option value="valide">Validées</option><option value="a-confirmer">À confirmer</option><option value="modifie">Modifiées depuis validation</option><option value="">Toutes</option></select><input type="text" id="admValQ" placeholder="Filtrer par nom ou rubrique"><button type="button" class="btn-ghost" id="admValCsv">⬇️ Export CSV</button></div><div id="admValTable"></div></div>';
    var dessiner = function () {
      var f = $("admValFiltre").value, q = $("admValQ").value.toLowerCase();
      var l = lignes.filter(function (x) { return (!f || x.st === f) && (!q || (x.b.nom + " " + x.r).toLowerCase().indexOf(q) >= 0); });
      $("admValTable").innerHTML = '<table class="adm-table"><tr><th>Fiche</th><th>Rubrique</th><th>Origine</th><th>Date</th><th>État</th></tr>' +
        l.slice(0, 400).map(function (x) { return "<tr><td>" + esc(x.b.nom) + "</td><td>" + esc(x.r) + "</td><td>" + esc(x.v ? x.v.origine : "—") + "</td><td>" + esc(x.v ? x.v.date : "—") + "</td><td>" + { valide: "✅ validée", "a-confirmer": "⏳ à confirmer", modifie: "⚠️ modifiée" }[x.st] + "</td></tr>"; }).join("") +
        "</table>" + (l.length > 400 ? '<p class="adm-vide">' + (l.length - 400) + " lignes de plus : affinez le filtre ou exportez en CSV.</p>" : "") + (!l.length ? '<p class="adm-vide">Aucune fiche.</p>' : "");
      $("admValCsv").onclick = function () {
        var csv = "\ufeff" + [["Fiche", "Rubrique", "Identifiant", "Origine", "Date", "État"]].concat(l.map(function (x) { return [x.b.nom, x.r, x.b.id, x.v ? x.v.origine : "", x.v ? x.v.date : "", x.st]; })).map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(";"); }).join("\r\n");
        var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = "validations-kit-mss-" + aujourdhui() + ".csv"; document.body.appendChild(a); a.click(); a.remove();
      };
    };
    $("admValFiltre").onchange = dessiner; $("admValQ").oninput = dessiner; dessiner();
  }

  /* ---------- feuille « Compte » de la barre d'onglets (téléphone) ---------- */
  function ouvrirFeuille() {
    var f = $("feuilleCompte"), c = $("feuilleContenu"); if (!f) return;
    var s = lireSession(), admin = role() === "admin", n = admin ? notifications().length : 0;
    var nomR = s ? ({ admin: "Administrateur", mss: "Compte MSS", partenaire: "Compte partenaire" }[s.role] || s.role) : "Non connecté";
    var lignes = [];
    if (admin) lignes.push('<a href="#/admin' + (n ? "?notifications" : "") + '" class="feuille-ligne">⚙️ Administration' + (n ? ' <span class="notif-pastille">🔔 ' + n + "</span>" : "") + "</a>");
    if (!estInstallee()) lignes.push('<a href="#" class="feuille-ligne" data-action="installer">📲 Télécharger l\'application</a>');
    if (admin) lignes.push('<a href="mode-emploi.html" target="_blank" class="feuille-ligne">📘 Mode d\'emploi</a>');
    lignes.push('<a href="#/r/nous-contacter" class="feuille-ligne">✉️ Nous contacter</a>');
    if (s) lignes.push('<a href="#" class="feuille-ligne feuille-danger" data-action="deconnexion">↪️ Déconnexion</a>');
    var maj = $("derniereMaj");
    c.innerHTML = '<div class="feuille-tete"><span class="feuille-avatar">👤</span><div><b>' + esc(nomR) + "</b>" + (s ? "<small>" + esc(s.id) + "</small>" : "") + "</div></div>" + lignes.join("") +
      (maj && !maj.hidden && maj.textContent ? '<p class="feuille-maj">' + esc(maj.textContent) + "</p>" : "");
    f.hidden = false; requestAnimationFrame(function () { f.classList.add("ouverte"); });
    var fermer = function () { f.classList.remove("ouverte"); setTimeout(function () { f.hidden = true; }, 200); };
    f.querySelectorAll("[data-fermer]").forEach(function (x) { x.onclick = fermer; });
    c.querySelectorAll("a").forEach(function (a) { a.addEventListener("click", function (e) {
      var act = a.getAttribute("data-action");
      if (act === "installer") { e.preventDefault(); installer(); }
      if (act === "deconnexion") { e.preventDefault(); var d = $("lnkDeconnexion"); if (d) d.click(); }
      fermer();
    }); });
  }
  if ($("tabCompte")) $("tabCompte").onclick = function (e) { e.preventDefault(); ouvrirFeuille(); };

  /* ---------- application installable (PWA) ---------- */
  var invite = null, CLE_INSTALL = "kit-app-installee", CLE_PLUS_TARD = "kit-app-plus-tard";
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); invite = e; majInstaller(); });
  window.addEventListener("appinstalled", function () { invite = null; try { localStorage.setItem(CLE_INSTALL, "1"); } catch (x) {} majInstaller(); });
  function estInstallee() {
    if ((window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true) { try { localStorage.setItem(CLE_INSTALL, "1"); } catch (x) {} return true; }
    try { return localStorage.getItem(CLE_INSTALL) === "1"; } catch (x) { return false; }
  }
  function estIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
  function estMobile() { return estIOS() || /android|mobile/i.test(navigator.userAgent) || (window.matchMedia && matchMedia("(max-width: 820px) and (pointer: coarse)").matches); }
  function consigneInstallation() {
    if (estIOS()) return "Pour installer le kit sur votre iPhone ou iPad :\n1. ouvrez ce site dans Safari ;\n2. touchez le bouton Partager (carré avec une flèche) ;\n3. choisissez « Sur l'écran d'accueil ».";
    return "Pour installer le kit sur votre téléphone :\n1. ouvrez ce site dans Chrome ;\n2. touchez le menu ⋮ en haut à droite ;\n3. choisissez « Installer l'application » ou « Ajouter à l'écran d'accueil ».";
  }
  function installer() {
    if (invite) { var i = invite; invite = null; i.prompt(); i.userChoice.then(function (c) { if (c && c.outcome === "accepted") { try { localStorage.setItem(CLE_INSTALL, "1"); } catch (x) {} } majInstaller(); }); return; }
    alert(consigneInstallation());
  }
  function majInstaller() {
    var installee = estInstallee(), mobile = estMobile();
    var a = $("lnkInstaller");
    if (a) { a.hidden = installee || !(invite || mobile); a.onclick = function (e) { e.preventDefault(); installer(); }; }
    /* bandeau sur smartphone, tant que l'application n'est pas installée (« Plus tard » le masque 7 jours) */
    var bd = $("bandeauInstall"), plusTard = 0;
    try { plusTard = +localStorage.getItem(CLE_PLUS_TARD) || 0; } catch (x) {}
    var montrer = mobile && !installee && Date.now() - plusTard > 7 * 864e5;
    if (!montrer) { if (bd) bd.remove(); return; }
    if (!bd) {
      bd = document.createElement("div"); bd.id = "bandeauInstall"; bd.className = "bandeau-install"; bd.setAttribute("role", "dialog"); bd.setAttribute("aria-label", "Installer l'application");
      bd.innerHTML = '<img src="assets/icones/icone-192.png" alt=""><div><b>Kit MSS BZH sur votre téléphone</b><span>Installez l\'application : accès direct depuis l\'écran d\'accueil, même hors connexion.</span></div>' +
        '<button type="button" class="btn-primaire" id="bdInstaller">📲 Télécharger l\'application</button><button type="button" class="btn-ghost" id="bdPlusTard">Plus tard</button>';
      document.body.appendChild(bd);
      $("bdInstaller").onclick = installer;
      $("bdPlusTard").onclick = function () { try { localStorage.setItem(CLE_PLUS_TARD, String(Date.now())); } catch (x) {} bd.remove(); };
    }
  }
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }

  /* ---------- branchement avec kit.js ---------- */
  window.KitAdmin = {
    init: function (R) {
      reglages.depot = String(R.depot || "").trim().replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "").replace(/\/$/, "");
      if (!reglages.depot) { var m = /^([^.]+)\.github\.io$/.exec(location.hostname), seg = location.pathname.split("/").filter(Boolean)[0]; if (m && seg) reglages.depot = m[1] + "/" + seg; }
      reglages.goat = String(R.goat || "").trim().replace(/^https?:\/\//, "").replace(/\.goatcounter\.com.*$/, "");
      oeilMotsDePasse(document); majBarre(); compterVisites(); derniereMaj(); majInstaller();
      if (lireSession()) appliquerRole(); else verrouiller();
      document.addEventListener("click", clicValidation);
    },
    afficher: afficher,
    initForm: initForm,
    role: role
  };
})();
