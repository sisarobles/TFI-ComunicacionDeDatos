/* js/app.js
   Demo en vivo de Control de Acceso (Llavero) y Pago Contactless (Tarjeta)
   Compatible 100% con el sketch lector_rc522.ino a 115200 baudios.
*/
(function () {
  var STORAGE_KEY = "rfid_demo_config_v1";

  var state = {
    keyfobUid: "",
    cardUid: "",
    accessUser: "Personal Autorizado",
    balance: 50000,
    soundOn: true,
    pairingTarget: null, // 'keyfob' | 'card' | null
    serialPort: null,
    serialReader: null,
    serialActive: false,
    accessTimer: null,
    payTimer: null,
    logs: []
  };

  function $(id) {
    return document.getElementById(id);
  }

  function normalizeUid(raw) {
    return (raw || "")
      .trim()
      .toUpperCase()
      .replace(/[^0-9A-F\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function formatARS(num) {
    var val = Number(num) || 0;
    return "$ " + val.toLocaleString("es-AR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function currentTimeStr() {
    return new Date().toLocaleTimeString("es-AR", { hour12: false });
  }

  // ---------------- PERSISTENCIA ----------------
  function loadState() {
    try {
      var saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (saved) {
        state.keyfobUid = normalizeUid(saved.keyfobUid || "");
        state.cardUid = normalizeUid(saved.cardUid || "");
        state.accessUser = saved.accessUser || "Personal Autorizado";
        if (typeof saved.balance === "number") state.balance = saved.balance;
      }
    } catch (e) {}
    $("input-keyfob-uid").value = state.keyfobUid;
    $("input-card-uid").value = state.cardUid;
    $("input-access-user").value = state.accessUser;
    updateBalanceUI();
    updateAmountDisplay();
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        keyfobUid: state.keyfobUid,
        cardUid: state.cardUid,
        accessUser: state.accessUser,
        balance: state.balance
      }));
    } catch (e) {}
  }

  // ---------------- SONIDOS WEB AUDIO ----------------
  var audioCtx = null;
  function getAudioCtx() {
    if (!audioCtx) {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(function () {});
    }
    return audioCtx;
  }

  function playTone(freq, startOffset, duration, type, gainVal) {
    if (!state.soundOn) return;
    var ctx = getAudioCtx();
    if (!ctx) return;
    var now = ctx.currentTime + startOffset;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal || 0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  function soundAccessGranted() {
    playTone(880, 0, 0.11, "triangle", 0.15);
    playTone(1318.5, 0.12, 0.22, "triangle", 0.16);
  }

  function soundPaymentApproved() {
    // Beep clasico de terminal POS contactless
    playTone(1760, 0, 0.09, "sine", 0.13);
    playTone(2349.3, 0.1, 0.24, "sine", 0.15);
  }

  function soundDenied() {
    playTone(220, 0, 0.16, "sawtooth", 0.11);
    playTone(175, 0.18, 0.24, "sawtooth", 0.11);
  }

  // ---------------- BANNER ----------------
  function showBanner(msg, type, actionsHtml) {
    var banner = $("live-banner");
    banner.className = "banner" + (type ? " banner-" + type : "");
    $("banner-message").innerHTML = msg;
    $("banner-actions").innerHTML = actionsHtml || "";
    banner.classList.remove("hidden");
  }

  function hideBanner() {
    $("live-banner").classList.add("hidden");
  }

  // ---------------- UI AUXILIARES ----------------
  function updateBalanceUI() {
    $("card-balance").textContent = formatARS(state.balance);
  }

  function updateAmountDisplay() {
    var amount = parseFloat($("input-amount").value);
    if (isNaN(amount) || amount <= 0) amount = 0;
    $("pos-amount-display").textContent = formatARS(amount);
  }

  function setPill(id, text, cls) {
    var el = $(id);
    el.textContent = text;
    el.className = "status-pill status-" + cls;
  }

  function appendLog(entry) {
    state.logs.unshift(entry);
    if (state.logs.length > 25) state.logs.pop();
    var tbody = $("log-tbody");
    tbody.innerHTML = state.logs.map(function (item) {
      return "<tr>" +
        "<td>" + item.time + "</td>" +
        "<td><span class='tag " + item.tagClass + "'>" + item.action + "</span></td>" +
        "<td>" + item.uid + "</td>" +
        "<td style='font-family:var(--sans)'>" + item.detail + "</td>" +
        "<td>" + (item.timeUs !== null ? item.timeUs + " µs" : "Simulado") + "</td>" +
        "<td>" + (item.crc || "—") + "</td>" +
      "</tr>";
    }).join("");
  }

  // ---------------- ANIMACIÓN 1: ACCESO AUTORIZADO / DENEGADO ----------------
  function resetAccessVisual() {
    var card = $("card-access");
    var stage = $("stage-access");
    card.classList.remove("state-ok", "state-err", "state-reading");
    stage.classList.remove("pulsing", "ok-glow", "err-glow", "tap-active");
    setPill("access-badge", "Puerta cerrada", "idle");
    $("access-title").textContent = "Acerque el llavero al lector";
    $("access-subtitle").textContent = "Esperando señal de 13,56 MHz...";
  }

  function triggerAccessGranted(meta) {
    clearTimeout(state.accessTimer);
    resetAccessVisual();

    var card = $("card-access");
    var stage = $("stage-access");
    var user = $("input-access-user").value.trim() || "Personal Autorizado";

    card.classList.add("state-reading");
    stage.classList.add("pulsing", "tap-active");
    setPill("access-badge", "Verificando UID...", "warn");
    $("access-title").textContent = "Leyendo llavero RFID...";
    $("access-subtitle").textContent = "UID: " + meta.uid;

    setTimeout(function () {
      card.classList.remove("state-reading");
      card.classList.add("state-ok");
      stage.classList.remove("pulsing");
      stage.classList.add("ok-glow");
      setPill("access-badge", "Puerta abierta", "ok");
      $("access-title").textContent = "ACCESO AUTORIZADO";
      $("access-subtitle").textContent = "Bienvenido/a, " + user + " · UID " + meta.uid;
      soundAccessGranted();

      $("access-telemetry").innerHTML =
        "Última trama: <strong>ATQA=" + (meta.atqa || "04 00") +
        " · UID=" + meta.uid +
        " · SAK=" + (meta.sak || "08") +
        (meta.crc ? " · CRC_A=" + meta.crc : "") +
        (meta.timeUs !== null ? " · " + meta.timeUs + " µs" : " · prueba") +
        "</strong>";

      appendLog({
        time: currentTimeStr(),
        action: "Acceso autorizado",
        tagClass: "tag-ok",
        uid: meta.uid,
        detail: user,
        timeUs: meta.timeUs,
        crc: meta.crc
      });

      state.accessTimer = setTimeout(resetAccessVisual, 3600);
    }, 420);
  }

  function triggerAccessDenied(meta) {
    clearTimeout(state.accessTimer);
    resetAccessVisual();

    var card = $("card-access");
    var stage = $("stage-access");

    card.classList.add("state-err");
    stage.classList.add("err-glow", "tap-active");
    setPill("access-badge", "Acceso denegado", "err");
    $("access-title").textContent = "ACCESO DENEGADO";
    $("access-subtitle").textContent = "Tag no registrado · UID " + meta.uid;
    soundDenied();

    $("access-telemetry").innerHTML =
      "Tag desconocido: <strong>UID=" + meta.uid +
      (meta.atqa ? " · ATQA=" + meta.atqa : "") +
      (meta.timeUs !== null ? " · " + meta.timeUs + " µs" : "") +
      "</strong>";

    appendLog({
      time: currentTimeStr(),
      action: "Acceso denegado",
      tagClass: "tag-err",
      uid: meta.uid,
      detail: "UID no vinculado",
      timeUs: meta.timeUs,
      crc: meta.crc
    });

    // Ofrecer asignar con un clic
    showBanner(
      "Se detectó el UID <strong>" + meta.uid + "</strong> pero todavía no está vinculado.",
      "warn",
      "<button class='btn btn-secondary btn-sm' type='button' id='quick-assign-keyfob'>Asignar como Llavero (Acceso)</button>" +
      "<button class='btn btn-primary btn-sm' type='button' id='quick-assign-card'>Asignar como Tarjeta (Pago)</button>"
    );

    var btnK = $("quick-assign-keyfob");
    var btnC = $("quick-assign-card");
    if (btnK) {
      btnK.addEventListener("click", function () {
        assignKeyfobUid(meta.uid);
        hideBanner();
        triggerAccessGranted(meta);
      });
    }
    if (btnC) {
      btnC.addEventListener("click", function () {
        assignCardUid(meta.uid);
        hideBanner();
        triggerPayment(meta);
      });
    }

    state.accessTimer = setTimeout(resetAccessVisual, 3400);
  }

  // ---------------- ANIMACIÓN 2: PAGO CONTACTLESS ----------------
  function resetPaymentVisual() {
    var card = $("card-payment");
    var stage = $("stage-payment");
    card.classList.remove("state-ok", "state-err", "state-reading");
    stage.classList.remove("pulsing", "ok-glow", "err-glow", "tap-active");
    setPill("pay-badge", "Listo para cobrar", "idle");
    updateAmountDisplay();
    $("pos-msg").textContent = "Acerque su tarjeta";
  }

  function triggerPayment(meta) {
    clearTimeout(state.payTimer);
    resetPaymentVisual();

    var amount = parseFloat($("input-amount").value);
    if (isNaN(amount) || amount <= 0) amount = 4500;

    var card = $("card-payment");
    var stage = $("stage-payment");
    $("card-visual-uid").textContent = "UID " + meta.uid;

    card.classList.add("state-reading");
    stage.classList.add("pulsing", "tap-active");
    setPill("pay-badge", "Comunicando RF...", "warn");
    $("pos-amount-display").textContent = formatARS(amount);
    $("pos-msg").textContent = "Validando trama + CRC_A...";

    setTimeout(function () {
      stage.classList.remove("pulsing");
      card.classList.remove("state-reading");

      if (state.balance < amount) {
        card.classList.add("state-err");
        stage.classList.add("err-glow");
        setPill("pay-badge", "Saldo insuficiente", "err");
        $("pos-msg").textContent = "SALDO INSUFICIENTE";
        soundDenied();

        appendLog({
          time: currentTimeStr(),
          action: "Pago rechazado",
          tagClass: "tag-err",
          uid: meta.uid,
          detail: "Saldo insuficiente (" + formatARS(amount) + ")",
          timeUs: meta.timeUs,
          crc: meta.crc
        });

        state.payTimer = setTimeout(resetPaymentVisual, 3500);
        return;
      }

      state.balance -= amount;
      saveState();
      updateBalanceUI();

      card.classList.add("state-ok");
      stage.classList.add("ok-glow");
      setPill("pay-badge", "Pago aprobado", "ok");
      $("pos-msg").textContent = "PAGO APROBADO · Gracias";
      soundPaymentApproved();

      $("pay-telemetry").innerHTML =
        "Última trama: <strong>ATQA=" + (meta.atqa || "04 00") +
        " · UID=" + meta.uid +
        " · SAK=" + (meta.sak || "08") +
        (meta.crc ? " · CRC_A=" + meta.crc : "") +
        (meta.timeUs !== null ? " · " + meta.timeUs + " µs" : " · prueba") +
        "</strong>";

      appendLog({
        time: currentTimeStr(),
        action: "Pago aprobado",
        tagClass: "tag-blue",
        uid: meta.uid,
        detail: formatARS(amount) + " (Saldo: " + formatARS(state.balance) + ")",
        timeUs: meta.timeUs,
        crc: meta.crc
      });

      state.payTimer = setTimeout(resetPaymentVisual, 3800);
    }, 620);
  }

  // ---------------- VINCULACIÓN Y ENRUTAMIENTO ----------------
  function assignKeyfobUid(uid) {
    state.keyfobUid = normalizeUid(uid);
    $("input-keyfob-uid").value = state.keyfobUid;
    saveState();
  }

  function assignCardUid(uid) {
    state.cardUid = normalizeUid(uid);
    $("input-card-uid").value = state.cardUid;
    saveState();
  }

  function startPairing(target) {
    state.pairingTarget = target;
    var label = target === "keyfob"
      ? "el <strong>llavero azul</strong> (Control de Acceso)"
      : "la <strong>tarjeta blanca</strong> (Pago Contactless)";
    showBanner(
      "Modo vinculación activo: acercá ahora " + label + " al lector RC522.",
      "ok",
      "<button class='btn btn-ghost btn-sm' type='button' id='btn-cancel-pair'>Cancelar</button>"
    );
    var cancelBtn = $("btn-cancel-pair");
    if (cancelBtn) {
      cancelBtn.addEventListener("click", function () {
        state.pairingTarget = null;
        hideBanner();
      });
    }
  }

  function handleDetectedTag(meta) {
    if (!meta || !meta.uid) return;

    if (state.pairingTarget === "keyfob") {
      assignKeyfobUid(meta.uid);
      state.pairingTarget = null;
      showBanner("Llavero vinculado correctamente: <strong>" + meta.uid + "</strong>.", "ok");
      setTimeout(hideBanner, 3000);
      triggerAccessGranted(meta);
      return;
    }

    if (state.pairingTarget === "card") {
      assignCardUid(meta.uid);
      state.pairingTarget = null;
      showBanner("Tarjeta de pago vinculada correctamente: <strong>" + meta.uid + "</strong>.", "ok");
      setTimeout(hideBanner, 3000);
      triggerPayment(meta);
      return;
    }

    if (state.keyfobUid && meta.uid === state.keyfobUid) {
      hideBanner();
      triggerAccessGranted(meta);
    } else if (state.cardUid && meta.uid === state.cardUid) {
      hideBanner();
      triggerPayment(meta);
    } else {
      triggerAccessDenied(meta);
    }
  }

  // ---------------- PARSER DE SALIDA DEL ARDUINO ----------------
  function parseArduinoBlock(text) {
    var lines = (text || "").split(/\r?\n/);
    var meta = { atqa: null, uid: null, sak: null, crc: null, timeUs: null };

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;

      if (line.charAt(0) === "#") {
        var mCrc = line.match(/CRC_A\s*\(chip RC522\)\s*:\s*([0-9a-fA-F\s]+)/i);
        if (mCrc) meta.crc = mCrc[1].trim().toUpperCase();
        continue;
      }

      if (line.indexOf(",") === -1) continue;
      var parts = line.split(",");
      var ev = (parts[0] || "").trim().toUpperCase();
      var data = normalizeUid(parts[1] || "");
      var tRaw = (parts[2] || "").trim();
      var tNum = tRaw !== "" && !isNaN(Number(tRaw)) ? Number(tRaw) : null;

      if (ev.indexOf("ATQA") !== -1) meta.atqa = data;
      else if (ev === "UID") {
        meta.uid = data;
        if (tNum !== null) meta.timeUs = tNum;
      } else if (ev === "SAK") {
        meta.sak = data;
      }
    }
    return meta.uid ? meta : null;
  }

  // ---------------- WEB SERIAL API ----------------
  async function connectSerial() {
    if (!("serial" in navigator)) {
      showBanner("Este navegador no soporta Web Serial API. Usá Google Chrome o Microsoft Edge.", "err");
      return;
    }
    if (window.location.protocol === "file:") {
      showBanner("Abrí esta carpeta con Live Server (VS Code) o 'python -m http.server 8000' para usar el USB directo. Igual podés probar con los botones o el Plan B manual.", "warn");
      return;
    }

    try {
      hideBanner();
      var port = await navigator.serial.requestPort();
      await port.open({ baudRate: 115200 });
      state.serialPort = port;
      state.serialActive = true;

      setPill("serial-status", "Arduino conectado (115200)", "ok");
      $("btn-connect").classList.add("hidden");
      $("btn-disconnect").classList.remove("hidden");

      var decoder = new TextDecoderStream();
      port.readable.pipeTo(decoder.writable).catch(function () {});
      var reader = decoder.readable.getReader();
      state.serialReader = reader;

      var buffer = "";
      var blockLines = [];

      while (state.serialActive) {
        var result = await reader.read();
        if (result.done) break;
        buffer += result.value;
        var lines = buffer.split(/\r?\n/);
        buffer = lines.pop();

        for (var i = 0; i < lines.length; i++) {
          var line = lines[i].trim();
          if (!line) {
            if (blockLines.length > 0) {
              var parsed = parseArduinoBlock(blockLines.join("\n"));
              if (parsed) handleDetectedTag(parsed);
              blockLines = [];
            }
          } else {
            if (line.indexOf("WUPA->ATQA,") === 0 && blockLines.length > 0) {
              var prevParsed = parseArduinoBlock(blockLines.join("\n"));
              if (prevParsed) handleDetectedTag(prevParsed);
              blockLines = [line];
            } else {
              blockLines.push(line);
            }
          }
        }
      }
    } catch (err) {
      if (err && err.name !== "NotFoundError") {
        showBanner("No se pudo abrir el puerto USB: " + err.message + " (cerrá el Monitor Serie del Arduino IDE antes de conectar).", "err");
      }
      await disconnectSerial();
    }
  }

  async function disconnectSerial() {
    state.serialActive = false;
    try {
      if (state.serialReader) {
        await state.serialReader.cancel();
        state.serialReader = null;
      }
      if (state.serialPort) {
        await state.serialPort.close();
        state.serialPort = null;
      }
    } catch (e) {}
    setPill("serial-status", "USB desconectado", "idle");
    $("btn-connect").classList.remove("hidden");
    $("btn-disconnect").classList.add("hidden");
  }

  // ---------------- EVENTOS DE INTERFAZ ----------------
  document.addEventListener("DOMContentLoaded", function () {
    loadState();

    $("btn-connect").addEventListener("click", connectSerial);
    $("btn-disconnect").addEventListener("click", disconnectSerial);

    $("btn-sound").addEventListener("click", function () {
      state.soundOn = !state.soundOn;
      $("btn-sound").textContent = state.soundOn ? "🔊 Sonido: ON" : "🔇 Sonido: OFF";
    });

    $("btn-theme").addEventListener("click", function () {
      var html = document.documentElement;
      var next = html.getAttribute("data-theme") === "dark" ? "light" : "dark";
      html.setAttribute("data-theme", next);
      $("btn-theme").textContent = next === "dark" ? "☀ Modo Claro" : "☾ Modo Oscuro";
    });

    $("input-keyfob-uid").addEventListener("change", function () {
      assignKeyfobUid($("input-keyfob-uid").value);
    });

    $("input-card-uid").addEventListener("change", function () {
      assignCardUid($("input-card-uid").value);
    });

    $("input-access-user").addEventListener("input", function () {
      state.accessUser = $("input-access-user").value;
      saveState();
    });

    $("input-amount").addEventListener("input", updateAmountDisplay);

    document.querySelectorAll(".chip-btn[data-amount]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        $("input-amount").value = btn.getAttribute("data-amount");
        updateAmountDisplay();
      });
    });

    $("btn-recharge").addEventListener("click", function () {
      state.balance += 25000;
      saveState();
      updateBalanceUI();
    });

    $("btn-pair-keyfob").addEventListener("click", function () {
      startPairing("keyfob");
    });

    $("btn-pair-card").addEventListener("click", function () {
      startPairing("card");
    });

    $("btn-sim-access").addEventListener("click", function () {
      var uid = state.keyfobUid || "A3 4F 19 2B";
      triggerAccessGranted({ atqa: "04 00", uid: uid, sak: "08", crc: "8A 1F", timeUs: null });
    });

    $("btn-sim-denied").addEventListener("click", function () {
      triggerAccessDenied({ atqa: "04 00", uid: "FF 01 9C 44", sak: "08", crc: null, timeUs: null });
    });

    $("btn-sim-pay").addEventListener("click", function () {
      var uid = state.cardUid || "12 34 56 78";
      triggerPayment({ atqa: "04 00", uid: uid, sak: "08", crc: "3C A2", timeUs: null });
    });

    $("btn-clear-log").addEventListener("click", function () {
      state.logs = [];
      $("log-tbody").innerHTML = "<tr><td colspan='6' class='muted'>Historial vacío.</td></tr>";
    });

    $("btn-manual-trigger").addEventListener("click", function () {
      var parsed = parseArduinoBlock($("manual-serial-input").value);
      if (!parsed) {
        showBanner("No se encontró una línea 'UID,...' válida en el texto pegado.", "warn");
        return;
      }
      handleDetectedTag(parsed);
    });
  });
})();
