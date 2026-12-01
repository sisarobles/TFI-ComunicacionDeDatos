/* js/main.js - Coordinador de interfaz, eventos, validación y Web Serial API */
(function () {
  var state = {
    lastCapture: null,
    lastGenericWave: null,
    lastContactlessRes: null,
    serialPort: null,
    serialReader: null,
    serialKeepReading: false
  };

  function $(id) {
    return document.getElementById(id);
  }

  function showWarning(id, msg) {
    var el = $(id);
    if (!msg) {
      el.textContent = "";
      el.classList.add("hidden");
    } else {
      el.textContent = msg;
      el.classList.remove("hidden");
    }
  }

  // ---------------- TEMA CLARO / OSCURO ----------------
  function initThemeToggle() {
    var btn = $("btn-theme");
    btn.addEventListener("click", function () {
      var html = document.documentElement;
      var next = html.getAttribute("data-theme") === "dark" ? "light" : "dark";
      html.setAttribute("data-theme", next);
      btn.textContent = next === "dark" ? "☀ Modo Claro" : "☾ Modo Oscuro";
      redrawCanvases();
    });
  }

  function redrawCanvases() {
    if (state.lastGenericWave) {
      window.AppWaveform.drawGeneric(
        $("canvas-gen-signal"),
        state.lastGenericWave.wave,
        state.lastGenericWave.modulation
      );
    }
    if (state.lastContactlessRes) {
      var r = state.lastContactlessRes;
      window.AppWaveform.drawContactless($("canvas-cl-tx"), r.txSamples, r.frame.bits, r.symbols, r.direction, false, null);
      window.AppWaveform.drawContactless($("canvas-cl-rx"), r.rxSamples, r.rxBits, r.symbols, r.direction, true, r.frame.bits);
    }
  }

  // ---------------- PESTAÑAS ----------------
  function initTabs() {
    var btns = document.querySelectorAll(".tab-btn");
    btns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        btns.forEach(function (b) {
          b.classList.remove("active");
          b.setAttribute("aria-selected", "false");
        });
        document.querySelectorAll(".tab-panel").forEach(function (p) {
          p.classList.remove("active");
        });
        btn.classList.add("active");
        btn.setAttribute("aria-selected", "true");
        $(btn.getAttribute("data-target")).classList.add("active");
        redrawCanvases();
      });
    });
  }

  // ---------------- MODO 1: GENÉRICO ----------------
  function runGenericSimulation() {
    var message = $("gen-message").value;
    if (!message || !message.trim()) {
      showWarning("gen-warning", "Ingresá un mensaje para transmitir (por ejemplo: HOLA).");
      return;
    }

    var packetSize = parseInt($("gen-packet-size").value, 10);
    var lossPct = parseFloat($("gen-loss").value);
    var noisePct = parseFloat($("gen-noise").value);
    var latencyMs = parseFloat($("gen-latency").value);
    var modulation = $("gen-modulation").value;
    var errorCtrl = $("gen-error-ctrl").value;

    if (isNaN(packetSize) || packetSize < 1) {
      showWarning("gen-warning", "El tamaño del paquete debe ser un entero mayor o igual a 1.");
      return;
    }
    if (isNaN(lossPct) || lossPct < 0 || lossPct > 100) {
      showWarning("gen-warning", "La pérdida de paquetes debe estar entre 0% y 100%.");
      return;
    }
    if (isNaN(noisePct) || noisePct < 0 || noisePct > 100) {
      showWarning("gen-warning", "El ruido debe estar entre 0% y 100%.");
      return;
    }
    if (isNaN(latencyMs) || latencyMs < 0) {
      showWarning("gen-warning", "La latencia no puede ser negativa.");
      return;
    }

    showWarning("gen-warning", "");

    var created = window.AppPackets.createPackets(message, packetSize, errorCtrl);
    var config = {
      packetSize: packetSize,
      lossPct: lossPct,
      noisePct: noisePct,
      latencyMs: latencyMs,
      modulation: modulation,
      errorCtrl: errorCtrl
    };

    var processed = window.AppChannel.transmitPackets(created.packets, config);
    var rxMessage = window.AppPackets.reconstructMessage(processed);
    var metrics = window.AppMetrics.compute(processed);
    var rec = window.AppIntelligent.getRecommendation(config, metrics);

    var wave = window.AppModulation.generateGenericWaveform(created.allBits, modulation, 36);
    state.lastGenericWave = { wave: wave, modulation: modulation };
    window.AppWaveform.drawGeneric($("canvas-gen-signal"), wave, modulation);

    $("gen-tx-preview").textContent = message;
    $("gen-channel-preview").textContent = "Pérd. " + lossPct + "% · Ruido " + noisePct + "% · " + latencyMs + " ms";
    $("gen-rx-preview").textContent = rxMessage;

    $("m-sent").textContent = metrics.sent;
    $("m-ok").textContent = metrics.ok;
    $("m-lost").textContent = metrics.lost;
    $("m-rejected").textContent = metrics.rejected;
    $("m-undetected").textContent = metrics.undetected;
    $("m-ber").textContent = (metrics.ber * 100).toFixed(2) + "%";
    $("m-latency").textContent = metrics.avgLatency.toFixed(0) + " ms";
    $("m-delivery").textContent = metrics.deliveryRate.toFixed(1) + "%";
    $("m-efficiency").textContent = metrics.efficiency.toFixed(1) + "%";

    $("gen-recommendation").innerHTML = "<strong>Recomendación del sistema:</strong> " + rec;

    var tbody = $("gen-packets-tbody");
    tbody.innerHTML = processed.map(function (p) {
      var cls = p.status === "Correcto" ? "tag-ok" : (p.status === "Error no detectado" ? "tag-warn" : "tag-err");
      return "<tr>" +
        "<td>#" + p.id + "</td>" +
        "<td>" + p.seq + "</td>" +
        "<td>" + p.txBits + "</td>" +
        "<td>" + p.rxBits + "</td>" +
        "<td>" + p.dataBits + "</td>" +
        "<td><span class='tag " + cls + "'>" + p.status + "</span></td>" +
        "<td>" + (p.detectedError ? "Sí" : "No") + "</td>" +
        "<td>" + p.alteredBits + "</td>" +
        "<td>" + p.latency + " ms</td>" +
      "</tr>";
    }).join("");
  }

  // ---------------- MODO 2: CONTACTLESS ----------------
  function syncContactlessControls() {
    var frameType = $("cl-frame-type").value;
    var integritySel = $("cl-integrity");
    if (frameType === "short") {
      integritySel.value = "none";
      integritySel.disabled = true;
    } else {
      integritySel.disabled = false;
    }

    var channel = $("cl-channel").value;
    $("field-cl-p").classList.toggle("hidden", channel !== "bsc");
    $("field-cl-sigma").classList.toggle("hidden", channel !== "awgn");
    $("field-cl-dist").classList.toggle("hidden", channel !== "awgn");
  }

  function applyPreset() {
    var key = $("cl-preset").value;
    var preset = window.AppContactless.PRESETS[key];
    if (!preset) return;
    $("cl-bytes").value = preset.bytes;
    $("cl-frame-type").value = preset.frameType;
    $("cl-integrity").value = preset.integrity;
    $("cl-direction").value = preset.direction;
    syncContactlessControls();
  }

  function readContactlessConfig() {
    var parsed = window.AppContactless.parseHexBytes($("cl-bytes").value);
    if (parsed.error) {
      showWarning("cl-warning", parsed.error);
      return null;
    }

    var channel = $("cl-channel").value;
    var pPct = parseFloat($("cl-p").value);
    var sigma = parseFloat($("cl-sigma").value);
    var distanceCm = parseFloat($("cl-dist").value);
    var reps = parseInt($("cl-reps").value, 10);

    if (channel === "bsc" && (isNaN(pPct) || pPct < 0 || pPct > 100)) {
      showWarning("cl-warning", "La probabilidad p debe estar entre 0% y 100%.");
      return null;
    }
    if (channel === "awgn") {
      if (isNaN(sigma) || sigma < 0) {
        showWarning("cl-warning", "La desviación estándar σ no puede ser negativa.");
        return null;
      }
      if (isNaN(distanceCm) || distanceCm < 1 || distanceCm > 20) {
        showWarning("cl-warning", "La distancia debe estar entre 1 y 20 cm.");
        return null;
      }
    }
    if (isNaN(reps) || reps < 1 || reps > 20000) {
      showWarning("cl-warning", "Las repeticiones deben estar entre 1 y 20000.");
      return null;
    }

    showWarning("cl-warning", "");
    return {
      bytes: parsed.bytes,
      frameType: $("cl-frame-type").value,
      integrity: $("cl-integrity").value,
      direction: $("cl-direction").value,
      channel: channel,
      pPct: pPct,
      sigma: sigma,
      distanceCm: distanceCm,
      reps: reps
    };
  }

  function renderBitSequence(bits, refBits, groupSize) {
    var html = [];
    for (var i = 0; i < bits.length; i++) {
      if (i > 0 && groupSize && i % groupSize === 0) {
        html.push("<span class='bit-sep'>|</span>");
      }
      var isDiff = refBits && refBits[i] !== bits[i];
      if (isDiff) html.push("<span class='bit-err'>" + bits[i] + "</span>");
      else html.push(String(bits[i]));
    }
    return html.join("");
  }

  function runContactlessSimulation() {
    var cfg = readContactlessConfig();
    if (!cfg) return;

    var res = window.AppContactless.simulateSingle(cfg, true);
    res.direction = cfg.direction;
    state.lastContactlessRes = res;

    var badge = $("cl-result-badge");
    badge.className = "status-pill";
    if (res.check.outcome === "accepted") {
      badge.classList.add("status-ok");
      badge.textContent = "Trama aceptada";
    } else if (res.check.outcome === "undetected") {
      badge.classList.add("status-warn");
      badge.textContent = "Aceptada con error no detectado";
    } else {
      badge.classList.add("status-err");
      badge.textContent = "Trama rechazada";
    }

    $("cl-out-crc").textContent = res.frame.crcBytes
      ? window.AppContactless.formatHex(res.frame.crcBytes)
      : "No aplica";
    $("cl-out-eff").textContent = res.frame.efficiency.toFixed(1) + "% (" + res.frame.usefulBits + "/" + res.frame.totalBits + " b)";
    $("cl-out-biterr").textContent = res.check.bitErrors + " / " + res.frame.totalBits;
    $("cl-out-time").textContent = res.frame.durationUs.toFixed(1) + " µs";

    $("cl-out-tx-bytes").textContent = window.AppContactless.formatHex(res.frame.txBytes);
    $("cl-out-rx-bytes").textContent = window.AppContactless.formatHex(res.check.recoveredBytes);
    $("cl-out-coding-name").textContent = cfg.direction === "reader_to_card" ? "Miller modificado" : "Manchester";
    $("cl-out-symbols").textContent = res.symbols.join(" ");

    var grp = res.frame.frameType === "short" ? 7 : (res.frame.integrity === "none" ? 8 : 9);
    $("cl-out-tx-bits").innerHTML = renderBitSequence(res.frame.bits, null, grp);
    $("cl-out-rx-bits").innerHTML = renderBitSequence(res.rxBits, res.frame.bits, grp);
    $("cl-out-diag").textContent = res.check.diagnosis;

    window.AppWaveform.drawContactless($("canvas-cl-tx"), res.txSamples, res.frame.bits, res.symbols, cfg.direction, false, null);
    window.AppWaveform.drawContactless($("canvas-cl-rx"), res.rxSamples, res.rxBits, res.symbols, cfg.direction, true, res.frame.bits);

    // Estadísticas sobre N repeticiones
    var stats = window.AppContactless.runStatistics(cfg, cfg.reps);
    $("cl-stats-n").textContent = stats.reps;
    $("cl-stat-ber").textContent = (stats.ber * 100).toFixed(3) + "%";
    $("cl-stat-acc").textContent = stats.acceptedPct.toFixed(2) + "%";
    $("cl-stat-rej").textContent = stats.rejectedPct.toFixed(2) + "%";
    $("cl-stat-und").textContent = stats.undetectedPct.toFixed(2) + "%";
    $("cl-stat-clean").textContent = stats.cleanPct.toFixed(2) + "%";
    $("cl-stat-theory").textContent = stats.theoryNoErrorPct !== null
      ? stats.theoryNoErrorPct.toFixed(2) + "%"
      : "N/A (AWGN)";
  }

  function runIntegrityComparison() {
    var cfg = readContactlessConfig();
    if (!cfg) return;
    if (cfg.frameType === "short") {
      showWarning("cl-warning", "La comparación de controles aplica sobre tramas estándar (cambiando automáticamente a formato estándar para evaluar las 3 opciones).");
    }
    var rows = window.AppContactless.compareIntegrityControls(cfg, cfg.reps);
    $("cl-compare-tbody").innerHTML = rows.map(function (r) {
      return "<tr>" +
        "<td style='font-family:var(--sans);font-weight:600'>" + r.label + "</td>" +
        "<td>" + r.bitsPerFrame + "</td>" +
        "<td>" + r.efficiency.toFixed(1) + "%</td>" +
        "<td>" + (r.ber * 100).toFixed(3) + "%</td>" +
        "<td>" + r.acceptedPct.toFixed(2) + "%</td>" +
        "<td>" + r.rejectedPct.toFixed(2) + "%</td>" +
        "<td>" + r.undetectedPct.toFixed(2) + "%</td>" +
      "</tr>";
    }).join("");
  }

  // ---------------- CAPTURAS REALES DE HARDWARE ----------------
  function analyzeHardwareCapture() {
    var raw = $("hw-capture-input").value;
    var parsed = window.AppContactless.parseHardwareCapture(raw);
    state.lastCapture = parsed;

    if (!parsed.events.length) {
      showWarning("hw-warning", "No se detectaron líneas válidas. Usá el formato: evento,datos,tiempo_us (por ejemplo WUPA->ATQA,04 00,1180).");
      $("btn-hw-build-select").disabled = true;
      return;
    }
    showWarning("hw-warning", "");

    var html = "<h3>Resumen del intercambio capturado</h3><dl class='hw-kv'>";
    html += "<dt>Eventos:</dt><dd>" + parsed.events.length + " registrados</dd>";
    if (parsed.atqa) {
      // WUPA (7 bits) + ATQA (2 bytes * 9 bits = 18 bits) -> ~25 bits en aire ≈ 236 us
      var theoAtqa = (25 * window.AppContactless.BIT_DURATION_US).toFixed(0);
      html += "<dt>ATQA:</dt><dd>" + parsed.atqa.data + (parsed.atqa.timeUs !== null ? " (" + parsed.atqa.timeUs + " µs real · ~" + theoAtqa + " µs aire)" : "") + "</dd>";
    }
    if (parsed.uid) {
      html += "<dt>UID:</dt><dd>" + parsed.uid.data + (parsed.uid.timeUs !== null ? " (" + parsed.uid.timeUs + " µs real)" : "") + "</dd>";
    }
    if (parsed.sak) {
      html += "<dt>SAK:</dt><dd>" + parsed.sak.data + "</dd>";
    }
    if (parsed.selectInfo) {
      html += "<dt>SELECT (" + parsed.selectInfo.cascade + "):</dt><dd>" + parsed.selectInfo.dataHex + "</dd>";
      html += "<dt>CRC_A (simulador):</dt><dd>" + parsed.selectInfo.crcHex + "</dd>";
    }
    if (parsed.hwCrcSelect) {
      var match = parsed.selectInfo && (parsed.hwCrcSelect === parsed.selectInfo.crcHex);
      var badge = match
        ? "<span class='tag tag-ok'>COINCIDE CON CHIP RC522</span>"
        : "<span class='tag tag-warn'>DIFIERE DEL SIMULADOR</span>";
      html += "<dt>CRC_A (chip RC522):</dt><dd>" + parsed.hwCrcSelect + " " + badge + "</dd>";
    }
    html += "</dl>";

    html += "<p class='muted' style='margin:0;font-size:0.82rem'>Nota: los tiempos medidos en el Arduino incluyen bus SPI y ejecución de la biblioteca, por eso superan el tiempo teórico en el aire a 106 kbit/s (~85 µs por byte con paridad).</p>";
    $("hw-summary-box").innerHTML = html;

    $("btn-hw-build-select").disabled = !parsed.selectInfo;
  }

  function buildSelectFromCapture() {
    if (!state.lastCapture || !state.lastCapture.selectInfo) return;
    var info = state.lastCapture.selectInfo;
    $("cl-preset").value = "custom";
    $("cl-bytes").value = info.dataHex;
    $("cl-frame-type").value = "standard";
    $("cl-integrity").value = "parity_crc";
    $("cl-direction").value = "reader_to_card";
    syncContactlessControls();
    runContactlessSimulation();
  }

  // ---------------- WEB SERIAL API (CONEXIÓN DIRECTA USB) ----------------
  function setSerialStatus(text, type) {
    var el = $("serial-status");
    el.textContent = text;
    el.className = "status-pill status-" + type;
  }

  async function connectArduinoSerial() {
    if (!("serial" in navigator)) {
      showWarning("hw-warning", "Este navegador no soporta Web Serial API. Usá Google Chrome o Microsoft Edge (o copiá y pegá desde el Monitor Serie del Arduino IDE).");
      return;
    }
    if (window.location.protocol === "file:") {
      showWarning("hw-warning", "Para conectar por USB directo abrí el proyecto con un servidor local (ej. Live Server de VS Code o 'python -m http.server'). Mientras tanto podés copiar y pegar desde el Monitor Serie.");
      return;
    }

    try {
      showWarning("hw-warning", "");
      var port = await navigator.serial.requestPort();
      await port.open({ baudRate: 115200 });
      state.serialPort = port;
      state.serialKeepReading = true;

      setSerialStatus("Arduino conectado (115200)", "ok");
      $("btn-serial-connect").classList.add("hidden");
      $("btn-serial-disconnect").classList.remove("hidden");

      var decoder = new TextDecoderStream();
      port.readable.pipeTo(decoder.writable).catch(function () {});
      var reader = decoder.readable.getReader();
      state.serialReader = reader;

      var buffer = "";
      var currentBlock = [];

      while (state.serialKeepReading) {
        var chunk = await reader.read();
        if (chunk.done) break;
        buffer += chunk.value;
        var lines = buffer.split(/\r?\n/);
        buffer = lines.pop();

        for (var i = 0; i < lines.length; i++) {
          var line = lines[i].trim();
          if (!line) {
            if (currentBlock.length > 0) {
              $("hw-capture-input").value = currentBlock.join("\n");
              analyzeHardwareCapture();
              currentBlock = [];
            }
          } else if (line.indexOf("WUPA->ATQA,") === 0) {
            currentBlock = [line];
          } else if (currentBlock.length > 0 || line.indexOf("#") === 0) {
            currentBlock.push(line);
          }
        }
      }
    } catch (err) {
      if (err && err.name !== "NotFoundError") {
        showWarning("hw-warning", "Error al conectar por USB: " + err.message + " (asegurate de cerrar el Monitor Serie del Arduino IDE antes de conectar).");
      }
      await disconnectArduinoSerial();
    }
  }

  async function disconnectArduinoSerial() {
    state.serialKeepReading = false;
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
    setSerialStatus("USB desconectado", "idle");
    $("btn-serial-connect").classList.remove("hidden");
    $("btn-serial-disconnect").classList.add("hidden");
  }

  // ---------------- INICIALIZACIÓN ----------------
  document.addEventListener("DOMContentLoaded", function () {
    initThemeToggle();
    initTabs();

    $("btn-gen-run").addEventListener("click", runGenericSimulation);

    $("cl-preset").addEventListener("change", applyPreset);
    $("cl-frame-type").addEventListener("change", syncContactlessControls);
    $("cl-channel").addEventListener("change", syncContactlessControls);
    $("cl-bytes").addEventListener("input", function () {
      $("cl-preset").value = "custom";
    });
    $("btn-cl-run").addEventListener("click", runContactlessSimulation);
    $("btn-cl-compare").addEventListener("click", runIntegrityComparison);

    $("btn-hw-parse").addEventListener("click", analyzeHardwareCapture);
    $("btn-hw-build-select").addEventListener("click", buildSelectFromCapture);
    $("btn-hw-sample").addEventListener("click", function () {
      $("hw-capture-input").value =
        "WUPA->ATQA,04 00,1180\n" +
        "UID,12 34 56 78,2300\n" +
        "SAK,08,\n" +
        "# SELECT CL1 (datos): 93 70 12 34 56 78 08\n" +
        "# CRC_A (chip RC522): 3C A2";
      analyzeHardwareCapture();
    });
    $("btn-hw-clear").addEventListener("click", function () {
      $("hw-capture-input").value = "";
      state.lastCapture = null;
      $("btn-hw-build-select").disabled = true;
      $("hw-summary-box").innerHTML = "<h3>Resumen del intercambio capturado</h3><p class='muted'>Aún no se analizaron capturas.</p>";
      showWarning("hw-warning", "");
    });

    $("btn-serial-connect").addEventListener("click", connectArduinoSerial);
    $("btn-serial-disconnect").addEventListener("click", disconnectArduinoSerial);

    // Estado inicial listo para mostrar
    syncContactlessControls();
    runGenericSimulation();
    runContactlessSimulation();
  });
})();
