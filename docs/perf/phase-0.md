# Phase 0 : mesures de départ

Date : 16 décembre 2026. Aucun changement de comportement : cette phase ajoute seulement les scripts de mesure
(`scripts/perf/`) et leurs résultats (`docs/perf/data/*-baseline*.json`).

## Inventaire

| Élément | Version |
| --- | --- |
| Système | Fedora 45, noyau 7.3.9-300.fc45 |
| Processeur | Intel Core Ultra X9 388H (Panther Lake), 16 cœurs logiques |
| GPU | Intel Arc B390 intégré (PCI 8086:B082), pilote `xe`, mémoire partagée avec la RAM |
| RAM | 62 Go |
| Qt | 6.12.1 (`qt6-qtdeclarative-6.12.1`) ; `qt6-qtcanvaspainter` 6.12.1 disponible dans les dépôts, pas installé |
| Quickshell | 0.3.2 (COPR avengemedia) |
| DMS | 2.1.2 |
| Node | 22.23.4 ; Bun absent |
| Mesa (Vulkan) | 26.3.2 |
| Level Zero / compute runtime | intel-level-zero et intel-compute-runtime 26.40.40196.15, oneapi-level-zero 1.34.0 |
| Voix expressive (venv) | Python 3.11.18, torch 2.11.0+xpu (`torch.xpu.is_bf16_supported()` : vrai), chatterbox-tts 0.1.7, transformers 5.2.0 |
| Voix installées | hybrid-fish seulement : m3 n'a pas de `ref.wav`, fast a un instantané Nano incomplet (`s3gen.safetensors` manque), fish n'a pas de venv |
| Piper (venv) | piper-tts 1.9.1, onnxruntime 1.32.0 |
| whisper.cpp | v1.8.3, Release, Vulkan (`GGML_VULKAN=ON`), modèle large-v3-turbo q5_0, VAD Silero 5.1.2 |
| Rust | rustc et cargo 1.100.1 (pour plus tard) |

Paquets système demandés pour tout le chantier : `sudo dnf install perf sysstat intel-gpu-tools hyperfine qt6-qtcanvaspainter qt6-qtcanvaspainter-devel`.
Sans eux : `powertop` est installé mais demande root, donc les réveils sont comptés autrement (voir plus bas).

## Les scripts

Tous dans `scripts/perf/`, relançables, chacun écrit `docs/perf/data/<nom>-<étiquette>.json` :

- `face-bench.ts` (+ `FaceBench.qml`) : visage hors écran, 5 poses (repos, parle, danse, salto arrière, changement de
  piles) en lisse et en Spider-Verse, 90 images chacune, aux échelles 1 et 2. Relève `paintMs` (le JS) et le temps de
  `requestPaint` au signal `painted` (l'image complète). Résolution : la milliseconde (`Date.now()` du visage).
- `shell-cpu.ts` : CPU de quickshell (DMS), du démon, de bmo-pc et des workers sur 60 s : BMO caché, Island ouverte au
  repos, danse (un fichier audio muet lu par mpv, vu par MPRIS comme de la musique), réponse en streaming. Pilote DMS
  avec `dms ipc call heybmo` et lance son propre démon avec `BMO_VOICE_VOLUME=0`. L'historique est mis de côté et
  remis en place à la fin.
- `wakeups.ts` : réveils par seconde, BMO caché puis visible. `powertop --csv` demande root : sans root, le script
  compte les changements de contexte de chaque thread (`/proc/<pid>/task/*/status`), qui incluent chaque réveil.
- `backend.ts` : démarrage et mémoire du démon et de bmo-pc, ouverture de l'Island (à froid : pas de démon ; à chaud),
  temps jusqu'au premier mot par cerveau (celui en service, puis le cerveau local). Remet l'historique et le réglage
  du cerveau en place.
- `voice.ts` : chaque voix, 20 phrases anglaises fixes : chargement, premier son, temps par phrase, facteur temps réel,
  mémoire GPU (fdinfo DRM du worker et de ses enfants), phrases dites par la voix légère, mots ratés (whisper relit
  chaque phrase). Garde les sons dans `~/.cache/heybmo/perf/voice-<étiquette>/`.
- `dictation.ts` : de la fin de la parole au texte, avec `transcribe()` du démon et le prompt du dictionnaire, sur
  10 enregistrements français fixes (faits une fois par Chatterbox en français, `dictation-voices.py`, gardés dans
  `~/.cache/heybmo/perf/dictation/`), plus le `load time` de whisper.
- `frames.ts` : `bmo --frames` dans un cache vide (`XDG_CACHE_HOME` temporaire).

## Résultats

### Visage (`face-bench`), en ms, moyenne / p95

| Pose | JS, échelle 1 | image, échelle 1 | JS, échelle 2 | image, échelle 2 |
| --- | --- | --- | --- | --- |
| rest | 3.93 / 5 | 11.36 / 13 | 3.11 / 4 | 13.23 / 15 |
| sv-rest | 4.77 / 7 | 13.06 / 15 | 3.59 / 5 | 19.74 / 23 |
| talk | 3.93 / 5 | 11.53 / 13 | 2.98 / 4 | 13.48 / 14 |
| sv-talk | 4.73 / 8 | 13.03 / 16 | 3.53 / 5 | 19.78 / 24 |
| dance | 3.88 / 5 | 11.03 / 12 | 2.92 / 4 | 13.1 / 15 |
| sv-dance | 5.41 / 9 | 13.68 / 19 | 3.9 / 6 | 17.97 / 23 |
| backflip | 3.81 / 5 | 10.73 / 12 | 2.93 / 4 | 12.34 / 14 |
| sv-backflip | 4.93 / 7 | 16.11 / 26 | 4.51 / 7 | 31.34 / 64 |
| swap | 3.74 / 5 | 10.84 / 12 | 4.06 / 5 | 13.59 / 15 |
| sv-swap | 6.84 / 14 | 18.96 / 33 | 7.81 / 14 | 31.34 / 50 |

Repères de l'audit (Qt 6.4 hors écran) : 8 à 18 ms de JS, 22 à 57 ms par image. Ici, avec Qt 6.12 et ce processeur,
c'est 3 à 7 ms de JS et 11 à 31 ms par image : deux à trois fois moins. Le Spider-Verse coûte le plus, surtout le
changement de piles et le salto à l'échelle 2 (p95 jusqu'à 64 ms).

### CPU (`shell-cpu`, 60 s par état), % d'un cœur / changements de contexte par seconde

| État | quickshell | démon | bmo-pc | workers |
| --- | --- | --- | --- | --- |
| BMO caché | 0 % / 1/s | 0.2 % / 1/s | 0 % / 0/s | 0 % / 0/s |
| Island ouverte, repos | 42.7 % / 669/s | 0 % / 0/s | 0.1 % / 3/s | 0.2 % / 25/s |
| Danse (musique) | 46.1 % / 709/s | 0.1 % / 1/s | 0 % / 0/s | 0.1 % / 23/s |
| Réponse en streaming | 59.6 % / 1201/s | 1.3 % / 62/s | 0.1 % / 2/s | 1.4 % / 88/s |

Le point principal : **l'Island ouverte au repos coûte 43 % d'un cœur à quickshell**, presque autant que la danse
(46 %). Le visage tourne à 30 images par seconde au repos (12 en Spider-Verse), mais l'horloge avance à chaque image
de l'écran. Pendant une réponse, quickshell monte à 60 %.

### Réveils (`wakeups`, 30 s)

| | quickshell | démon | bmo-pc | workers |
| --- | --- | --- | --- | --- |
| BMO caché | 1/s | 2/s | 0 | 4/s |
| BMO visible (repos) | 684/s (44.8 %) | 0/s | 4/s | 34/s |

Caché, BMO ne réveille presque rien. Visible, quickshell fait environ 680 changements de contexte par seconde.

### Back end (`backend`)

| Mesure | Valeur | Repère de l'audit |
| --- | --- | --- |
| Démarrage du démon (jusqu'au socket) | 234 ms | |
| RSS du démon | 162 Mo au repos, 163 Mo avec le chat ouvert | 128 Mo |
| Démarrage de bmo-pc (réponse à `initialize`) | 230 ms | |
| RSS de bmo-pc | 126 Mo chacun, **2 bmo-pc** quand le chat est ouvert | 112 Mo, deux bmo-pc |
| Ouverture de l'Island jusqu'à la première image | 76 ms à froid, 77 ms à chaud | |
| Premier mot, cerveau CLI claude (Sonnet 5.5) | médiane 783 ms, premier essai 3458 ms | |
| Premier mot, cerveau local (Gemma 4 12B) | médiane 2886 ms, premier essai (chargement du modèle) 22352 ms | |

L'ouverture de l'Island est mesurée par des appels `dms ipc` successifs : sa précision est d'environ 10 ms.

### Voix (`voice`, 20 phrases anglaises)

| Voix | Chargement | Par phrase (moyenne) | Facteur temps réel | Mémoire GPU | Voix légère | Mots ratés |
| --- | --- | --- | --- | --- | --- | --- |
| hybrid-fish, prise 1 | 20,1 s | 5,75 s (p95 7,2 s) | 1,38 | (mesure fausse, corrigée ensuite) | 1/20 | 7/223 |
| hybrid-fish, prise 2 | 14,0 s | 5,45 s (p95 7,8 s) | 1,27 | 4 763 Mo | 0/20 | 6/223 |
| Piper | 0,6 s | 74 ms | 0,02 | 0 | 20/20 (c'est elle) | 10/223 |
| m3, fast | non installées sur ce portable | | | | | |

Le worker envoie une phrase entière d'un bloc : le premier son arrive donc à la fin de la phrase, soit 5,4 à 5,8 s
après la demande. Repère du dépôt : environ 5 s par phrase, 1,1 à 1,3 fois la durée, chargement 16 s. Les deux prises
serviront de référence de timbre pour la phase 3 (`~/.cache/heybmo/perf/voice-baseline/` et `voice-baseline-take2/`).

### Dictée (`dictation`, 10 enregistrements français)

Fin de la parole jusqu'au texte : **1241.4 ms** en moyenne (p95 1288 ms), dont un `load time` de whisper
de 300 ms à chaque appel (whisper-cli est relancé à chaque dictée). Taux d'erreur sur les mots :
7 % en moyenne (en partie « vingt » écrit « 20 »).

Un premier essai avec la voix d'espeak-ng donnait 33 % d'erreurs : trop robotique pour servir de repère, remplacée.

### `bmo --frames`

**91 s** (deux essais : 90 s, 91 s), 24 Mo de cache. Repère : environ 80 s.

## Remarques

- Ma première mesure « réponse en streaming » a ajouté 6 questions de test à l'historique BMO. Je les ai retirées
  (copie dans le scratchpad), et depuis, chaque script qui parle à BMO met l'historique de côté et le remet en place.
- Le cerveau en service est le CLI claude (Sonnet 5.5) dans `providers.json`, avec Gemma 4 12B en secours.
- Sur ce portable, le visage coûte surtout par sa cadence. Le coût par image est déjà bas. Les gains attendus
  viennent donc d'abord de V1, V5 et V6 (moins d'images), puis de V2, V3 et V12 (des images moins chères).
