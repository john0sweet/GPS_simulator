import {parseElements, satellitePosition, footprintPoints, elevationAngle} from "./constellation.js";

const DATA_URL = "https://celestrak.org/NORAD/elements/gp.php?GROUP=gps-ops&FORMAT=json";
const DEG = Math.PI / 180;
const EARTH_RADIUS = 94;
const FIX_MASK_DEG = 5;
const FIX_COLOR = "#ff4d4f";
const EXCLUDED_COLOR = "#ff9fd0";
const EARTH_RADIUS_M = 6371000;

// Simulator satellite IDs follow the PRN in CelesTrak names such as "GPS BIIR-2  (PRN 13)".
export function satelliteId(record, index) {
  const prn = /PRN\s*0*(\d{1,2})\)/.exec(record.OBJECT_NAME || "");
  return prn && Number(prn[1]) >= 1 && Number(prn[1]) <= 32 ? `G${prn[1].padStart(2, "0")}` : `S${String(index + 1).padStart(2, "0")}`;
}

// Simplified geographic outlines; these deliberately do not imply survey accuracy.
const LAND = [
  [[-168,70],[-140,70],[-125,60],[-123,50],[-130,48],[-125,32],[-110,22],[-98,18],[-82,25],[-80,34],[-65,45],[-53,48],[-60,58],[-90,72],[-120,72]],
  [[-81,12],[-70,8],[-60,5],[-50,-2],[-35,-8],[-40,-22],[-53,-35],[-68,-55],[-75,-40],[-80,-10]],
  [[-18,36],[0,37],[11,35],[25,32],[33,28],[44,12],[50,10],[40,-12],[32,-30],[20,-35],[12,-28],[0,-5],[-12,5],[-17,15]],
  [[-10,36],[-10,55],[5,60],[20,70],[45,70],[55,60],[80,72],[110,70],[140,55],[160,60],[180,55],[160,45],[135,45],[120,30],[105,10],[75,8],[60,25],[45,30],[30,40],[15,45]],
  [[112,-11],[135,-12],[153,-25],[145,-39],[125,-35],[114,-25]],
  [[-52,60],[-43,60],[-20,75],[-40,83],[-60,80]],
  [[-180,-70],[-120,-73],[-60,-70],[0,-72],[60,-70],[120,-73],[180,-70]],
];

// Outline of the near-side part of a spherical cap, from its boundary ring in view coordinates
// [east, north, depth] (unit vectors, depth > 0 faces the viewer). Hidden ring sections are replaced by
// the stretch of Earth's limb that lies inside the cap, so far-side coverage never shades the near side.
export function visibleCapOutline(ring) {
  const points = ring.length > 1 && ring[0].every((value, i) => Math.abs(value - ring.at(-1)[i]) < 1e-12) ? ring.slice(0, -1) : ring.slice();
  const first = points.findIndex(([, , depth]) => depth > 0);
  if (first < 0) return [];
  const sum = points.reduce((total, point) => total.map((value, i) => value + point[i]), [0, 0, 0]);
  const length = Math.hypot(...sum);
  if (length < 1e-12) return [];
  const center = sum.map((value) => value / length);
  const cosCap = points[0].reduce((total, value, i) => total + value * center[i], 0);
  const inside = (angle) => Math.cos(angle) * center[0] + Math.sin(angle) * center[1] >= cosCap;
  const ordered = [...points.slice(first), ...points.slice(0, first)];
  const outline = [];
  let exit = null;
  for (let i = 0; i < ordered.length; i++) {
    const a = ordered[i], b = ordered[(i + 1) % ordered.length];
    if (a[2] > 0) outline.push([a[0], a[1]]);
    if ((a[2] > 0) === (b[2] > 0)) continue;
    const t = a[2] / (a[2] - b[2]);
    const angle = Math.atan2(a[1] + t * (b[1] - a[1]), a[0] + t * (b[0] - a[0]));
    if (a[2] > 0) { exit = angle; outline.push([Math.cos(angle), Math.sin(angle)]); continue; }
    let delta = Math.atan2(Math.sin(angle - exit), Math.cos(angle - exit));
    if (!inside(exit + delta / 2)) delta -= Math.sign(delta || 1) * Math.PI * 2;
    const steps = Math.max(1, Math.ceil(Math.abs(delta) / (2 * DEG)));
    for (let step = 1; step <= steps; step++) {
      const limb = exit + delta * step / steps;
      outline.push([Math.cos(limb), Math.sin(limb)]);
    }
  }
  return outline;
}

function surface(lon, lat) {
  const phi = lat * DEG, lambda = lon * DEG;
  return [Math.cos(phi) * Math.cos(lambda), Math.cos(phi) * Math.sin(lambda), Math.sin(phi)];
}

export function globeCoordinates(x, y, center, radius, longitude, latitude) {
  const east = (x - center[0]) / radius;
  const north = (center[1] - y) / radius;
  const distance = east * east + north * north;
  if (distance > 1) return null;
  const depth = Math.sqrt(Math.max(0, 1 - distance));
  const lon = longitude * DEG, lat = latitude * DEG;
  const forward = depth * Math.cos(lat) - north * Math.sin(lat);
  const z = depth * Math.sin(lat) + north * Math.cos(lat);
  const earthX = forward * Math.cos(lon) - east * Math.sin(lon);
  const earthY = forward * Math.sin(lon) + east * Math.cos(lon);
  return {
    latitude_deg: Math.asin(Math.max(-1, Math.min(1, z))) / DEG,
    longitude_deg: Math.atan2(earthY, earthX) / DEG,
  };
}

export function bindDemonstrationPause(globe, root = document) {
  for (const title of ["ranging-title", "acquisition-title", "tracking-title"]) {
    const section = root.getElementById(title).closest("section");
    for (const event of ["pointerdown", "focusin", "input", "change"]) {
      section.addEventListener(event, globe.pauseForDemonstration);
    }
  }
  for (const id of ["clock_bias_ns", "correction", "averaging"]) {
    for (const event of ["focusin", "input", "change"]) {
      root.getElementById(id).addEventListener(event, globe.pauseForDemonstration);
    }
  }
}

export function createReceiverLink(globe, latitude, longitude, status, schedule) {
  return {
    select(position) {
      latitude.value = position.latitude_deg.toFixed(6);
      longitude.value = position.longitude_deg.toFixed(6);
      schedule();
    },
    sync() {
      if (!latitude.value.trim() || !longitude.value.trim() || !latitude.checkValidity() || !longitude.checkValidity()) {
        globe.setReceiver(null);
        status.textContent = "Enter valid latitude and longitude.";
        return;
      }
      const position = {latitude_deg: Number(latitude.value), longitude_deg: Number(longitude.value)};
      globe.setReceiver(position);
      status.textContent = `Receiver: ${position.latitude_deg.toFixed(4)}°, ${position.longitude_deg.toFixed(4)}°`;
    },
  };
}

export function createGlobe({onSelect = () => {}, onConstellation = () => {}} = {}) {
  const canvas = document.getElementById("space");
  const CENTER = [canvas.width / 2, canvas.height / 2];
  const ctx = canvas.getContext("2d");
  const status = document.getElementById("constellation-status");
  const list = document.getElementById("constellation-list");
  const clock = document.getElementById("constellation-clock");
  const speed = document.getElementById("constellation-speed");
  const toggle = document.getElementById("constellation-toggle");
  const zoomControl = document.getElementById("globe-zoom");
  const zoomValue = document.getElementById("globe-zoom-value");
  const pauseReason = document.getElementById("constellation-pause-reason");
  const satelliteSelect = document.getElementById("globe-satellite");
  const satelliteStatus = document.getElementById("globe-satellite-status");
  let records = [], simulatedTime = Date.now(), lastFrame = null, lastPaint = 0, playing = true;
  let longitude = -25, latitude = 22;
  let zoom = Number(zoomControl.value);
  let receiver = null;
  let selectedSatellite = null, hitTargets = [];
  let fixIds = null, excludedIds = new Set(), recordIds = [];
  let dragging = null;
  let texture = null, earthImage = null;

  const image = new Image();
  image.onload = () => {
    const source = document.createElement("canvas");
    source.width = image.naturalWidth; source.height = image.naturalHeight;
    const sourceContext = source.getContext("2d", {willReadFrequently: true});
    sourceContext.drawImage(image, 0, 0);
    texture = sourceContext.getImageData(0, 0, source.width, source.height);
    earthImage = null;
  };
  image.onerror = () => {
    document.getElementById("earth-image-status").textContent = "Earth image unavailable; showing a simplified globe.";
  };
  image.src = "./earth.png";

  function makeEarthImage() {
    const diameter = EARTH_RADIUS * 2;
    const globe = document.createElement("canvas");
    globe.width = diameter; globe.height = diameter;
    const globeContext = globe.getContext("2d");
    const pixels = globeContext.createImageData(diameter, diameter);
    const lon = longitude * DEG, lat = latitude * DEG;
    for (let y = 0; y < diameter; y++) {
      for (let x = 0; x < diameter; x++) {
        const east = (x + .5 - EARTH_RADIUS) / EARTH_RADIUS;
        const north = (EARTH_RADIUS - y - .5) / EARTH_RADIUS;
        const distance = east * east + north * north;
        if (distance >= 1) continue;
        const depth = Math.sqrt(1 - distance);
        const forward = depth * Math.cos(lat) - north * Math.sin(lat);
        const z = depth * Math.sin(lat) + north * Math.cos(lat);
        const earthX = forward * Math.cos(lon) - east * Math.sin(lon);
        const earthY = forward * Math.sin(lon) + east * Math.cos(lon);
        const imageX = Math.floor(((Math.atan2(earthY, earthX) / (Math.PI * 2) + .5) % 1) * texture.width);
        const imageY = Math.min(texture.height - 1, Math.floor((.5 - Math.asin(Math.max(-1, Math.min(1, z))) / Math.PI) * texture.height));
        const source = (imageY * texture.width + imageX) * 4;
        const target = (y * diameter + x) * 4;
        const light = .55 + .45 * depth;
        for (let channel = 0; channel < 3; channel++) pixels.data[target + channel] = texture.data[source + channel] * light;
        pixels.data[target + 3] = 255;
      }
    }
    globeContext.putImageData(pixels, 0, 0);
    return globe;
  }

  function project(vector, scale = 1) {
    const lon = longitude * DEG, lat = latitude * DEG;
    const east = -Math.sin(lon) * vector[0] + Math.cos(lon) * vector[1];
    const forward = Math.cos(lon) * vector[0] + Math.sin(lon) * vector[1];
    const north = -Math.sin(lat) * forward + Math.cos(lat) * vector[2];
    const depth = Math.cos(lat) * forward + Math.sin(lat) * vector[2];
    return [CENTER[0] + east * EARTH_RADIUS * zoom * scale, CENTER[1] - north * EARTH_RADIUS * zoom * scale, depth];
  }

  function pathOnSurface(points, color, width = 1) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
    let active = false;
    for (const point of points) {
      const [x, y, depth] = project(point);
      if (depth <= 0) { active = false; continue; }
      if (active) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      active = true;
    }
    ctx.stroke();
  }

  function fillOnSurface(points, color) {
    const radius = EARTH_RADIUS * zoom;
    const view = points.map((point) => {
      const [x, y, depth] = project(point);
      return [(x - CENTER[0]) / radius, (CENTER[1] - y) / radius, depth];
    });
    const outline = visibleCapOutline(view);
    if (outline.length < 3) return;
    ctx.save();
    ctx.beginPath(); ctx.arc(...CENTER, radius, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = color; ctx.beginPath();
    outline.forEach(([east, north], index) => {
      const x = CENTER[0] + east * radius, y = CENTER[1] - north * radius;
      if (index) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    });
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function draw() {
    const w = canvas.width, h = canvas.height;
    const radius = EARTH_RADIUS * zoom;
    ctx.fillStyle = "#071427"; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 100; i++) {
      ctx.fillStyle = i % 4 ? "#263b57" : "#6b829d";
      ctx.fillRect((i * 193 + 37) % w, (i * 113 + 19) % h, 2, 2);
    }
    const positions = records.map((record) => satellitePosition(record, simulatedTime));
    if (texture) {
      if (!earthImage) earthImage = makeEarthImage();
      ctx.drawImage(earthImage, CENTER[0] - radius, CENTER[1] - radius, radius * 2, radius * 2);
    } else {
      const globe = ctx.createRadialGradient(CENTER[0] - 35 * zoom, CENTER[1] - 40 * zoom, 4 * zoom, CENTER[0], CENTER[1], radius * 1.15);
      globe.addColorStop(0, "#4284a4"); globe.addColorStop(.55, "#225f7e"); globe.addColorStop(1, "#0b284a");
      ctx.fillStyle = globe; ctx.beginPath(); ctx.arc(...CENTER, radius, 0, Math.PI * 2); ctx.fill();
      for (const outline of LAND) pathOnSurface(outline.map(([lon, lat]) => surface(lon, lat)), "rgba(142,198,161,.9)", 2);
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      pathOnSurface(Array.from({length: 73}, (_, i) => surface(i * 5 - 180, lat)), "rgba(190,223,236,.18)");
    }
    for (let lon = -180; lon < 180; lon += 30) {
      pathOnSurface(Array.from({length: 37}, (_, i) => surface(lon, i * 5 - 90)), "rgba(190,223,236,.18)");
    }
    if (selectedSatellite !== null) {
      const ring = footprintPoints(positions[selectedSatellite]);
      fillOnSurface(ring, "rgba(255,173,99,.2)");
      pathOnSurface(ring, "#ffad63", 3);
    }
    const satelliteScreen = (position) => {
      const distance = Math.hypot(...position);
      const direction = position.map((value) => value / distance);
      // Radial compression makes both Earth and the constellation legible.
      const projected = project(direction, 2.45);
      return {projected, ground: project(direction), hidden: projected[2] < 0 && Math.hypot(projected[0] - CENTER[0], projected[1] - CENTER[1]) < radius};
    };
    const receiverVector = receiver ? surface(receiver.longitude_deg, receiver.latitude_deg) : null;
    const fixSatellites = new Set(receiverVector
      ? positions.map((position, index) => elevationAngle(receiverVector, position) >= FIX_MASK_DEG && (!fixIds || fixIds.has(recordIds[index])) ? index : -1).filter((index) => index >= 0)
      : []);
    const excludedSatellites = new Set(receiverVector && fixIds
      ? positions.map((position, index) => elevationAngle(receiverVector, position) >= FIX_MASK_DEG && excludedIds.has(recordIds[index]) ? index : -1).filter((index) => index >= 0)
      : []);
    const receiverScreen = receiverVector ? project(receiverVector) : null;
    if (receiverScreen && receiverScreen[2] > 0) {
      for (const index of [...fixSatellites, ...excludedSatellites]) {
        const {projected, hidden} = satelliteScreen(positions[index]);
        if (hidden) continue;
        ctx.strokeStyle = FIX_COLOR; ctx.lineWidth = 1.6;
        if (excludedSatellites.has(index)) ctx.setLineDash([6, 5]);
        ctx.beginPath(); ctx.moveTo(receiverScreen[0], receiverScreen[1]); ctx.lineTo(projected[0], projected[1]); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    if (receiverScreen && receiverScreen[2] > 0) {
      const [x, y] = receiverScreen;
      ctx.fillStyle = "#ffcf70"; ctx.strokeStyle = "#112741"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    hitTargets = [];
    const drawOrder = positions.map((_, index) => index).filter((index) => index !== selectedSatellite);
    if (selectedSatellite !== null) drawOrder.push(selectedSatellite);
    for (const index of drawOrder) {
      const {projected, ground, hidden} = satelliteScreen(positions[index]);
      if (hidden) continue;
      if (ground[2] > 0) {
        ctx.strokeStyle = "rgba(125,231,207,.32)"; ctx.lineWidth = 1; ctx.setLineDash([3, 5]);
        ctx.beginPath(); ctx.moveTo(ground[0], ground[1]); ctx.lineTo(projected[0], projected[1]); ctx.stroke(); ctx.setLineDash([]);
      }
      const selected = index === selectedSatellite;
      ctx.fillStyle = selected ? "#ffad63" : fixSatellites.has(index) ? FIX_COLOR : excludedSatellites.has(index) ? EXCLUDED_COLOR : projected[2] > 0 ? "#a6c8ff" : "#617999";
      ctx.beginPath(); ctx.arc(projected[0], projected[1], selected ? 7 : 4, 0, Math.PI * 2); ctx.fill();
      hitTargets.push({index, x: projected[0], y: projected[1]});
    }
    const fixText = receiverVector ? ` · ${fixSatellites.size} ${fixIds ? `used for the fix${excludedSatellites.size ? `, ${excludedSatellites.size} excluded` : ""}` : `above ${FIX_MASK_DEG}° at receiver`}` : "";
    clock.textContent = `Simulated UTC: ${new Date(simulatedTime).toISOString().replace("T", " ").slice(0, 19)} · ${records.length} satellites${fixText}`;
  }

  function frame(now) {
    if (lastFrame !== null && playing && !document.hidden) simulatedTime += (now - lastFrame) * Number(speed.value);
    lastFrame = now;
    if (now - lastPaint >= 50) { draw(); lastPaint = now; }
    requestAnimationFrame(frame);
  }

  function setPlaying(value, reason = "") {
    playing = value;
    toggle.textContent = playing ? "Pause" : "Play";
    toggle.setAttribute("aria-pressed", String(!playing));
    pauseReason.textContent = reason;
    lastFrame = null;
  }
  function pauseForDemonstration() {
    if (playing) setPlaying(false, "Paused for the demonstration. Select Play to resume.");
  }
  toggle.addEventListener("click", () => {
    setPlaying(!playing);
  });
  zoomControl.addEventListener("input", () => {
    zoom = Number(zoomControl.value);
    zoomValue.textContent = `${zoom.toFixed(2)}×`;
  });
  function selectSatellite(index) {
    selectedSatellite = index;
    satelliteSelect.value = index === null ? "" : String(index);
    satelliteStatus.textContent = index === null
      ? "No satellite selected."
      : `Selected: ${records[index].OBJECT_NAME}. Its 5° footprint is outlined and its coverage area shaded where visible on the near side of Earth.`;
  }
  satelliteSelect.addEventListener("change", () => {
    selectSatellite(satelliteSelect.value === "" ? null : Number(satelliteSelect.value));
  });
  for (const [id, change] of [["globe-left", -20], ["globe-right", 20]]) {
    document.getElementById(id).addEventListener("click", () => {
      longitude += change;
      earthImage = null;
    });
  }
  document.addEventListener("visibilitychange", () => { lastFrame = null; });
  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    dragging = {startX: event.clientX, startY: event.clientY, lastX: event.clientX, lastY: event.clientY, moved: false};
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    if (!dragging.moved && Math.hypot(event.clientX - dragging.startX, event.clientY - dragging.startY) < 5) return;
    dragging.moved = true;
    longitude -= (event.clientX - dragging.lastX) * .5;
    latitude = Math.max(-85, Math.min(85, latitude + (event.clientY - dragging.lastY) * .5));
    earthImage = null;
    dragging.lastX = event.clientX;
    dragging.lastY = event.clientY;
  });
  canvas.addEventListener("pointerup", (event) => {
    if (dragging && !dragging.moved) {
      const bounds = canvas.getBoundingClientRect();
      const x = (event.clientX - bounds.left) * canvas.width / bounds.width;
      const y = (event.clientY - bounds.top) * canvas.height / bounds.height;
      let closest = null, distance = 12;
      for (const target of hitTargets) {
        const next = Math.hypot((x - target.x) * bounds.width / canvas.width, (y - target.y) * bounds.height / canvas.height);
        if (next <= distance) { closest = target; distance = next; }
      }
      if (closest) selectSatellite(closest.index);
      else {
        const point = globeCoordinates(x, y, CENTER, EARTH_RADIUS * zoom, longitude, latitude);
        if (point) onSelect(point);
      }
    }
    dragging = null;
  });
  for (const name of ["pointercancel", "lostpointercapture"]) canvas.addEventListener(name, () => { dragging = null; });

  async function load() {
    status.textContent = "Loading the current CelesTrak GPS operational group…";
    try {
      const response = await fetch(DATA_URL);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const loaded = parseElements(await response.json());
      records = loaded;
      const used = new Set();
      recordIds = records.map((record, index) => {
        let id = satelliteId(record, index);
        if (used.has(id)) id = `S${String(index + 1).padStart(2, "0")}`;
        used.add(id);
        return id;
      });
      satelliteSelect.replaceChildren();
      const empty = document.createElement("option");
      empty.value = ""; empty.textContent = "None";
      satelliteSelect.append(empty);
      records.forEach((record, index) => {
        const option = document.createElement("option");
        option.value = String(index); option.textContent = record.OBJECT_NAME;
        satelliteSelect.append(option);
      });
      satelliteSelect.disabled = false;
      const epochs = records.map((record) => record.epoch);
      const earliest = new Date(Math.min(...epochs)).toISOString().slice(0, 10);
      const latest = new Date(Math.max(...epochs)).toISOString().slice(0, 10);
      status.textContent = `${records.length} CelesTrak GPS operational-group objects loaded. Element epochs: ${earliest} to ${latest} UTC. Orbital positions and the selected satellite's 5° footprint are approximate; satellite health is not checked.`;
      list.textContent = records.map((record) => record.OBJECT_NAME).join(" · ");
      onConstellation();
    } catch (error) {
      status.textContent = `Unable to load current constellation data: ${error.message}. Check your internet connection and reload the page.`;
            status.closest?.("details")?.setAttribute("open", "");
      onConstellation(error);
    }
  }
  requestAnimationFrame(frame);
  load();
  return {
    setReceiver(position) { receiver = position; },
    pauseForDemonstration,
    isPlaying: () => playing,
    constellation() {
      if (!records.length) return null;
      return {
        time_ms: simulatedTime,
        satellites: records.map((record, index) => ({
          id: recordIds[index],
          position_ecef_m: satellitePosition(record, simulatedTime).map((value) => value * EARTH_RADIUS_M),
        })),
      };
    },
    setFixSatellites(ids, excluded = []) { fixIds = ids ? new Set(ids) : null; excludedIds = new Set(excluded); },
  };
}
