# GPS Lab

An interactive, browser-based teaching and self-study application for exploring how GPS positioning works.

## Run on GitHub Pages

The application is a static website: the simulator runs in the browser, and lessons are loaded from a JSON file served with the site. No local Python server or third-party packages are required for visitors.

The GitHub Actions workflow publishes the site when changes are pushed to `main`. In the repository's **Settings → Pages**, choose **GitHub Actions** as the build and deployment source. The site will then be available at the Pages URL shown in that settings page. The same workflow can also be started manually from the **Actions** tab.

## Run locally on Windows

1. Install Python 3.10 or later from [python.org](https://www.python.org/downloads/), including the Python launcher.
2. Open PowerShell in this project folder.
3. Run `py app.py` to preview the site locally, then open the address printed in the terminal if a browser does not open automatically. This optional server is not needed for the GitHub Pages deployment.
4. On **Simulator**, choose an investigation, save the starting result for comparison, then follow the prompt to change a setting. The results update automatically; **Run simulation** also applies the current inputs.
5. Select **Learn & practise** for explanations, exercises and self-check questions.
6. Press `Ctrl+C` in the terminal to stop the server.

There are no third-party Python packages to install. If `py` is not available, try `python app.py`. The provided `requirements.txt` is a requirements document, **not** a pip dependency list.

Use **Save scenario** to download a JSON file and **Load scenario** to reopen one, including individual satellite changes. Older version 1 scenario files remain supported. Use **Export CSV** to download the current satellite observations and error contributions. Files are stored where your browser saves downloads; they are not automatically saved by the application. A fixed random seed makes comparisons repeatable.

If port 8765 is already in use, run `py app.py --port 8766`. To prevent automatic browser launch, add `--no-browser`.

## Activities

- **In a lesson:** choose **Four unknowns**, save the starting result, and disable a satellite. Ask learners to predict why the fix disappears. Use **Clock error** and the interactive 2D ranging exercise to distinguish range error from receiver clock bias.
- Clock bias controls use nanoseconds; the model multiplies time by the speed of light (0.299792458 m/ns) to obtain the equivalent range bias. Saved scenario files retain the existing `clock_bias_m` field in metres.
- **For atmospheric errors:** in the 2D ranging exercise, add random 2–5 m per-beacon delays, reveal the fitted position, then remove the known simulated delays and reveal again. A small residual alone does not establish accuracy. The ideal correction uses the known simulation values; actual atmospheric corrections are estimates.
- **For practical comparisons:** save a baseline and compare open sky with urban conditions, corrections, wet atmosphere or receiver averaging. Use the satellite controls to move, disable or weaken an individual satellite. The result explanation distinguishes position error from residual RMS and measurement contributions.
- **For receiver concepts:** set the incoming C/A signal, then adjust the receiver's local phase and Doppler. Compare the 32-chip alignment with the full-period correlation plot, and try serial and FFT searches. The marked simulated delay is teaching truth, not a receiver measurement. Step the simplified tracking loop, move an idealized satellite through time, and explore the receiver selectors.
- **For self-study:** read a lesson, attempt its exercise, and use the quiz for immediate feedback. Try an open-sky scenario, save it, and compare it with urban or tree-cover conditions using the same seed.
- **For analysis:** export observations as CSV. Pseudoranges include receiver clock bias and simulated error contributions, so they are not simply the geometric distances.

## How it works

GPS Lab generates a synthetic GPS geometry and pseudorange measurements, then estimates receiver position and clock bias. Its signal-path visualization is a receiver-centred schematic, and the polar sky plot shows azimuth and elevation, including blocked and manually disabled satellites. Neither is a live sky view. A separate local east/north plot shows the estimated position relative to simulated truth. Errors and corrections are approximations for exploring concepts, not predictions of real-world receiver performance.

The model creates receiver-centred satellite directions at an illustrative GPS orbital radius, converts the receiver's WGS 84 latitude, longitude and altitude to Earth-centred coordinates, and adds clock bias and error terms to the geometric ranges. An iterative least-squares solver estimates three position coordinates and clock bias from the received pseudoranges. Its residual RMS describes measurement fit, not actual accuracy: in particular, four observations can fit four unknowns closely even when the position is wrong.

The seed controls the synthetic geometry, error draws, and the simple random obstruction model. Trees and urban settings increase multipath and reduce displayed signal strength; they can also block satellites. Users can change individual azimuths and elevations, exclude satellites, and add attenuation. Manually added attenuation scales receiver noise by `10^(dB/20)`; this is illustrative and does not weight the solver or simulate loss of lock. The wet-atmosphere setting multiplies the tropospheric term by 1.5, not a weather forecast or rain-fade model. The averaging option scales only independent receiver noise by `1/sqrt(10)`, representing an idealized average of ten readings rather than a time series; it does not reduce multipath or atmospheric bias. DGPS and SBAS options reduce selected simulated errors by fixed factors; they do not model reference stations, geographic coverage, real correction messages, or integrity. The observation table and CSV show the remaining error terms after these illustrative adjustments.

The acquisition experiment generates one 1,023-chip L1 C/A code period for PRNs 1–5 and compares serial and FFT cyclic correlations at one complex sample per chip with deterministic interference and a selectable Doppler hypothesis. Doppler hypotheses are tried individually, not searched automatically. A separate step-by-step early–late tracking activity uses a triangular correlation approximation and fixed loop gain. These are educational demonstrations, not an RF signal generator or a complete receiver: they do not simulate carrier tracking, navigation data or real signal loss.

The optional moving-constellation mode uses 24 idealized circular 55°-inclination orbits in six planes, Earth rotation and a 5° elevation mask to select up to the requested number of highest satellites. Its time is relative to an arbitrary starting geometry, not a calendar date. Satellite identifiers and orbits are synthetic and not real ephemerides. Error draws are assigned in current elevation order, so changing time does not preserve each satellite's error draw. **Show this satellite's ground track** sets the ground-track diagram to the selected satellite and current time; subsequent changes are independent until the button is used again. The ground track always shows the unmodified orbit, not any manual sky-direction override. Earth rotation during individual signal travel is not modelled.

The lessons and interactive references cover system segments, trilateration, GPS frequencies and codes, navigation messages, receiver starts, acquisition and tracking, error sources and mitigation, other GNSS, applications, and modernization. Startup descriptions are conceptual, not startup-time simulations. The application does **not** decode navigation messages, simulate other constellations, or implement operational DGPS/SBAS.

All simulation runs in the visitor's browser; no scenario data is sent to a server. Scenario and CSV exports are local browser downloads. The Python standard-library server is retained only as an optional local preview and listens on `127.0.0.1`.

## Development

Run the tests from the project directory:

```powershell
py -m unittest discover -s tests -v
node --test tests/*.test.mjs
```

The evolving functional requirements and known limitations are maintained in [requirements.txt](requirements.txt). The GitHub Pages workflow packages `web/` with `data/lessons.json` into a static site artifact.
