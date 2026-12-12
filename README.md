# Aviary Telemetry

A research prototype that links poultry farm footage to operational records for oversight and accountability.

![CCTV review workspace showing moving sample footage, real-time motion screening, and evidence review](screenshots/cctv-review.png)

The local build screens frames as the sample clips, an imported recording, or a local camera plays. It highlights regions where motion is detected and logs the intervals. The bundled clips are synthetic. Archive labels, record links, and query answers use sample data. See the [ongoing research notes](RESEARCH.md) for the proposed reconciliation method and evaluation.

## Run locally

```sh
npm ci
npm run desktop
```

Open **CCTV intelligence** to watch motion screening on the sample replay. Select **Import recording** to screen a file during playback or **Use local camera** to screen a device camera.
