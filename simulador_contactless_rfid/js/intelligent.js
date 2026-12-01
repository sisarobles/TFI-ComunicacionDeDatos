/* js/intelligent.js - Recomendaciones basadas en reglas sobre configuración y métricas */
window.AppIntelligent = (function () {
  function getRecommendation(config, metrics) {
    var notes = [];
    if (metrics.undetected > 0) {
      notes.push("Se registraron errores no detectados: conviene usar un control más robusto como CRC-8 en lugar de '" + config.errorCtrl + "'.");
    }
    if (config.lossPct >= 15) {
      notes.push("La pérdida de paquetes es elevada (" + config.lossPct + "%): en un protocolo real requeriría retransmisiones (ARQ) y paquetes más cortos.");
    }
    if (config.noisePct >= 25) {
      notes.push("El ruido del canal (" + config.noisePct + "%) aumenta el BER (" + (metrics.ber * 100).toFixed(2) + "%): conviene reducir el tamaño del paquete para acotar la porción afectada.");
    }
    if (metrics.efficiency < 55 && config.errorCtrl !== "none") {
      notes.push("La eficiencia de trama (" + metrics.efficiency.toFixed(1) + "%) es baja porque los bits de control representan una fracción alta frente al tamaño de paquete (" + config.packetSize + " bits).");
    }
    if (notes.length === 0) {
      notes.push("Transmisión estable bajo la configuración actual. Podés introducir ruido o pérdida para observar el compromiso entre detección de errores y eficiencia.");
    }
    return notes.join(" ");
  }

  return { getRecommendation: getRecommendation };
})();
