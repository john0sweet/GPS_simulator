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
6. Select **Lesson companion** to step through one interactive element for each slide of the taught GPS brief (see below).
7. Press `Ctrl+C` in the terminal to stop the server.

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

GPS Lab takes satellite geometry from the globe's CelesTrak constellation by default, generates pseudorange measurements with illustrative errors, then estimates receiver position and clock bias. The polar sky plot (**View from the ground**) shows azimuth and elevation: satellites used for the fix are red, manually excluded satellites are pink with a dashed ring, and satellites blocked by the environment are orange. The **Satellites used** card shows how many satellites in view were used (for example "7 of 8") and how many were excluded or blocked; a local east/north plot shows the estimated position relative to simulated truth. These are not live receiver measurements. Errors and corrections are approximations for exploring concepts, not predictions of real-world receiver performance.

**Signals in space** animates all objects returned in CelesTrak's GPS operational group. Footprints are not drawn until a satellite is selected. Playback starts at 600× and can be paused or changed. Drag the globe or use the arrow buttons to rotate it, and use the zoom slider to enlarge it. Click a satellite or choose one in **Highlight satellite** to highlight its marker and its 5° minimum-elevation footprint in orange as it moves; the ground area inside that footprint is lightly shaded. The selector includes satellites hidden behind Earth or outside the view; their footprint is visible only on the near side. Choose **None** to clear the highlight. Click a point on the visible surface to set the receiver's latitude and longitude; the simulation recalculates and the gold marker follows those fields, including when a scenario is loaded. Altitude is unchanged. With the default **CelesTrak GPS constellation (globe)** satellite geometry, the satellites used in the position fix are drawn in red with red lines to the receiver, and the clock line shows how many there are. In other geometry modes, the globe instead shows in red every satellite at least 5° above the receiver's horizon. A highlighted satellite keeps its orange marker, but its line stays red. A satellite excluded with **Use this satellite** turns pink and its line to the receiver becomes dashed red. Excluding a satellite without editing its azimuth or elevation leaves it following the live constellation. Keyboard users can enter coordinates directly in Simulation setup. Zooming may move satellites outside the canvas. On wide screens the globe and the **View from the ground** sky plot appear side by side, so both can be watched together; on narrower screens they stack. Data-source details, image credits and the satellite list are under **About this view and the satellite data**.

The globe automatically pauses when you use the clock or mitigation controls, or interact with the ranging, acquisition or tracking exercises; select **Play** to resume. These separate demonstrations do not themselves use the globe's satellite data. The list shows every object in the downloaded group; objects behind Earth can be occluded. The visualization fetches current public orbital data directly from CelesTrak when the page loads, so an internet connection is required and CelesTrak receives the browser's network request. A data error is displayed if loading fails. The elements' epoch dates are shown; the list does not establish real-time satellite health, and stale elements or rapid simulated time advancement reduce reliability.

The globe uses simplified two-body propagation of public GP mean elements, **not SGP4**, and approximate Earth rotation. These are representative positions, not precise current satellite ephemerides. The Earth image is a static NASA Blue Marble composite; satellite altitude is compressed for readability. Footprints assume a spherical Earth and unobstructed line of sight, not actual signal strength, health or guaranteed service. In CelesTrak geometry, the simulation uses these same approximate positions at the globe's simulated time and refreshes about once a second while the globe plays, unless a form control has focus. Pause the globe to hold the geometry fixed; choosing an investigation or saving a baseline pauses it automatically. Scenario files do not store the globe time, so loading a CelesTrak scenario uses the current globe time.

Earth imagery credit: NASA/Goddard Space Flight Center Scientific Visualization Studio; Blue Marble data courtesy of Reto Stockli (NASA/GSFC) and NASA's Earth Observatory. [Source and credits](https://svs.gsfc.nasa.gov/2915/).

The model creates receiver-centred satellite directions at an illustrative GPS orbital radius, converts the receiver's WGS 84 latitude, longitude and altitude to Earth-centred coordinates, and adds clock bias and error terms to the geometric ranges. An iterative least-squares solver estimates three position coordinates and clock bias from the received pseudoranges. Its residual RMS describes measurement fit, not actual accuracy: in particular, four observations can fit four unknowns closely even when the position is wrong.

**Satellite geometry** selects CelesTrak (default), a seeded **Synthetic teaching sky**, or an **Idealized moving constellation**. In CelesTrak mode, up to the requested number of highest satellites above 5° are used, identified by PRN (for example G13), and their real positions are used unless a satellite's direction is overridden. Scenario files saved without a geometry setting load as synthetic. The seed controls the synthetic geometry, error draws, and the simple random obstruction model. Trees and urban settings increase multipath and reduce displayed signal strength; they can also block satellites. Users can change individual azimuths and elevations, exclude satellites, and add attenuation. Manually added attenuation scales receiver noise by `10^(dB/20)`; this is illustrative and does not weight the solver or simulate loss of lock. The wet-atmosphere setting multiplies the tropospheric term by 1.5, not a weather forecast or rain-fade model. The averaging option scales only independent receiver noise by `1/sqrt(10)`, representing an idealized average of ten readings rather than a time series; it does not reduce multipath or atmospheric bias. DGPS and SBAS options reduce selected simulated errors by fixed factors; they do not model reference stations, geographic coverage, real correction messages, or integrity. The observation table and CSV show the remaining error terms after these illustrative adjustments.

The acquisition experiment generates one 1,023-chip L1 C/A code period for PRNs 1–5 and compares serial and FFT cyclic correlations at one complex sample per chip with deterministic interference and a selectable Doppler hypothesis. Doppler hypotheses are tried individually, not searched automatically. A separate step-by-step early–late tracking activity uses a triangular correlation approximation and fixed loop gain. These are educational demonstrations, not an RF signal generator or a complete receiver: they do not simulate carrier tracking, navigation data or real signal loss.

The optional moving-constellation mode uses 24 idealized circular 55°-inclination orbits in six planes, Earth rotation and a 5° elevation mask to select up to the requested number of highest satellites. Its time is relative to an arbitrary starting geometry, not a calendar date. Satellite identifiers and orbits are synthetic and not real ephemerides. Error draws are assigned in current elevation order, so changing time does not preserve each satellite's error draw. **Show this satellite's ground track** sets the ground-track diagram to the selected satellite and current time; subsequent changes are independent until the button is used again. The ground track always shows the unmodified orbit, not any manual sky-direction override. Earth rotation during individual signal travel is not modelled.

The lessons and interactive references cover system segments, trilateration, GPS frequencies and codes, navigation messages, receiver starts, acquisition and tracking, error sources and mitigation, other GNSS, applications, and modernization. Startup descriptions are conceptual, not startup-time simulations. The application does **not** decode navigation messages or implement operational DGPS/SBAS, and the main simulator uses GPS only; the Lesson companion's other-constellation view uses idealised orbits for comparison.

All simulation runs in the visitor's browser; no scenario data is sent to a server. The constellation visualization requests public orbital data from CelesTrak as described above. Scenario and CSV exports are local browser downloads. The Python standard-library server is retained only as an optional local preview and listens on `127.0.0.1`.

## Lesson companion

The **Lesson companion** tab pairs each visible slide of the taught GPS brief (49 slides, from "How GPS knows where you are" to "Receiver choices") with a small interactive element. The slide deck itself is not part of the repository.

- **Navigate** with the slide list, the ← / → buttons, or the ←, →, Page Up and Page Down keys (when no control has focus). Each slide has a shareable link such as `#slide-9`.
- **Presenting view** hides the slide list and enlarges the diagram for projection.
- Each element shows a learning objective, live readout, **Try this** prompts for self-study, and **Model notes and limits** describing simplifications.
- Navigation-warfare elements (slides 122–149) are conceptual awareness aids using illustrative or synthetic data. They show effects, detection and resilience, not real-world interference locations or operational techniques.

Elements live in `web/slides/part-a.js` … `part-f.js` and share drawing and orbit helpers in `web/slides/kit.js`. `web/lesson.js` lists the slides and mounts each element's controls, canvas and readout.

## Development

Run the tests from the project directory:

```powershell
py -m unittest discover -s tests -v
node --test tests/*.test.mjs
```

The evolving functional requirements and known limitations are maintained in [requirements.txt](requirements.txt). The GitHub Pages workflow packages `web/` with `data/lessons.json` into a static site artifact.
