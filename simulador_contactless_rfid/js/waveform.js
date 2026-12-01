/* js/waveform.js - Dibujo de señales simplificadas en Canvas */
window.AppWaveform = (function () {
  function getColors() {
    var isLight = document.documentElement.getAttribute("data-theme") === "light";
    return {
      bg: isLight ? "#faf9fd" : "#080711",
      grid: isLight ? "rgba(109, 40, 217, 0.13)" : "rgba(188, 142, 250, 0.14)",
      axis: isLight ? "rgba(24, 20, 36, 0.25)" : "rgba(243, 241, 250, 0.22)",
      lineTx: isLight ? "#6d28d9" : "#bc8efa",
      lineRx: isLight ? "#047857" : "#3ddc97",
      lineErr: isLight ? "#be123c" : "#fb7185",
      label: isLight ? "#3f3858" : "#c7c0df"
    };
  }

  function clearCanvas(canvas, colors) {
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return ctx;
  }

  function drawGeneric(canvas, waveData, modulation) {
    var colors = getColors();
    var ctx = clearCanvas(canvas, colors);
    var w = canvas.width;
    var h = canvas.height;
    var padX = 24;
    var padTop = 30;
    var padBot = 24;
    var plotW = w - padX * 2;
    var plotH = h - padTop - padBot;
    var midY = padTop + plotH / 2;

    var bits = waveData.bits;
    var samples = waveData.samples;
    if (!bits.length) return;

    var bitW = plotW / bits.length;

    // Grilla y etiquetas de bits
    ctx.font = "600 12px monospace";
    ctx.textAlign = "center";
    for (var i = 0; i < bits.length; i++) {
      var x = padX + i * bitW;
      ctx.strokeStyle = colors.grid;
      ctx.beginPath();
      ctx.moveTo(x, padTop);
      ctx.lineTo(x, h - padBot);
      ctx.stroke();

      ctx.fillStyle = colors.label;
      ctx.fillText(bits[i], x + bitW / 2, 18);
    }

    // Eje central
    ctx.strokeStyle = colors.axis;
    ctx.beginPath();
    ctx.moveTo(padX, midY);
    ctx.lineTo(w - padX, midY);
    ctx.stroke();

    // Forma de onda
    ctx.strokeStyle = colors.lineTx;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (var s = 0; s < samples.length; s++) {
      var px = padX + (s / (samples.length - 1)) * plotW;
      var py = midY - samples[s] * (plotH * 0.42);
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    ctx.fillStyle = colors.label;
    ctx.textAlign = "left";
    ctx.font = "11px sans-serif";
    ctx.fillText("Modulación: " + modulation + " (" + bits.length + " bits mostrados)", padX, h - 7);
  }

  function drawContactless(canvas, samples, bits, symbols, direction, isRx, txBitsRef) {
    var colors = getColors();
    var ctx = clearCanvas(canvas, colors);
    var w = canvas.width;
    var h = canvas.height;
    var padX = 22;
    var padTop = 34;
    var padBot = 24;
    var plotW = w - padX * 2;
    var plotH = h - padTop - padBot;

    var spb = window.AppContactless.SAMPLES_PER_BIT;
    var maxBits = Math.min(bits.length, 18);
    if (!maxBits || !samples) return;

    var totalSamples = maxBits * spb;
    var bitW = plotW / maxBits;

    // Autoescala vertical suave
    var maxAbs = 1.0;
    for (var j = 0; j < totalSamples; j++) {
      var a = Math.abs(samples[j]);
      if (a > maxAbs) maxAbs = a;
    }

    // Grilla y etiquetas
    ctx.font = "600 11px monospace";
    ctx.textAlign = "center";
    for (var i = 0; i < maxBits; i++) {
      var x = padX + i * bitW;
      ctx.strokeStyle = colors.grid;
      ctx.beginPath();
      ctx.moveTo(x, padTop);
      ctx.lineTo(x, h - padBot);
      ctx.stroke();

      var hasErr = isRx && txBitsRef && txBitsRef[i] !== bits[i];
      ctx.fillStyle = hasErr ? colors.lineErr : colors.label;
      var lbl = String(bits[i]) + (symbols && !isRx ? " (" + symbols[i] + ")" : "");
      ctx.fillText(lbl, x + bitW / 2, 16);
    }

    var isReader = direction === "reader_to_card";
    var zeroY = isReader ? (h - padBot - plotH * 0.15) : (padTop + plotH / 2);

    ctx.strokeStyle = colors.axis;
    ctx.beginPath();
    ctx.moveTo(padX, zeroY);
    ctx.lineTo(w - padX, zeroY);
    ctx.stroke();

    ctx.strokeStyle = isRx ? colors.lineRx : colors.lineTx;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (var s = 0; s < totalSamples; s++) {
      var px = padX + (s / (totalSamples - 1)) * plotW;
      var py;
      if (isReader) {
        py = zeroY - (samples[s] / maxAbs) * (plotH * 0.72);
      } else {
        py = zeroY - (samples[s] / maxAbs) * (plotH * 0.42);
      }
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    ctx.fillStyle = colors.label;
    ctx.textAlign = "left";
    ctx.font = "11px sans-serif";
    var caption = isReader
      ? "Envolvente ASK 100% / Miller modificado (primeros " + maxBits + " bits)"
      : "Subportadora 847 kHz / Manchester (primeros " + maxBits + " bits)";
    ctx.fillText(caption, padX, h - 7);
  }

  return {
    drawGeneric: drawGeneric,
    drawContactless: drawContactless
  };
})();
