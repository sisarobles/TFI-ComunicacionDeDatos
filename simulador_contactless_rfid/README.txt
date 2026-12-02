SIMULADOR CONTACTLESS NFC/RFID + BANCO DE PRUEBAS ARDUINO RC522
=================================================================

1. COMO ABRIR LA PAGINA WEB
   - Opción rápida (modo copiar y pegar): descomprimir la carpeta y hace doble clic en index.html.
   - Opción con conexión USB directa (Web Serial API): abrir la carpeta en VS Code con "Live Server"
     o ejecutar en consola: python -m http.server 8000 y abrir http://localhost:8000 en Chrome o Edge.
     (Recordar cerrar el Monitor Serie del Arduino IDE antes de tocar "Conectar Arduino (USB)").

2. COMO CARGAR EL ARDUINO UNO R3
   - Abrir arduino/lector_rc522/lector_rc522.ino en Arduino IDE.
   - Instalar la biblioteca "MFRC522" (GithubCommunity) desde el Administrador de Bibliotecas.
   - Seleccionar Placa: Arduino Uno y el puerto COM correspondiente, y subir el sketch.
   - Monitor Serie a 115200 baudios.

3. CONEXION RC522 -> ARDUINO UNO R3 (USAR 3.3V, NUNCA 5V)
   - SDA  -> Pin 10
   - SCK  -> Pin 13
   - MOSI -> Pin 11
   - MISO -> Pin 12
   - IRQ  -> Sin conectar
   - GND  -> GND
   - RST  -> Pin 9
   - 3.3V -> 3.3V
