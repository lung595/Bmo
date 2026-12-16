# Phase 1 : rapide, sans effet visible

Branche `perf/phase-1`. Toutes les mesures sont prises sur ce portable (Arc B390, Core Ultra Panther Lake, 16 cœurs, Qt 6.12.1, Node 22.23), avec les scripts de `scripts/perf/`. Les comparaisons « avant/après » d'un même changement sont faites dans la même session, en alternant les deux versions quand c'est possible (`--base`).

## Ce qui a été gardé

| Code | Changement | Avant | Après | Mesure |
|---|---|---|---|---|
| V1 | Le visage s'arrête quand personne ne le voit (écran verrouillé ou éteint, application plein écran sur son écran) | 38,4 % d'un cœur | 0 % | `face-live`, mode `unseen` |
| V8 | Le visage de la barre ne se redessine que si la bouche change | 396 dessins (lisse), 80 (BD), 55 (pixel) | 180, 52, 49 | `mini-talk`, une phrase de 6 s, pixels identiques |
| V9 | La barre ondulée ne bouge que si la progression est inconnue | 189 dessins en 3 s | 2 | harnais hors écran |
| V13 | Test de budget du visage (`npm run test:budget`) | — | créé, limites fixées en fin de phase 2 | `test/render/budget.ts` |
| C2 | Un seul lanceur du démon pour tout le plugin, dès le premier refus de connexion | 868 à 987 ms jusqu'au socket (ouverture à froid) | 330 à 383 ms | `scripts/perf/island.ts cold` |
| C4 | Pochette d'album décodée à 512 px au plus | 88 Mo (pochette 3000²) | 54 Mo | RSS hors écran |
| C7 | Liste des commandes de TalkSheet par nombre, lignes gardées | 595 ms pour 300 mises à jour | 40 ms | harnais |
| D1 | Cache de prompt automatique d'Anthropic (`cache_control` ephemeral) | — | demandé à chaque tour | faux serveur ; **pas vérifié en vrai** : aucune clé Anthropic sur ce PC |
| D2 | Le SDK `ai` n'est chargé que par un cerveau qui s'en sert | démon 237 ms, 162 Mo | 158 ms, 130 Mo | `starts.ts` (5 démarrages alternés) |
| D3 | Cache de compilation V8, hono seulement en `--http` | bmo-pc 235 ms, 124 Mo ; démon 159 ms | 219 ms, 121 Mo ; 153 ms | `starts.ts` |
| D5 | Connexion TLS ouverte au réveil d'un cerveau API | 241 à 393 ms (1re requête) | 181 à 206 ms | vers api.anthropic.com, 5 essais |
| D10 | Images du visage du terminal gardées sur disque et préparées par `--frames` | 92 à 122 ms par visage, la 1re fois | < 0,5 ms | chronométrage direct |
| D13 | Un seul utilitaire `exec` (9 copies d'`execFile`) et un seul client socket dans bmo-pc (4 copies) | 9 promesses `execFile` écrites à la main, 4 clients socket | un utilitaire de 21 lignes, un client de 47 lignes ; le total ne baisse pas (+13 lignes côté démon, +9 côté mcp, en comptant les commentaires) | refactorisation, sans gain de vitesse revendiqué |
| S1 | whisper en recherche gloutonne (`-bs 1`) | 1 250 ms | 1 215 ms | `dictation`, 10 fichiers, 2 passes, taux d'erreur 7 % des deux côtés |
| S2 | Piper sur 4 threads | 0,65 s de CPU par phrase | 0,24 s (−63 %) | 42 → 62 ms par phrase, facteur temps réel 0,02 → 0,03 |

La flash attention de whisper est déjà active par défaut (`-fa true` dans `whisper-cli`) : rien à ajouter pour S1.

## Ensemble, en direct (DMS redémarré sur la branche)

`backend.ts` : démon 234 → 148 ms au démarrage, 160 → 132 Mo ; bmo-pc 230 → 190 ms, 126 → 118 Mo. Deux bmo-pc tournent toujours quand le chat est ouvert (D6, phase 2).

Attention : les chiffres de `shell-cpu` et de l'ouverture de l'Island de la phase 0 ne se comparent pas à ceux d'aujourd'hui. Après un redémarrage de DMS, `main` lui-même mesure 3 à 4 % de CPU pour quickshell avec BMO caché (contre 0 % dans la phase 0, mesurée sur un DMS lancé depuis des heures) et environ 195 ms pour ouvrir l'Island (contre 77 ms). Les comparaisons ci-dessus sont donc faites dans la même session, version contre version.

## Ce qui a été annulé ou pas fait

- **C1** (regrouper les morceaux de réponse toutes les 33 ms) : annulé (`git revert`). Le cerveau CLI claude envoie déjà environ 30 morceaux par seconde : 131 → 129 messages pour la même réponse de 200 mots.
- **C3** (`?v=Date.now()` seulement en dev) : annulé. 16 ouvertures de chaque côté : 197 ms avant, 201 ms après. Qt garde déjà `Chat.qml` compilé dans son cache disque, quelle que soit la requête.
- **C12** (minuteurs à l'arrêt quand rien n'est visible) : annulé. CPU et réveils de quickshell inchangés à la précision près, caché (3,5 contre 3,3 %, 58 contre 52 réveils/s) comme Island ouverte (684 contre 682). Chaque minuteur visé ne tourne que quand il sert déjà, ou une fois par minute. Le minuteur de 50 ms de TalkSheet n'a pas été touché : il vide la barre de lecture à l'écran.
- **V2** (fusion des tracés des boutons) : pas committé. JS −1 %, image complète +1 %, et une image de référence (`tv-after-manual-hop`) passait à 0,51 % de pixels différents (> 0,5 %). C'est la rastérisation qui coûte (environ 10 ms par image complète contre 3 ms de JS), pas le nombre d'appels.
- **V5** (`step()` au rythme du dessin au repos) : pas committé. Aucun gain à 60 Hz (38,4 contre 37,7 %).
- **D4** (latence PipeWire en cache) : pas fait. `pw-dump` prend 13 ms dans un sous-processus, hors de la boucle du démon, et son analyse 0,4 ms. La réponse arrive avant le premier son. Détecter un changement de sortie demanderait un processus résident (`pactl subscribe`) qui coûterait plus de réveils qu'il n'en économise.
- **C2** a d'abord eu un défaut, corrigé dans la branche : un démon tombé dans les 10 s suivant un lancement mettait 4,8 s à revenir.

## Nouveaux scripts

- `scripts/perf/starts.ts` : démarrage du démon et de bmo-pc, comparé à un commit (`--base`).
- `scripts/perf/deltas.ts` : les morceaux de réponse tels qu'un chat les reçoit.
- `scripts/perf/island.ts` : ouverture de l'Island (`open`) et démarrage à froid du démon (`cold`), en direct.

## Fichiers à écouter

Aucun dans cette phase : S2 ne change pas la voix (mêmes modèle et réglages, seulement le nombre de threads).
