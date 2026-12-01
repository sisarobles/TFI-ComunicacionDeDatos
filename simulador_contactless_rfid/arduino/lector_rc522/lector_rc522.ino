/*
 * Banco de pruebas fisico - Comunicacion de Datos (ISO/IEC 14443 Tipo A)
 * Hardware: Arduino UNO R3 + Modulo RFID-RC522 (13.56 MHz)
 *
 * IMPORTANTE: Alimentar el RC522 UNICAMENTE con 3.3V (NUNCA 5V).
 *
 * Cableado (Arduino UNO R3 <-> RC522):
 *   Pin 10  <-> SDA (SS)
 *   Pin 13  <-> SCK
 *   Pin 11  <-> MOSI
 *   Pin 12  <-> MISO
 *   (Libre) <-> IRQ
 *   GND     <-> GND
 *   Pin 9   <-> RST
 *   3.3V    <-> 3.3V
 *
 * Biblioteca requerida: MFRC522 (GithubCommunity)
 * Velocidad Monitor Serie: 115200 baudios
 */

#include <SPI.h>
#include <MFRC522.h>

#define SS_PIN  10   // Pin SDA del RC522
#define RST_PIN 9    // Pin RST del RC522

MFRC522 rfid(SS_PIN, RST_PIN);

void imprimirHex(byte *buffer, byte tamano) {
  for (byte i = 0; i < tamano; i++) {
    if (buffer[i] < 0x10) {
      Serial.print("0");
    }
    Serial.print(buffer[i], HEX);
    if (i < tamano - 1) {
      Serial.print(" ");
    }
  }
}

void validarHLTA() {
  byte hlta[2] = { 0x50, 0x00 };
  byte crc[2] = { 0x00, 0x00 };

  MFRC522::StatusCode status = rfid.PCD_CalculateCRC(hlta, 2, crc);
  Serial.print("# TEST CRC_A (HLTA 50 00): ");
  if (status == MFRC522::STATUS_OK) {
    imprimirHex(crc, 2);
    if (crc[0] == 0x57 && crc[1] == 0xCD) {
      Serial.println(" [OK - coincide con 57 CD]");
    } else {
      Serial.println(" [REVISAR - se esperaba 57 CD]");
    }
  } else {
    Serial.println("ERROR al calcular CRC_A en el chip.");
  }
  Serial.println();
}

void setup() {
  Serial.begin(115200);
  while (!Serial);
  SPI.begin();
  rfid.PCD_Init();
  delay(50);

  // Verificacion rapida de comunicacion SPI con el chip MFRC522
  byte version = rfid.PCD_ReadRegister(rfid.VersionReg);
  if (version == 0x00 || version == 0xFF) {
    Serial.println("# ERROR: No se detecta el RC522. Revisar cableado SPI y alimentacion 3.3V.");
    return;
  }

  Serial.print("# RC522 detectado correctamente (Firmware 0x");
  Serial.print(version, HEX);
  Serial.println(")");

  // Autoprueba del coprocesador interno de CRC_A
  validarHLTA();
}

void loop() {
  byte bufferATQA[2];
  byte bufferSize = sizeof(bufferATQA);

  // 1. Activacion: enviar WUPA (0x52) y medir respuesta ATQA
  unsigned long t0 = micros();
  MFRC522::StatusCode status = rfid.PICC_WakeupA(bufferATQA, &bufferSize);
  unsigned long dtAtqa = micros() - t0;

  if (status != MFRC522::STATUS_OK) {
    return;
  }

  // 2. Anticolision y seleccion: obtener UID y SAK
  unsigned long t1 = micros();
  status = rfid.PICC_Select(&rfid.uid, 0);
  unsigned long dtUid = micros() - t1;

  if (status != MFRC522::STATUS_OK) {
    return;
  }

  // --- BLOQUE COMPATIBLE CON EL SIMULADOR WEB (evento,datos,tiempo_us) ---
  Serial.print("WUPA->ATQA,");
  imprimirHex(bufferATQA, 2);
  Serial.print(",");
  Serial.println(dtAtqa);

  Serial.print("UID,");
  imprimirHex(rfid.uid.uidByte, rfid.uid.size);
  Serial.print(",");
  Serial.println(dtUid);

  Serial.print("SAK,");
  if (rfid.uid.sak < 0x10) {
    Serial.print("0");
  }
  Serial.print(rfid.uid.sak, HEX);
  Serial.println(",");

  // --- VALIDACION DE CRC_A REAL CON EL CHIP RC522 ---
  if (rfid.uid.size == 4) {
    byte bcc = rfid.uid.uidByte[0] ^ rfid.uid.uidByte[1] ^
               rfid.uid.uidByte[2] ^ rfid.uid.uidByte[3];

    byte tramaSelect[7] = {
      0x93, 0x70,
      rfid.uid.uidByte[0], rfid.uid.uidByte[1],
      rfid.uid.uidByte[2], rfid.uid.uidByte[3],
      bcc
    };
    byte crcSelect[2] = { 0x00, 0x00 };

    if (rfid.PCD_CalculateCRC(tramaSelect, 7, crcSelect) == MFRC522::STATUS_OK) {
      Serial.print("# SELECT CL1 (datos): ");
      imprimirHex(tramaSelect, 7);
      Serial.println();
      Serial.print("# CRC_A (chip RC522): ");
      imprimirHex(crcSelect, 2);
      Serial.println();
    }
  } else if (rfid.uid.size == 7) {
    byte bcc1 = 0x88 ^ rfid.uid.uidByte[0] ^ rfid.uid.uidByte[1] ^ rfid.uid.uidByte[2];
    byte tramaSelectCL1[7] = {
      0x93, 0x70, 0x88,
      rfid.uid.uidByte[0], rfid.uid.uidByte[1], rfid.uid.uidByte[2],
      bcc1
    };
    byte crcSelect[2] = { 0x00, 0x00 };

    if (rfid.PCD_CalculateCRC(tramaSelectCL1, 7, crcSelect) == MFRC522::STATUS_OK) {
      Serial.print("# SELECT CL1 (datos): ");
      imprimirHex(tramaSelectCL1, 7);
      Serial.println();
      Serial.print("# CRC_A (chip RC522): ");
      imprimirHex(crcSelect, 2);
      Serial.println();
    }
  }

  // Linea en blanco para delimitar cada lectura
  Serial.println();

  // Pasar la tarjeta a HALT y pausar 1.5 s para evitar lecturas repetidas
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  delay(1500);
}
