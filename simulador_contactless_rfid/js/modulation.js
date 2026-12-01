/* js/modulation.js - Generación de muestras didácticas ASK, FSK y PSK */
window.AppModulation = (function () {
  function generateGenericWaveform(bitsStr, modulation, samplesPerBit) {
    var spb = samplesPerBit || 36;
    var limited = bitsStr.slice(0, 16);
    var samples = [];
    for (var i = 0; i < limited.length; i++) {
      var bit = limited[i] === "1" ? 1 : 0;
      for (var s = 0; s < spb; s++) {
        var t = s / spb;
        var val = 0;
        if (modulation === "ASK") {
          var amp = bit === 1 ? 1.0 : 0.2;
          val = amp * Math.sin(2 * Math.PI * 2 * t);
        } else if (modulation === "FSK") {
          var freq = bit === 1 ? 3 : 1;
          val = Math.sin(2 * Math.PI * freq * t);
        } else {
          var phase = bit === 1 ? 0 : Math.PI;
          val = Math.sin(2 * Math.PI * 2 * t + phase);
        }
        samples.push(val);
      }
    }
    return { bits: limited, samples: samples, samplesPerBit: spb };
  }

  return {
    generateGenericWaveform: generateGenericWaveform
  };
})();
