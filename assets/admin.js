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

  function lireSession() { try { return JSON.parse(sessionStorage.getItem(CLE_SESSION) || "null"); } catch (e) { return null; } }
  function ecrireSession(s) { try { if (s) sessionStorage.setItem(CLE_SESSION, JSON.stringify(s)); else sessionStorage.removeItem(CLE_SESSION); } catch (e) {} }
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
    var box = $("compteBox"); if (!box) return;
    var s = lireSession();
    if (!s) { box.innerHTML = '<a href="#" id="lnkConnexion">🔒 Connexion</a>'; $("lnkConnexion").onclick = function (e) { e.preventDefault(); ouvrirConnexion(); }; }
    else {
      box.innerHTML = '<span class="compte-nom">👤 ' + esc(s.role === "admin" ? "Administrateur" : "Espace MSS") + "</span>" +
        (s.role === "admin" ? ' · <a href="#/admin">⚙️ Administration</a>' : "") + ' · <a href="#" id="lnkDeconnexion">Déconnexion</a>';
      $("lnkDeconnexion").onclick = function (e) { e.preventDefault(); ecrireSession(null); try { sessionStorage.removeItem(CLE_JETON); } catch (x) {} majBarre(); majFormulaires(); if (location.hash === "#/admin") location.hash = "#/accueil"; };
    }
  }
  function ouvrirConnexion(apres) {
    var m = $("loginModal"); m.hidden = false; $("loginMsg").textContent = ""; $("loginId").value = ""; $("loginMdp").value = ""; $("loginId").focus();
    $("loginAnnuler").onclick = function () { m.hidden = true; };
    $("loginForm").onsubmit = function (e) {
      e.preventDefault(); $("loginMsg").textContent = "Vérification…";
      verifier($("loginId").value, $("loginMdp").value).then(function (c) {
        if (!c) { $("loginMsg").textContent = "Identifiant ou mot de passe incorrect."; return; }
        ecrireSession({ role: c.role, id: c.id }); m.hidden = true; majBarre(); majFormulaires();
        if (apres) apres(); else if (c.role === "admin") location.hash = "#/admin";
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

      '<div class="adm-carte"><h2>📝 Journal</h2><div id="admJournal" class="adm-journal"></div></div>';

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

  /* ---------- branchement avec kit.js ---------- */
  window.KitAdmin = {
    init: function (R) {
      reglages.depot = String(R.depot || "").trim().replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "").replace(/\/$/, "");
      if (!reglages.depot) { var m = /^([^.]+)\.github\.io$/.exec(location.hostname), seg = location.pathname.split("/").filter(Boolean)[0]; if (m && seg) reglages.depot = m[1] + "/" + seg; }
      majBarre();
    },
    afficher: afficher,
    initForm: initForm,
    role: role
  };
})();
