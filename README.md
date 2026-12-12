# Aviary Telemetry

A research prototype for bringing camera feeds, sensor readings, and operational records together for oversight and accountability.

![CCTV review workspace showing real reference footage, camera channels, and real-time motion screening](screenshots/cctv-review.png)

Configure sources in **Workspace settings**. The prototype includes local motion screening, a sensor registry with manual readings, and a separate sample investigation. See the [research notes](RESEARCH.md) and [footage attribution](public/cctv/ATTRIBUTION.md).

## Run locally

```sh
npm ci
npm run desktop
```

Open **CCTV intelligence** to screen the reference recording, a configured channel, or a device camera.
