# Sound Keyboard

A browser toy that listens to typing and guesses the keys from the sound of each tap.

![Sound Keyboard](preview.png)

## Run it

The microphone API needs a secure context, so serve the folder over localhost:

```bash
python3 -m http.server 8127
```

Open <http://localhost:8127/> in Chrome, Brave, or another Chromium browser. Use the built-in microphone; external/Bluetooth inputs are rejected.

## How it works

- `level.js` is an AudioWorklet. Every 20 ms it reports loudness, peak, spectral centroid, and eight log-spaced band energies.
- `sound.js` detects tap onsets with a rolling noise floor plus a transient/peak check.
- Before training, each tap maps to three candidate keys using a pitch/timbre heuristic.
- **Train keyboard** records a labelled calibration set: type the pangram three times, one word at a time. A tiny nearest-neighbour classifier (9 features per tap) is trained in the browser and stored in `localStorage`.
- During calibration, keydown events verify the typed word. A word is only accepted when both the typed letters and the acoustic tap count match.
- Normal capture stays acoustic: keydown is used only for calibration labels and verification.

## Training

1. Click **Train keyboard**.
2. Type each highlighted word, then press space.
3. If you make a mistake, press Backspace to reset the word or click **Retry word**. **Skip word** skips it.
4. Complete three passes through “the quick brown fox jumps over the lazy dog”.
5. The model is saved locally and the badge changes to **Trained**.

## Caveats

- This is a speculative acoustic toy, not a keylogger. A single laptop microphone cannot reliably identify every key.
- The training screen reports leave-one-out accuracy once there are enough samples.
- Audio and the trained model stay in the browser. Nothing is uploaded.
- Accuracy improves with a quiet room, consistent typing, and a close or contact microphone.

## Files

- `index.html` — UI and styles
- `level.js` — AudioWorklet spectral analysis
- `sound.js` — tap detection, candidate decoding, calibration and classifier
