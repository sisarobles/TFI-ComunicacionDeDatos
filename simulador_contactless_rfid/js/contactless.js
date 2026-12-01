/* js/contactless.js
   Implementación ISO/IEC 14443 Tipo A:
   - Paridad impar por byte (LSB primero)
   - CRC_A de 16 bits (init 0x6363, orden LSB-MSB; HLTA 50 00 -> 57 CD)
   - Codificación Miller modificado (X, Y, Z) y Manchester (D, E)
   - Canal Ideal, BSC (probabilidad p) y AWGN con atenuación A(d) = (d0/d)^3
   - Parser de capturas reales de Arduino + RC522 y armado de SELECT CL1
*/
window.AppContactless = (function () {
  var BIT_RATE_BPS = 106000; // 106 kbit/s (13.56 MHz / 128)
  var BIT_DURATION_US = 1e6 / BIT_RATE_BPS; // ~9.434 us
  var SAMPLES_PER_BIT = 16;

  var PRESETS = {
    reqa:     { bytes: "26",    frameType: "short",    integrity: "none",       direction: "reader_to_card" },
    wupa:     { bytes: "52",    frameType: "short",    integrity: "none",       direction: "reader_to_card" },
    anticoll: { bytes: "93 20", frameType: "standard", integrity: "parity",     direction: "reader_to_card" },
    hlta:     { bytes: "50 00", frameType: "standard", integrity: "parity_crc", direction: "reader_to_card" },
    atqa:     { bytes: "04 00", frameType: "standard", integrity: "parity",     direction: "card_to_reader" },
    custom:   null
  };

  function parseHexBytes(input) {
    var cleaned = (input || "").trim();
    if (!cleaned) {
      return { error: "Ingresá al menos un byte en hexadecimal (ej: 50 00)." };
    }
    var tokens = cleaned.split(/[\s,;]+/).filter(Boolean);
    var bytes = [];
    for (var i = 0; i < tokens.length; i++) {
      var tok = tokens[i].replace(/^0x/i, "");
      if (!/^[0-9a-fA-F]{1,2}$/.test(tok)) {
        return { error: "Token hexadecimal inválido: '" + tokens[i] + "'. Usá pares de 1 o 2 dígitos (00–FF)." };
      }
      bytes.push(parseInt(tok, 16));
    }
    return { bytes: bytes };
  }

  function formatHex(bytes) {
    return bytes.map(function (b) {
      return (b & 0xff).toString(16).toUpperCase().padStart(2, "0");
    }).join(" ");
  }

  // ISO/IEC 14443-3 Type A CRC_A (equivale a MFRC522::PCD_CalculateCRC)
  function computeCrcA(dataBytes) {
    var wCrc = 0x6363;
    for (var i = 0; i < dataBytes.length; i++) {
      var bt = (dataBytes[i] ^ (wCrc & 0xff)) & 0xff;
      bt = (bt ^ ((bt << 4) & 0xff)) & 0xff;
      wCrc = ((wCrc >> 8) ^ (bt << 8) ^ (bt << 3) ^ (bt >> 4)) & 0xffff;
    }
    return [wCrc & 0xff, (wCrc >> 8) & 0xff];
  }

  function byteToBitsLSB(byteVal, width) {
    var w = width || 8;
    var bits = [];
    for (var i = 0; i < w; i++) {
      bits.push((byteVal >> i) & 1);
    }
    return bits;
  }

  function bitsLSBToByte(bits) {
    var val = 0;
    for (var i = 0; i < bits.length; i++) {
      if (bits[i]) val |= (1 << i);
    }
    return val;
  }

  function oddParityBit(bits8) {
    var ones = 0;
    for (var i = 0; i < bits8.length; i++) {
      ones += bits8[i] ? 1 : 0;
    }
    return (ones % 2 === 0) ? 1 : 0; // total de unos impar
  }

  function buildFrame(dataBytes, frameType, integrity) {
    var effectiveIntegrity = frameType === "short" ? "none" : integrity;
    var txBytes = dataBytes.slice();
    var crcBytes = null;

    if (frameType === "short") {
      var shortVal = dataBytes[0] & 0x7f;
      var shortBits = byteToBitsLSB(shortVal, 7);
      return {
        dataBytes: [shortVal],
        txBytes: [shortVal],
        crcBytes: null,
        bits: shortBits,
        usefulBits: 7,
        totalBits: 7,
        efficiency: 100,
        frameType: "short",
        integrity: "none",
        durationUs: 7 * BIT_DURATION_US
      };
    }

    if (effectiveIntegrity === "parity_crc") {
      crcBytes = computeCrcA(dataBytes);
      txBytes = dataBytes.concat(crcBytes);
    }

    var bits = [];
    var useParity = (effectiveIntegrity === "parity" || effectiveIntegrity === "parity_crc");
    for (var i = 0; i < txBytes.length; i++) {
      var b8 = byteToBitsLSB(txBytes[i], 8);
      for (var k = 0; k < 8; k++) bits.push(b8[k]);
      if (useParity) {
        bits.push(oddParityBit(b8));
      }
    }

    var usefulBits = dataBytes.length * 8;
    var totalBits = bits.length;
    return {
      dataBytes: dataBytes.slice(),
      txBytes: txBytes,
      crcBytes: crcBytes,
      bits: bits,
      usefulBits: usefulBits,
      totalBits: totalBits,
      efficiency: totalBits > 0 ? (usefulBits / totalBits) * 100 : 0,
      frameType: "standard",
      integrity: effectiveIntegrity,
      durationUs: totalBits * BIT_DURATION_US
    };
  }

  // Miller modificado (Lector -> Tarjeta): X=1 (pausa al medio), Y=0 (sin pausa tras 1), Z=0 (pausa al inicio tras 0 o comienzo)
  function encodeModifiedMiller(bits) {
    var symbols = [];
    var samples = [];
    var prevBit = 0; // al inicio, un 0 usa Z
    for (var i = 0; i < bits.length; i++) {
      var bit = bits[i];
      var sym = "Y";
      if (bit === 1) {
        sym = "X";
      } else {
        sym = (i === 0 || prevBit === 0) ? "Z" : "Y";
      }
      symbols.push(sym);
      prevBit = bit;

      for (var s = 0; s < SAMPLES_PER_BIT; s++) {
        var level = 1.0;
        if (sym === "X" && s >= 7 && s <= 10) level = 0.0;
        if (sym === "Z" && s >= 0 && s <= 3) level = 0.0;
        samples.push(level);
      }
    }
    return { symbols: symbols, samples: samples };
  }

  function decodeModifiedMiller(samples, bitCount, amplitude) {
    var bits = [];
    var amp = amplitude > 0 ? amplitude : 1.0;
    var threshold = 0.5 * amp;
    for (var i = 0; i < bitCount; i++) {
      var base = i * SAMPLES_PER_BIT;
      var midSum = 0;
      for (var m = 7; m <= 10; m++) midSum += samples[base + m];
      var midAvg = midSum / 4;
      // Si hay pausa en la mitad del bit -> X -> bit 1; si no -> Y o Z -> bit 0
      bits.push(midAvg < threshold ? 1 : 0);
    }
    return bits;
  }

  // Manchester sobre subportadora 847 kHz (Tarjeta -> Lector): D=1 (1ra mitad modulada), E=0 (2da mitad modulada)
  function encodeManchester(bits) {
    var symbols = [];
    var samples = [];
    for (var i = 0; i < bits.length; i++) {
      var bit = bits[i];
      var sym = bit === 1 ? "D" : "E";
      symbols.push(sym);

      for (var s = 0; s < SAMPLES_PER_BIT; s++) {
        var sub = (s % 2 === 0) ? 1.0 : -1.0;
        var val = 0.0;
        if (sym === "D" && s < 8) val = sub;
        if (sym === "E" && s >= 8) val = sub;
        samples.push(val);
      }
    }
    return { symbols: symbols, samples: samples };
  }

  function decodeManchester(samples, bitCount) {
    var bits = [];
    for (var i = 0; i < bitCount; i++) {
      var base = i * SAMPLES_PER_BIT;
      var corrFirst = 0;
      var corrSecond = 0;
      for (var s = 0; s < 8; s++) {
        var sub1 = (s % 2 === 0) ? 1.0 : -1.0;
        corrFirst += samples[base + s] * sub1;
      }
      for (var s2 = 8; s2 < 16; s2++) {
        var sub2 = (s2 % 2 === 0) ? 1.0 : -1.0;
        corrSecond += samples[base + s2] * sub2;
      }
      bits.push(corrFirst >= corrSecond ? 1 : 0);
    }
    return bits;
  }

  function gaussianRandom() {
    var u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  }

  function verifyReceivedFrame(rxBits, frame) {
    var useParity = (frame.integrity === "parity" || frame.integrity === "parity_crc");
    var stride = useParity ? 9 : 8;
    var recoveredBytes = [];
    var parityErrors = 0;
    var crcOk = true;
    var crcCalcRx = null;
    var crcRx = null;

    if (frame.frameType === "short") {
      if (rxBits.length !== 7) {
        return {
          recoveredBytes: [],
          parityOk: false,
          crcOk: false,
          accepted: false,
          hasBitErrors: true,
          bitErrors: Math.abs(rxBits.length - 7),
          outcome: "rejected",
          diagnosis: "Longitud de trama corta inválida (se esperaban 7 bits)."
        };
      }
      recoveredBytes.push(bitsLSBToByte(rxBits));
    } else {
      for (var i = 0; i + stride <= rxBits.length; i += stride) {
        var b8 = rxBits.slice(i, i + 8);
        recoveredBytes.push(bitsLSBToByte(b8));
        if (useParity) {
          var rxPar = rxBits[i + 8];
          var expPar = oddParityBit(b8);
          if (rxPar !== expPar) parityErrors++;
        }
      }
      if (frame.integrity === "parity_crc") {
        if (recoveredBytes.length < 3) {
          crcOk = false;
        } else {
          var payload = recoveredBytes.slice(0, recoveredBytes.length - 2);
          crcRx = recoveredBytes.slice(recoveredBytes.length - 2);
          crcCalcRx = computeCrcA(payload);
          crcOk = (crcRx[0] === crcCalcRx[0] && crcRx[1] === crcCalcRx[1]);
        }
      }
    }

    var bitErrors = 0;
    for (var k = 0; k < frame.bits.length; k++) {
      if (frame.bits[k] !== rxBits[k]) bitErrors++;
    }

    var parityOk = parityErrors === 0;
    var accepted = parityOk && crcOk;
    var outcome = "accepted";
    var diagnosis = "";

    if (!accepted) {
      outcome = "rejected";
      var reasons = [];
      if (!parityOk) reasons.push("paridad impar fallida en " + parityErrors + " byte(s)");
      if (!crcOk) reasons.push("CRC_A no coincide (recibido " + formatHex(crcRx || []) + ", recalculado " + formatHex(crcCalcRx || []) + ")");
      diagnosis = "Trama rechazada: " + reasons.join(" y ") + ".";
    } else if (bitErrors > 0) {
      outcome = "undetected";
      diagnosis = "Atención: la trama tuvo " + bitErrors + " bit(s) alterado(s) pero pasó el control configurado (" + frame.integrity + ") -> error no detectado.";
    } else {
      outcome = "accepted";
      if (frame.frameType === "short") {
        diagnosis = "Trama corta de 7 bits recuperada sin errores.";
      } else if (frame.integrity === "none") {
        diagnosis = "Trama recibida sin alteraciones (sin control de integridad activo).";
      } else if (frame.integrity === "parity") {
        diagnosis = "Paridad impar verificada correctamente en todos los bytes.";
      } else {
        diagnosis = "Paridad impar y CRC_A (" + formatHex(frame.crcBytes) + ") verificados correctamente.";
      }
    }

    return {
      recoveredBytes: recoveredBytes,
      parityOk: parityOk,
      parityErrors: parityErrors,
      crcOk: crcOk,
      accepted: accepted,
      bitErrors: bitErrors,
      outcome: outcome,
      diagnosis: diagnosis
    };
  }

  function simulateSingle(config, includeWaveforms) {
    var frame = buildFrame(config.bytes, config.frameType, config.integrity);
    var encoded = config.direction === "reader_to_card"
      ? encodeModifiedMiller(frame.bits)
      : encodeManchester(frame.bits);

    var rxBits = [];
    var rxSamples = null;
    var attenuation = 1.0;

    if (config.channel === "ideal") {
      rxBits = frame.bits.slice();
      if (includeWaveforms) rxSamples = encoded.samples.slice();
    } else if (config.channel === "bsc") {
      var p = config.pPct / 100;
      for (var i = 0; i < frame.bits.length; i++) {
        rxBits.push(Math.random() < p ? (1 - frame.bits[i]) : frame.bits[i]);
      }
      if (includeWaveforms) {
        var rxEnc = config.direction === "reader_to_card"
          ? encodeModifiedMiller(rxBits)
          : encodeManchester(rxBits);
        rxSamples = rxEnc.samples;
      }
    } else {
      // AWGN + atenuación cualitativa A(d) = (d0/d)^3, d0 = 1 cm
      var d = Math.max(1, config.distanceCm || 1);
      attenuation = Math.pow(1.0 / d, 3);
      var sigma = Math.max(0, config.sigma || 0);
      var noisy = new Array(encoded.samples.length);
      for (var s = 0; s < encoded.samples.length; s++) {
        noisy[s] = encoded.samples[s] * attenuation + gaussianRandom() * sigma;
      }
      rxBits = config.direction === "reader_to_card"
        ? decodeModifiedMiller(noisy, frame.bits.length, attenuation)
        : decodeManchester(noisy, frame.bits.length);
      if (includeWaveforms) rxSamples = noisy;
    }

    var check = verifyReceivedFrame(rxBits, frame);

    return {
      frame: frame,
      symbols: encoded.symbols,
      txSamples: includeWaveforms ? encoded.samples : null,
      rxSamples: rxSamples,
      attenuation: attenuation,
      rxBits: rxBits,
      check: check
    };
  }

  function runStatistics(config, reps) {
    var n = Math.max(1, Math.min(20000, Math.floor(reps || 1000)));
    var totalBits = 0;
    var totalBitErr = 0;
    var accepted = 0;
    var rejected = 0;
    var undetected = 0;
    var clean = 0;
    var frameBits = 0;
    var efficiency = 0;

    for (var i = 0; i < n; i++) {
      var res = simulateSingle(config, false);
      frameBits = res.frame.totalBits;
      efficiency = res.frame.efficiency;
      totalBits += res.frame.totalBits;
      totalBitErr += res.check.bitErrors;
      if (res.check.outcome === "accepted") {
        accepted++;
        clean++;
      } else if (res.check.outcome === "rejected") {
        rejected++;
      } else {
        accepted++;
        undetected++;
      }
    }

    var theoryNoError = null;
    if (config.channel === "bsc") {
      var p = config.pPct / 100;
      theoryNoError = Math.pow(1 - p, frameBits) * 100;
    } else if (config.channel === "ideal") {
      theoryNoError = 100;
    }

    return {
      reps: n,
      frameBits: frameBits,
      efficiency: efficiency,
      ber: totalBits > 0 ? totalBitErr / totalBits : 0,
      acceptedPct: (accepted / n) * 100,
      rejectedPct: (rejected / n) * 100,
      undetectedPct: (undetected / n) * 100,
      cleanPct: (clean / n) * 100,
      theoryNoErrorPct: theoryNoError
    };
  }

  function compareIntegrityControls(baseConfig, reps) {
    var modes = [
      { key: "none", label: "Sin control" },
      { key: "parity", label: "Solo paridad" },
      { key: "parity_crc", label: "Paridad + CRC_A" }
    ];
    return modes.map(function (m) {
      var cfg = Object.assign({}, baseConfig, { frameType: "standard", integrity: m.key });
      var stats = runStatistics(cfg, reps);
      return {
        label: m.label,
        bitsPerFrame: stats.frameBits,
        efficiency: stats.efficiency,
        ber: stats.ber,
        acceptedPct: stats.acceptedPct,
        rejectedPct: stats.rejectedPct,
        undetectedPct: stats.undetectedPct
      };
    });
  }

  // Parser de capturas del Monitor Serie del Arduino UNO + RC522
  function parseHardwareCapture(rawText) {
    var lines = (rawText || "").split(/\r?\n/);
    var events = [];
    var atqa = null;
    var uid = null;
    var sak = null;
    var hwCrcSelect = null;
    var hwSelectData = null;
    var hwHltaCrc = null;

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;

      // Comentarios con metadatos de validacion CRC_A del chip RC522
      if (line.charAt(0) === "#") {
        var mCrc = line.match(/CRC_A\s*\(chip RC522\)\s*:\s*([0-9a-fA-F\s]+)/i);
        if (mCrc) hwCrcSelect = mCrc[1].trim().toUpperCase();
        var mSel = line.match(/SELECT\s+CL1\s*\(datos\)\s*:\s*([0-9a-fA-F\s]+)/i);
        if (mSel) hwSelectData = mSel[1].trim().toUpperCase();
        var mHlta = line.match(/HLTA\s+50\s+00\)\s*:\s*([0-9a-fA-F]{2}\s+[0-9a-fA-F]{2})/i);
        if (mHlta) hwHltaCrc = mHlta[1].trim().toUpperCase();
        continue;
      }

      if (line.indexOf(",") === -1) continue;
      var parts = line.split(",");
      var evName = (parts[0] || "").trim();
      var evData = (parts[1] || "").trim().toUpperCase();
      var evTimeRaw = (parts[2] || "").trim();
      var evTime = evTimeRaw !== "" && !isNaN(Number(evTimeRaw)) ? Number(evTimeRaw) : null;

      events.push({ event: evName, data: evData, timeUs: evTime });

      var upperEv = evName.toUpperCase();
      if (upperEv.indexOf("ATQA") !== -1) atqa = { data: evData, timeUs: evTime };
      else if (upperEv === "UID") uid = { data: evData, timeUs: evTime };
      else if (upperEv === "SAK") sak = { data: evData, timeUs: evTime };
    }

    var uidBytes = null;
    if (uid && uid.data) {
      var parsedUid = parseHexBytes(uid.data);
      if (!parsedUid.error) uidBytes = parsedUid.bytes;
    }

    var selectInfo = null;
    if (uidBytes && uidBytes.length === 4) {
      var bcc = uidBytes[0] ^ uidBytes[1] ^ uidBytes[2] ^ uidBytes[3];
      var selBytes = [0x93, 0x70, uidBytes[0], uidBytes[1], uidBytes[2], uidBytes[3], bcc];
      var calcCrc = computeCrcA(selBytes);
      selectInfo = {
        cascade: "CL1 (UID 4 bytes)",
        dataBytes: selBytes,
        dataHex: formatHex(selBytes),
        crcHex: formatHex(calcCrc),
        bccHex: formatHex([bcc])
      };
    } else if (uidBytes && uidBytes.length === 7) {
      // Nivel de cascada 1 con Cascade Tag 0x88
      var bcc1 = 0x88 ^ uidBytes[0] ^ uidBytes[1] ^ uidBytes[2];
      var selBytes7 = [0x93, 0x70, 0x88, uidBytes[0], uidBytes[1], uidBytes[2], bcc1];
      var calcCrc7 = computeCrcA(selBytes7);
      selectInfo = {
        cascade: "CL1 con CT=88 (UID 7 bytes)",
        dataBytes: selBytes7,
        dataHex: formatHex(selBytes7),
        crcHex: formatHex(calcCrc7),
        bccHex: formatHex([bcc1])
      };
    }

    return {
      events: events,
      atqa: atqa,
      uid: uid,
      uidBytes: uidBytes,
      sak: sak,
      selectInfo: selectInfo,
      hwCrcSelect: hwCrcSelect,
      hwSelectData: hwSelectData,
      hwHltaCrc: hwHltaCrc
    };
  }

  return {
    BIT_RATE_BPS: BIT_RATE_BPS,
    BIT_DURATION_US: BIT_DURATION_US,
    SAMPLES_PER_BIT: SAMPLES_PER_BIT,
    PRESETS: PRESETS,
    parseHexBytes: parseHexBytes,
    formatHex: formatHex,
    computeCrcA: computeCrcA,
    buildFrame: buildFrame,
    simulateSingle: simulateSingle,
    runStatistics: runStatistics,
    compareIntegrityControls: compareIntegrityControls,
    parseHardwareCapture: parseHardwareCapture
  };
})();
