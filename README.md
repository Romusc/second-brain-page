# Ma page

Une page personnelle qui lit et écrit des fichiers Markdown dans un repo GitHub **privé**, sans serveur.

**Ce repo ne contient aucune donnée.** Le navigateur lit le repo privé par l'API GitHub, avec un token saisi par son propriétaire et gardé dans ce navigateur. Les sections, titres et couleurs viennent aussi du repo privé (`_app/page.json`).

| Fichier | Rôle |
|---|---|
| `core.js` | Lecture et modification du Markdown (fonctions pures, testées) |
| `store.js` | Synchronisation : copie locale, file d'attente, conflits |
| `app.js`, `app.css` | Interface |
| `sw.js` | Ouverture hors ligne |

Aucune dépendance, aucune étape de construction. Tests : `npm test`.

## Règles

- Ne jamais ajouter ici de donnée personnelle, d'exemple réel ou de token.
- Aucun script externe : la politique de sécurité de `index.html` n'autorise que ce repo et `api.github.com`.
- Toute donnée affichée passe par `esc()` ou `inline()`.

Police : Gabarito, licence SIL OFL (`fonts/LICENSE-Gabarito.txt`).
