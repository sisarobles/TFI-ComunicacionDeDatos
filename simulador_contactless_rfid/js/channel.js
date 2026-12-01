/* js/channel.js - Simulación del canal genérico (pérdida, ruido y latencia) */
window.AppChannel = (function () {
  function transmitPackets(packets, config) {
    var lossProb = config.lossPct / 100;
    // Mapeo didáctico: ruido (%) -> probabilidad de inversión de bit
    var bitFlipProb = (config.noisePct / 100) * 0.25;
    var baseLatency = config.latencyMs;
    var results = [];

    for (var i = 0; i < packets.length; i++) {
      var pkt = packets[i];
      var lost = Math.random() < lossProb;
      var jitter = baseLatency > 0 ? Math.round((Math.random() - 0.5) * baseLatency * 0.2) : 0;
      var latency = Math.max(0, baseLatency + jitter);

      if (lost) {
        results.push({
          id: pkt.id,
          seq: pkt.seq,
          dataBits: pkt.dataBits,
          txBits: pkt.txBits,
          rxBits: "—",
          rxDataBits: "",
          rxControlBits: "",
          lost: true,
          alteredBits: 0,
          hasError: true,
          detectedError: true,
          status: "Perdido",
          latency: latency
        });
        continue;
      }

      var rxArr = [];
      for (var b = 0; b < pkt.txBits.length; b++) {
        var bit = pkt.txBits[b];
        if (Math.random() < bitFlipProb) {
          bit = bit === "1" ? "0" : "1";
        }
        rxArr.push(bit);
      }
      var rxBits = rxArr.join("");
      var rxDataBits = rxBits.slice(0, pkt.dataBits.length);
      var rxControlBits = rxBits.slice(pkt.dataBits.length);

      var alteredBits = window.AppErrors.countBitDiffs(pkt.txBits, rxBits);
      var hasError = alteredBits > 0;
      var controlValid = window.AppErrors.verifyControl(rxDataBits, rxControlBits, config.errorCtrl);

      var status = "Correcto";
      var detectedError = false;
      if (!controlValid) {
        status = "Rechazado";
        detectedError = true;
      } else if (hasError) {
        status = "Error no detectado";
        detectedError = false;
      }

      results.push({
        id: pkt.id,
        seq: pkt.seq,
        dataBits: pkt.dataBits,
        txBits: pkt.txBits,
        rxBits: rxBits,
        rxDataBits: rxDataBits,
        rxControlBits: rxControlBits,
        lost: false,
        alteredBits: alteredBits,
        hasError: hasError,
        detectedError: detectedError,
        status: status,
        latency: latency
      });
    }
    return results;
  }

  return {
    transmitPackets: transmitPackets
  };
})();
