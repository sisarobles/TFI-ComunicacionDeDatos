/* js/metrics.js - Cálculo de métricas de transmisión genérica */
window.AppMetrics = (function () {
  function compute(processedPackets) {
    var sent = processedPackets.length;
    var ok = 0;
    var lost = 0;
    var rejected = 0;
    var undetected = 0;
    var totalEvalBits = 0;
    var totalAlteredBits = 0;
    var totalDataBits = 0;
    var totalTxBits = 0;
    var latencySum = 0;
    var latencyCount = 0;

    for (var i = 0; i < processedPackets.length; i++) {
      var p = processedPackets[i];
      totalDataBits += p.dataBits.length;
      totalTxBits += p.txBits.length;

      if (p.lost) {
        lost++;
      } else {
        totalEvalBits += p.txBits.length;
        totalAlteredBits += p.alteredBits;
        latencySum += p.latency;
        latencyCount++;

        if (p.status === "Correcto") ok++;
        else if (p.status === "Rechazado") rejected++;
        else if (p.status === "Error no detectado") undetected++;
      }
    }

    var ber = totalEvalBits > 0 ? (totalAlteredBits / totalEvalBits) : 0;
    var avgLatency = latencyCount > 0 ? (latencySum / latencyCount) : 0;
    var deliveryRate = sent > 0 ? (ok / sent) * 100 : 0;
    var efficiency = totalTxBits > 0 ? (totalDataBits / totalTxBits) * 100 : 0;

    return {
      sent: sent,
      ok: ok,
      lost: lost,
      rejected: rejected,
      undetected: undetected,
      ber: ber,
      avgLatency: avgLatency,
      deliveryRate: deliveryRate,
      efficiency: efficiency
    };
  }

  return { compute: compute };
})();
