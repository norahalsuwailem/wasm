# Data

`wasm_dataset_25.zip` is the dataset uploaded to the training notebook (YOLO format, `train/`, `valid/`, `test/` with `images/` and `labels/`).

- Source: **flood-1** from Roboflow Universe (CC BY 4.0), re-labelled by vehicle type and water level.
- The zip has 25 classes (person, bicycle, sedan, SUV, pickup, bus × L0–L3, plus flood). The notebook merges sedan / SUV / pickup / bus into `vehicle`, drops bicycle and flood (no examples), converts polygons to boxes and skips broken images, giving the 8 training classes:

| id | class | id | class |
|---|---|---|---|
| 0 | person_L0 | 4 | vehicle_L0 |
| 1 | person_L1 | 5 | vehicle_L1 |
| 2 | person_L2 | 6 | vehicle_L2 |
| 3 | person_L3 | 7 | vehicle_L3 |

L0–L3 describe how high the water reaches on the object (L0 = dry).
