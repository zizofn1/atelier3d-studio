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

## Rendu Cycles

Le serveur optionnel Blender/FastAPI est documente dans `backend/render_server/README.md`.

## Persistance hors-ligne

Les projets sont enregistrés dans IndexedDB, avec une copie de secours locale. Le dernier projet reste disponible apres un redemarrage ou une coupure du serveur de rendu. L'application est precachee en PWA apres sa premiere visite.
