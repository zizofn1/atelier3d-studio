# Atelier3D Studio — Serveur de Rendu Photoréaliste (Blender Cycles & EEVEE)

Ce microservice Python (**FastAPI + Blender Headless**) génère des rendus photo 2K/4K photoréalistes (vrai Path-Tracing Cycles, Global Illumination, ombres douces, AgX, OpenImageDenoise, filtre Blackman-Harris et supersampling Lanczos optionnel, plus un mode aperçu EEVEE).

## 1. Installation sur votre Serveur Maison (Windows / Linux / macOS)

1. Téléchargez et installez **Blender 4.2 LTS** (ou supérieur) : https://www.blender.org/download/
2. Installez **Python 3.10+** (avec « Add Python to PATH » coché sous Windows).
3. Double-cliquez sur **`start_windows.bat`** (ou lancez dans un terminal) :
   ```powershell
   cd backend/render_server
   python -m venv .venv
   .\.venv\Scripts\pip install -r requirements.txt
   .\.venv\Scripts\uvicorn server:app --host 0.0.0.0 --port 8787
   ```
4. Vérifiez dans le navigateur : `http://localhost:8787/api/health` → doit afficher `"blenderFound": true`.

## 2. Accès depuis Téléphone, Tablette & PC (Maison ou Internet)

- **Sur le Wi-Fi de la maison** : utilisez l'IP locale du PC serveur, ex. `http://192.168.1.50:8787`, dans le panneau **« Rendu Pro (Cycles) »** de l'application (ou dans `.env` : `VITE_RENDER_SERVER_URL=http://192.168.1.50:8787`).
- **Depuis l'extérieur (4G/5G / site Vercel en HTTPS)** : utilisez **Cloudflare Tunnel** (HTTPS automatique, zéro port à ouvrir sur le routeur) :
  ```powershell
  cloudflared tunnel --url http://localhost:8787
  ```
  Collez l'URL `https://xxxx.trycloudflare.com` dans le champ **URL Serveur Cycles** de l'application.

## 3. Modes de rendu disponibles

Les paramètres ci-dessous correspondent directement à `render_cycles.py` (Cycles est un moteur de path tracing adaptatif, sans MSAA matériel) :

| Mode | Samples Cycles | Supersampling | Rebonds (diffus / transmission) | Débruiteur OIDN | Notes |
|---|---|---|---|---|---|
| `aa4` (Rapide) | 24 SPP + Blackman-Harris | 1.0× | 2 / 2 | FAST | Compositor Glare désactivé |
| `aa16` (Défaut) | 40 SPP + Blackman-Harris | 1.0× | 2 / 2 | FAST | Équilibre rapidité / qualité |
| `aa16_ultra` (Studio Max) | 80 SPP + Blackman-Harris | 1.15× (1.0× au-delà de la FHD, plafonné à 8,3 Mpx) | 2 / 4 | ACCURATE | Qualité finale avec downscale Lanczos |

- **Aperçu EEVEE** : temps variable selon le matériel et la compilation initiale des shaders (compter environ 5–15 s au premier rendu).
- **Cache de résultat persistant** : un même rendu (géométrie + configuration caméra/éclairage + version du moteur) est servi directement depuis le cache disque sans relancer Blender.

## 4. Déploiement Docker (Linux / VPS / Serveur Maison Docker)

```bash
docker build -t atelier3d-render-server ./backend/render_server
docker run -d --restart unless-stopped -p 8787:8787 atelier3d-render-server
```
