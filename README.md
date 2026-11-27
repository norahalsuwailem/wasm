<p align="center">
  <img src="assets/brand/wasm-logo.png" alt="Wasm logo" width="220">
</p>

<h1 align="center">Wasm (وَسم)</h1>
<p align="center"><b>«قبل لا تطلع.. اسأل وَسم»</b><br>Flood-depth awareness for drivers in Riyadh, from traffic-camera images</p>

---

## Problem

During heavy rain, water quickly collects in Riyadh's underpasses, low-lying roads, and wadi crossings. Drivers usually do not know a road is flooded when they choose it; they only find out when they reach the water. At that point they cannot judge how deep it is, so they either drive into dangerous water or turn back and take long detours. Existing road warnings are general and do not consider vehicle type, even though the same depth that is safe for a truck can be risky for a small car.

## Solution

Wasm uses computer vision on traffic-camera images. A YOLO26m model detects vehicles and people and classifies how high the water reaches on them (levels L0–L3). Each level is mapped to an approximate depth range, which becomes a road-segment status and vehicle-specific advice, so drivers can decide before they leave whether to go now, wait, or take an alternative route.

```
Traffic camera → YOLO26m (person / vehicle + water level L0–L3) → approximate depth → segment status → advice for your vehicle
```

| Level | Approx. depth | Segment status |
|---|---|---|
| L0 | < 4 cm | No flooding detected |
| L1 | 4–10 cm | Caution |
| L2 | 10–20 cm | Not allowed for small cars |
| L3 | > 20 cm | Closed |

Vehicle limits used by the app (project settings, not safety guarantees): small car 10 cm, SUV 15 cm, truck 20 cm. Depth categories follow Maghsoodifar et al. (2025).

## Model

| Item | Value |
|---|---|
| Model | YOLO26m (Ultralytics), 20.4M parameters, from COCO weights |
| Classes | 8: `person_L0–L3`, `vehicle_L0–L3` (sedan / SUV / pickup / bus merged into `vehicle`) |
| Data | 800 images: 494 train / 204 valid / 102 test; 1,403 labelled objects in train |
| Cleaning | 437 unlabelled people/vehicles masked in 189 train images |
| Training | 640 px, batch 16, 149 epochs (early stop), best at epoch 99, 1.2 h on Tesla T4 |
| Speed | ~12 ms per image on GPU |
| Deployment | Core ML (`best.mlpackage`, NMS inside, confidence 0.2) |

## Results

App metrics on the test set (102 images, 273 objects, confidence 0.2):

| Found | Level correct | Level ±1 | Exact | mAP50 | Precision / Recall |
|---|---|---|---|---|---|
| 82.4% | 61.5% | 79.5% | 61.5% | 0.523 | 0.525 / 0.550 |

| Split | mAP50 | mAP50-95 | Precision | Recall |
|---|---|---|---|---|
| valid | 0.366 | 0.186 | 0.398 | 0.389 |
| test | 0.523 | 0.246 | 0.525 | 0.550 |

The test set has no L0 objects, so its numbers are higher; **valid is the safer estimate**. Per-class results and other confidence thresholds are in [`results/`](results/evaluation_2026-11-25.txt).

## Repository structure

```
wasm/
├── data/            Dataset (YOLO format) used by the training notebook
├── notebooks/       Colab training notebook, with outputs of the final run
├── models/          best.pt (PyTorch) and best_mlpackage.zip (Core ML for iOS)
├── results/         Final evaluation numbers
├── app-prototype/   Riyadh map + storm scenarios, simulated iPhone app (HTML)
├── presentation/    Interactive 8-section presentation (Three.js + GSAP)
└── assets/brand/    Wasm logo, symbol and app icon
```

## Getting started

**Re-train the model** (about 1–1.5 hours on a free T4):
1. Open [`notebooks/wasm_train_colab.ipynb`](notebooks/wasm_train_colab.ipynb) in Google Colab.
2. Runtime → Change runtime type → **T4 GPU**, then Run all.
3. When asked, upload `data/wasm_dataset_25.zip`. Step 2 should print `train labels found: 1403`.
4. At the end, Colab downloads `best.pt` and `best_mlpackage.zip`; put them in `models/`.

**Use the model on iOS**: unzip `models/best_mlpackage.zip` and add `best.mlpackage` to the Xcode project. With Vision it returns `VNRecognizedObjectObservation`s whose labels are the 8 classes above. See [`models/README.md`](models/README.md).

**Run the map prototype** (Python 3.8+, no extra packages):
```bash
cd app-prototype
python build_map.py --source storm --out riyadh_storm.html
```

**Open the presentation**: see [`presentation/README.md`](presentation/README.md).

## Status

| | |
|---|---|
| Done | Dataset preparation, YOLO26m training and evaluation, Core ML export |
| In progress | iOS app (SwiftUI) with on-device Core ML |
| Simulated | Map locations, storm scenarios, forecasts and closures in the prototype and presentation |
| Planned | More data (especially L0/L1), field validation of depth estimates, authorised live camera data |

## Team

Tuwaiq Academy, Data Science & AI Bootcamp, Unit 7 (Computer Vision) final project.

نوره السويلم · ربى العتيبي · رغد القحطاني · ريهام الفقيري

## Credits and licences

- Dataset based on **flood-1** from Roboflow Universe (CC BY 4.0).
- Model trained with [Ultralytics YOLO](https://github.com/ultralytics/ultralytics) (AGPL-3.0).
- Map prototype bundles [Leaflet](https://leafletjs.com) (BSD-2-Clause).
- The presentation uses the Thmanyah typeface when it is available locally. The font files are **not** included in this repository, in line with their licence.
