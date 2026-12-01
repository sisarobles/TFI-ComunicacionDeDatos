/* js/packets.js - Conversión de texto a bits, armado y reconstrucción de paquetes */
window.AppPackets = (function () {
  function textToBits(text) {
    var bits = "";
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i) & 0xff;
      bits += code.toString(2).padStart(8, "0");
    }
    return bits;
  }

  function bitsToText(bits) {
    var out = "";
    for (var i = 0; i + 8 <= bits.length; i += 8) {
      var byteStr = bits.slice(i, i + 8);
      if (byteStr.indexOf("?") !== -1) {
        out += "?";
      } else {
        var code = parseInt(byteStr, 2);
        out += (code >= 32 && code <= 126) || code >= 160 ? String.fromCharCode(code) : "·";
      }
    }
    return out || "—";
  }

  function createPackets(message, packetSize, errorCtrl) {
    var allBits = textToBits(message);
    var packets = [];
    var id = 1;
    for (var i = 0; i < allBits.length; i += packetSize) {
      var dataBits = allBits.slice(i, i + packetSize);
      var controlBits = window.AppErrors.generateControl(dataBits, errorCtrl);
      packets.push({
        id: id,
        seq: id - 1,
        dataBits: dataBits,
        controlBits: controlBits,
        txBits: dataBits + controlBits
      });
      id++;
    }
    return { allBits: allBits, packets: packets };
  }

  function reconstructMessage(processedPackets) {
    var reconstructedBits = "";
    for (var i = 0; i < processedPackets.length; i++) {
      var p = processedPackets[i];
      if (p.lost) {
        reconstructedBits += "?".repeat(p.dataBits.length);
      } else {
        reconstructedBits += p.rxDataBits;
      }
    }
    return bitsToText(reconstructedBits);
  }

  return {
    textToBits: textToBits,
    bitsToText: bitsToText,
    createPackets: createPackets,
    reconstructMessage: reconstructMessage
  };
})();
