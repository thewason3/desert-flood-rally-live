# Desert Flood Rally — TikTok LIVE Interactive 3D Game

Juego 3D de rally desértico en **Three.js + TypeScript**, con modelo real **Mitsubishi Lancer Evolution (`evo_rally_car.glb`)**, iluminación PBR/IBL estilo *Too Close* (`@Pixel369`) y formato nativo **TikTok LIVE (9:16 vertical + modo 16:9)**.

Avanza hacia la meta (**El Arca — 10 km**) en una **carrera continua sin reinicios**: cada rayo, tornado o ola del **Diluvio Apocalíptico** te arrastra cientos de metros hacia atrás en lugar de cortar el stream con pantallas de Game Over, manteniendo el live fluido y emocionante.

---

## 1. Probar el juego en el navegador (Sin TikTok todavía)

```bash
npm install
npm run dev
```

Abre el navegador en `http://localhost:5173`. Desde el menú inicial puedes activar el **Bot Simulador de TikTok LIVE** para probar la experiencia completa con sabotajes y ayudas automáticas antes de salir al aire.

### Controles de conducción
| Tecla | Acción |
| :--- | :--- |
| `W A S D` / Flechas | Acelerar, frenar y girar |
| `Shift` | Nitro Turbo (llamas traseras + empuje FOV) |
| `Space` | Derrape controlado (recarga Nitro más rápido) |
| `Q / E` | Esquive lateral rápido (*Slam* para zafarse de rayos y tornados) |
| `R` | Reinicio instantáneo al terminar el intento |
| `Tab` | Abrir / cerrar el **Panel Simulador & TikTok LIVE** |

### Atajos del Simulador (pruebas en vivo)
- `1` ⚡ Rayo eléctrico telegrafiado
- `2` 🌪️ Tornado perseguidor (se mejora a F3/F5 si ya hay tornados activos)
- `3` ☄️ Lluvia de rocas
- `4` 🛢️ Mancha de aceite
- `5` 💨 Viento huracanado lateral
- `6` 🌊 Tsunami Surge (acelera el Diluvio)
- `7` 🔥 Apocalipsis F5 (cielo rojo + mega tornado + tormenta)
- `8` 💖 Supercarga Aliada (Nitro + Reparación de chasis + Escudo 6s)

---

## 2. Conectar a TikTok LIVE (2 métodos incluidos)

### Opción A: TikFinity Desktop *(Recomendado — más estable y sin API keys)*
1. Instala y abre **TikFinity Desktop** en tu PC de streaming y conéctalo a tu cuenta de TikTok LIVE.
2. Verifica que el WebSocket local de TikFinity esté activo en `ws://127.0.0.1:21213`.
3. En el juego, presiona `Tab` (o el botón `⚙️ LIVE`) y haz clic en **`TikFinity Local (21213)`**.
4. ¡Listo! Todos tus likes, comentarios y regalos dispararán eventos en tiempo real.

### Opción B: Conexión directa con `@tu_usuario` (`tiktok-live-connector`)
1. Inicia el juego junto con el servidor Bridge Node.js:
   ```bash
   npm run dev:all
   ```
   *(El bridge corre en `ws://127.0.0.1:8787` y expone `GET /health` y `GET /mapping`).*
2. En el juego abre `⚙️ LIVE` (`Tab`), escribe tu `@usuario` de TikTok (y opcionalmente tu API key de EulerStream si tienes mucho tráfico) y haz clic en **`Conectar @Usuario`**.
3. También puedes usar **`Bridge → TikFinity`** si prefieres que el servidor Node procese las reglas de `config/tiktok-mapping.json` usando TikFinity como fuente.

---

## 3. Personalizar regalos y comandos (`config/tiktok-mapping.json`)

Edita [`config/tiktok-mapping.json`](config/tiktok-mapping.json) para cambiar:
- **`likesThreshold`**: cuántos likes acumulados disparan una ráfaga/empuje del diluvio (por defecto `50`).
- **`commentKeywords`**: palabras clave del chat (`rayo`, `tornado`, `roca`, `aceite`, `viento`, `ola`, `turbo`, `reparar`, `escudo`).
- **`giftTiers`**: rangos de monedas (1–9, 10–99, 100–499, 500+) y qué desastre lanzan.
- **`allyGiftNames`**: regalos aliados que reparan tu coche y te dan turbo/escudo para crear guerra entre *saboteadores* y *aliados*.

---

## 4. Captura en TikTok LIVE Studio / OBS (1080×1920)

1. Mantén el juego en modo **`9:16`** (botón superior derecho).
2. En **TikTok LIVE Studio** o **OBS Studio**, agrega una fuente **Captura de Ventana** (o **Fuente de Navegador** apuntando a `http://localhost:5173` con tamaño `1080 × 1920`).
3. El HUD ya deja margen inferior para el chat y los botones nativos de TikTok LIVE.
4. Activa **`Auto-Reinicio (3s) para LIVE`** en el panel `⚙️ LIVE` si quieres transmisiones continuas sin pausas.
