# Prints a loudness curve (dB per half second) for each file, to find intros, endings and fade-outs.
import subprocess, sys, numpy as np
for f in sys.argv[1:]:
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', '8000', '-f', 'f32le', '-'], capture_output=True).stdout
    x = np.frombuffer(raw, np.float32); n = 4000
    db = [20 * np.log10(np.sqrt(np.mean(x[i:i + n] ** 2)) + 1e-9) for i in range(0, len(x) - n + 1, n)]
    print(f, len(x) / 8000, ' '.join(f'{d:.0f}' for d in db))
