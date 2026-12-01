/* js/errors.js - Controles de error genéricos: Ninguno, Paridad (1 bit), Checksum (8 bits), CRC-8 */
window.AppErrors = (function () {
  function evenParityBit(bits) {
    var ones = 0;
    for (var i = 0; i < bits.length; i++) {
      if (bits[i] === "1") ones++;
    }
    return (ones % 2 === 0) ? "0" : "1";
  }

  function checksum8(bits) {
    var padded = bits;
    while (padded.length % 8 !== 0) padded += "0";
    var sum = 0;
    for (var i = 0; i < padded.length; i += 8) {
      sum = (sum + parseInt(padded.slice(i, i + 8), 2)) & 0xff;
    }
    return sum.toString(2).padStart(8, "0");
  }

  function crc8(bits) {
    var poly = 0x07;
    var crc = 0x00;
    for (var i = 0; i < bits.length; i++) {
      var bit = bits[i] === "1" ? 1 : 0;
      var msb = (crc >> 7) & 1;
      crc = ((crc << 1) & 0xff) | bit;
      if (msb) crc ^= poly;
    }
    for (var j = 0; j < 8; j++) {
      var msb2 = (crc >> 7) & 1;
      crc = (crc << 1) & 0xff;
      if (msb2) crc ^= poly;
    }
    return crc.toString(2).padStart(8, "0");
  }

  function generateControl(dataBits, mode) {
    if (mode === "parity") return evenParityBit(dataBits);
    if (mode === "checksum") return checksum8(dataBits);
    if (mode === "crc8") return crc8(dataBits);
    return "";
  }

  function verifyControl(rxDataBits, rxControlBits, mode) {
    if (mode === "none") return true;
    var expected = generateControl(rxDataBits, mode);
    return expected === rxControlBits;
  }

  function countBitDiffs(a, b) {
    var len = Math.min(a.length, b.length);
    var diffs = Math.abs(a.length - b.length);
    for (var i = 0; i < len; i++) {
      if (a[i] !== b[i]) diffs++;
    }
    return diffs;
  }

  return {
    generateControl: generateControl,
    verifyControl: verifyControl,
    countBitDiffs: countBitDiffs
  };
})();
