# Models

| File | Use |
|---|---|
| `best.pt` | PyTorch weights (Ultralytics YOLO26m), for Python / re-export |
| `best_mlpackage.zip` | Core ML model for iOS. Unzip to get `best.mlpackage` |

The Core ML model includes NMS and uses a confidence threshold of 0.2 (the same value used for the app metrics in `../results`). Input image size is 640.

## Python

```python
from ultralytics import YOLO
model = YOLO("models/best.pt")
results = model.predict("road.jpg", conf=0.2, imgsz=640)
```

## Swift (Vision)

```swift
let model = try VNCoreMLModel(for: best(configuration: .init()).model)
let request = VNCoreMLRequest(model: model) { req, _ in
    for obs in req.results as? [VNRecognizedObjectObservation] ?? [] {
        let label = obs.labels.first?.identifier ?? ""   // e.g. "vehicle_L2"
        let level = Int(label.suffix(1)) ?? 0            // 0...3
        // map level → approximate depth range and advice for the user's vehicle
    }
}
```

The class name used in Swift depends on the file name added to Xcode (`best.mlpackage` → `best`).
