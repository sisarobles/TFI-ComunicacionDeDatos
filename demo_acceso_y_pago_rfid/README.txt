DEMO EN VIVO: CONTROL DE ACCESO (LLAVERO) + PAGO CONTACTLESS (TARJETA)
======================================================================

PASOS PARA USARLO EN VIVO POR USB:
1. Cerrar el Monitor Serie del Arduino IDE (para liberar el puerto COM).
2. Abrir la carpeta con "Live Server" en VS Code o ejecutar:
     python -m http.server 8000
   y abrir http://localhost:8000 en Google Chrome o Microsoft Edge.
3. Tocar "Conectar Arduino (USB)" y elegir el puerto del Arduino UNO.
4. Vincular cada tag una sola vez (queda guardado en el navegador):
   - Tocar "Vincular proximo llavero" y acercar el llavero azul al RC522.
   - Tocar "Vincular proxima tarjeta" y acercar la tarjeta blanca al RC522.
5. Listo:
   - Cada vez que se pase el llavero azul -> animacion + sonido de ACCESO AUTORIZADO.
   - Cada vez que se acerque la tarjeta blanca -> animacion de tarjeta + POS + PAGO APROBADO.
   - Si se acerca cualquier otra tarjeta no registrada -> ACCESO DENEGADO.
