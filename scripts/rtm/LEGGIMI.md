# Lettura precisa (RTMW) dell'Analisi del gesto

Strumenti usati per scegliere, provare e impacchettare il secondo modello del corpo (RTMW-l di OpenMMLab).
Nell'app il codice è in `src/lib/arcieri/rtm-pose.ts` (modello nel browser) e `src/lib/arcieri/rtm-fuse.ts`
(unione con MediaPipe); i modelli stanno in `public/modelli` (vedi `LEGGIMI.txt` lì per origine e licenza).

## File

- `rtm.py`: RTMDet-nano + RTMPose/RTMW con onnxruntime come rtmlib (pre e post-elaborazione di riferimento).
- `run.py <id>`: MediaPipe (pose heavy + mani, come l'app) e RTMPose sugli stessi fotogrammi di un video.
- `cmp.py <id>...`: tremolio, disaccordo, mani trovate e scambi sinistra/destra delle due letture
  (`TAG=rtmw` per i risultati di RTMW).
- `fuse.py <id> <tag> <uscita.json>`: le due letture unite nel formato dell'app (stesse regole di `rtm-fuse.ts`;
  il risultato TypeScript coincide con questo al millesimo di pixel).
- `pack.py <modello.onnx> <uscita.rtm> [--check]`: formato compatto "RTMQ" (pesi int8 a blocchi di 64 con scala
  float16, il resto del file identico; `--check` scrive anche il file ONNX ricostruito per le prove).

Fotogrammi: `ffmpeg -i video.mp4 -vf scale=-2:960 -q:v 3 rtmeval/frames/<id>/f%04d.jpg`.
Modelli in `modelli/` (non nel repository): `rtmw-l.onnx`, `rtmdet_nano.onnx`, `pose_landmarker_heavy.task`,
`hand_landmarker.task`.

## Risultati sui 6 video di prova (novembre 2026)

- RTMW-l, sui punti delle braccia: tremolio raro (95° percentile) più basso di MediaPipe (6-9 px contro 8-14 px
  su 960); mani trovate nel 93-100% dei fotogrammi (MediaPipe 6-96%); nessuno scambio sinistra/destra
  (MediaPipe 12 in un video ripreso con l'arciere girato).
- RTMPose-m wholebody (provato prima) sbagliava il braccio della corda in ancoraggio visto di fronte: scartato.
- Con MediaPipe da solo la sagoma 3D spariva proprio in ancoraggio in 2 video su 6 (102796, 102806); con la
  lettura doppia c'è in tutti i fotogrammi.
- Pesi int8: differenza mediana 0-1,3 px sul corpo e 1,5 px sulle mani rispetto ai pesi float32.
- Preparazione nel browser (canvas) contro OpenCV: 1,6 px di mediana (un passo della griglia SimCC).
