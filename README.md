# Atelier3D Studio

Application React/TypeScript pour la conception 2D/3D d'interieurs, le chiffrage, le calepinage et les rendus photo.

## Demarrage

```powershell
npm install
npm run dev
```

## Qualite

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

## Envoyer les changements sur GitHub

Verifiez d'abord les fichiers modifies et lancez les controles:

```powershell
git status
npm run typecheck
npm run lint
npm test
npm run build
```

Ajoutez uniquement les changements voulus (interactivement avec `git add -p`, ou en indiquant leurs chemins), puis creez un commit et envoyez-le sur `main`:

```powershell
git add -p
git status
git commit -m "Describe your changes"
git push origin main
```

Evitez `git add .` si d'autres fichiers locaux non lies au changement apparaissent dans `git status`. Le push declenche les controles CI GitHub Actions.

### Publier une nouvelle version

Mettez a jour les versions npm et application, puis validez les controles ci-dessus. Exemple pour `1.0.1`:

```powershell
npm version 1.0.1 --no-git-tag-version
```

Mettez aussi `src/utils/appVersion.ts` et le test de version a jour, puis publiez le commit et son tag:

```powershell
git add package.json package-lock.json src/utils/appVersion.ts src/__tests__/rc1Upgrades.test.ts
git commit -m "Release v1.0.1"
git tag -a v1.0.1 -m "Atelier3D Studio v1.0.1"
git push origin main
git push origin v1.0.1
```

Remplacez `1.0.1` par la prochaine version. Ne reutilisez pas un tag deja publie.

## Rendu Cycles

Le serveur optionnel Blender/FastAPI est documente dans `backend/render_server/README.md`.

## Persistance hors-ligne

Les projets sont enregistrés dans IndexedDB, avec une copie de secours locale par projet (`atelier3d_mirror_<id>`, hors miniatures) tant que le stockage navigateur est disponible (hors navigation privée ou quota saturé). En cas d'indisponibilité ou de saturation du stockage, un bandeau non bloquant propose l'export JSON immédiat du projet courant.

L'application installe un Service Worker PWA avec un précache initial minimal (~720 Ko non compressé / ~190 Ko gzip : shell HTML/CSS/JS critique, manifeste et icônes). Les textures PBR, le HDRI (`1,5 Mo`), les polices PDF et les chunks 3D/PDF paresseux sont mis en cache à la demande (CacheFirst plafonné à 80 entrées).

## Limites et problèmes connus

- **Navigation privée / quota plein** : IndexedDB et `localStorage` peuvent être restreints ou effacés à la fermeture de l'onglet ; utilisez l'export JSON pour archiver vos projets.
- **Rendu Cycles / EEVEE** : nécessite un serveur Blender local ou distant (`backend/render_server/`). Les temps de rendu dépendent du matériel (CPU/GPU) et de la complexité de la scène.
- **Export vidéo hors-ligne** : repose sur `MediaRecorder` du navigateur (MP4 H.264 ou WebM selon la plateforme). Sur matériel modeste, les passes post-traitement (Bloom puis GTAO) se désactivent automatiquement si une image dépasse 80 ms.
