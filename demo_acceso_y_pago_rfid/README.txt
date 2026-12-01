DEMO EN VIVO: CONTROL DE ACCESO (LLAVERO) + PAGO CONTACTLESS (TARJETA)
======================================================================

NO HACE FALTA MODIFICAR EL CODIGO DEL ARDUINO.
Funciona directo con el mismo lector_rc522.ino que ya subieron a 115200 baudios.

PASOS PARA USARLO EN VIVO POR USB:
1. Cerra el Monitor Serie del Arduino IDE (para liberar el puerto COM).
2. Abri esta carpeta con "Live Server" en VS Code o ejecuta:
     python -m http.server 8000
   y abri http://localhost:8000 en Google Chrome o Microsoft Edge.
3. Toca "Conectar Arduino (USB)" y elegi el puerto del Arduino UNO.
4. Vincula cada tag una sola vez (queda guardado en el navegador):
   - Toca "Vincular proximo llavero" y acerca el llavero azul al RC522.
   - Toca "Vincular proxima tarjeta" y acerca la tarjeta blanca al RC522.
5. Listo:
   - Cada vez que pasen el llavero azul -> animacion + sonido de ACCESO AUTORIZADO.
   - Cada vez que acerquen la tarjeta blanca -> animacion de tarjeta + POS + PAGO APROBADO.
   - Si acercan cualquier otra tarjeta no registrada -> ACCESO DENEGADO.
