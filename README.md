# GPS Lab

An interactive, browser-based teaching and self-study application for exploring how GPS positioning works.

## Run on GitHub Pages

The application is a static website: the simulator runs in the browser, and lessons are loaded from a JSON file served with the site. No local Python server or third-party packages are required for visitors.

The GitHub Actions workflow publishes the site when changes are pushed to `main`. In the repository's **Settings → Pages**, choose **GitHub Actions** as the build and deployment source. The site will then be available at the Pages URL shown in that settings page. The same workflow can also be started manually from the **Actions** tab.

## Run locally on Windows

1. Install Python 3.10 or later from [python.org](https://www.python.org/downloads/), including the Python launcher.
2. Open PowerShell in this project folder.
3. Run `py app.py` to preview the site locally, then open the address printed in the terminal if a browser does not open automatically. This optional server is not needed for the GitHub Pages deployment.
4. On **Simulator**, change the environment, satellite count or error strength. The results update automatically; **Run simulation** also applies the current inputs.
5. Select **Learn & practise** for explanations, exercises and self-check questions.
6. Press `Ctrl+C` in the terminal to stop the server.

There are no third-party Python packages to install. If `py` is not available, try `python app.py`. The provided `requirements.txt` is a requirements document, **not** a pip dependency list.

Use **Save scenario** to download a JSON file and **Load scenario** to reopen one. Use **Export CSV** to download the current satellite observations and error contributions. Files are stored where your browser saves downloads; they are not automatically saved by the application. A fixed random seed makes comparisons repeatable.

If port 8765 is already in use, run `py app.py --port 8766`. To prevent automatic browser launch, add `--no-browser`.

## Activities

- **In a lesson:** introduce the space, control and user segments, then use the satellite and clock controls to discuss the four unknowns. Ask learners to predict what changes before running the simulation.
- **For self-study:** read a lesson, attempt its exercise, and use the quiz for immediate feedback. Try an open-sky scenario, save it, and compare it with urban or tree-cover conditions using the same seed.
- **For analysis:** export observations as CSV. Pseudoranges include receiver clock bias and simulated error contributions, so they are not simply the geometric distances.

## How it works

GPS Lab generates a synthetic GPS geometry and pseudorange measurements, then estimates receiver position and clock bias. Its visualization is a receiver-centred schematic of satellites and signal paths, not a map, a live sky view, or a depiction of actual orbital tracks. The position error compares the estimated position with the known simulated truth. Errors and corrections are approximations for exploring concepts, not predictions of real-world receiver performance.

The model creates receiver-centred satellite directions at an illustrative GPS orbital radius, converts the receiver's WGS 84 latitude, longitude and altitude to Earth-centred coordinates, and adds clock bias and error terms to the geometric ranges. An iterative least-squares solver estimates three position coordinates and clock bias from the received pseudoranges. Its residual RMS describes measurement fit, not actual accuracy: in particular, four observations can fit four unknowns closely even when the position is wrong.

The seed controls the synthetic geometry, error draws, and the simple random obstruction model. Trees and urban settings increase multipath and reduce displayed signal strength; they can also block satellites. Signal strength is illustrative and does not weight the solver. DGPS and SBAS options reduce selected simulated errors by fixed factors; they do not model reference stations, geographic coverage, real correction messages, or integrity. The observation table and CSV show the remaining error terms after this illustrative correction. Satellite motion, Earth rotation during signal travel, actual ephemerides, and real signal propagation are not modelled.

The lessons cover system segments, trilateration, GPS frequencies and codes, navigation messages, receiver starts, acquisition and tracking, error sources and mitigation, other GNSS, and applications and modernization. The simulator does **not** generate real RF signals, perform signal acquisition/tracking, decode navigation messages, simulate other constellations, or implement operational DGPS/SBAS.

All simulation runs in the visitor's browser; no scenario data is sent to a server. Scenario and CSV exports are local browser downloads. The Python standard-library server is retained only as an optional local preview and listens on `127.0.0.1`.

## Development

Run the tests from the project directory:

```powershell
py -m unittest discover -s tests -v
node --test tests/*.test.mjs
```

The evolving functional requirements and known limitations are maintained in [requirements.txt](requirements.txt). The GitHub Pages workflow packages `web/` with `data/lessons.json` into a static site artifact.
