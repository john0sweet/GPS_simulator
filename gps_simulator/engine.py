"""Synthetic GPS pseudorange and positioning model for education.

This is not an orbital propagator or a navigation-grade receiver.
"""

import math
import random

EARTH_A = 6378137.0
EARTH_E2 = 6.69437999014e-3
ORBIT_RADIUS = 26560000.0

DEFAULTS = {
    "latitude_deg": 51.5,
    "longitude_deg": -0.1,
    "altitude_m": 0.0,
    "satellite_count": 8,
    "environment": "open",
    "noise_scale": 1.0,
    "clock_bias_m": 120.0,
    "seed": 42,
    "correction": "none",
}


def _validate(config):
    if not isinstance(config, dict):
        raise ValueError("Scenario must be an object.")
    unknown = config.keys() - DEFAULTS.keys()
    if unknown:
        raise ValueError("Unknown scenario fields: " + ", ".join(sorted(unknown)))
    values = {**DEFAULTS, **config}
    bounds = {
        "latitude_deg": (-90, 90),
        "longitude_deg": (-180, 180),
        "altitude_m": (-500, 100000),
        "satellite_count": (4, 12),
        "noise_scale": (0, 3),
        "clock_bias_m": (-100000, 100000),
        "seed": (0, 2147483647),
    }
    for key, (lower, upper) in bounds.items():
        value = values[key]
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError(f"{key} must be a number.")
        if not lower <= value <= upper or not math.isfinite(value):
            raise ValueError(f"{key} must be between {lower} and {upper}.")
        if key in ("seed", "satellite_count"):
            if not float(value).is_integer():
                raise ValueError(f"{key} must be an integer.")
            values[key] = int(value)
    if values["environment"] not in ("open", "urban", "trees"):
        raise ValueError("environment must be open, urban, or trees.")
    if values["correction"] not in ("none", "dgps", "sbas"):
        raise ValueError("correction must be none, dgps, or sbas.")
    return values


def geodetic_to_ecef(latitude_deg, longitude_deg, altitude_m):
    lat, lon = math.radians(latitude_deg), math.radians(longitude_deg)
    sin_lat, cos_lat = math.sin(lat), math.cos(lat)
    radius = EARTH_A / math.sqrt(1 - EARTH_E2 * sin_lat * sin_lat)
    return [
        (radius + altitude_m) * cos_lat * math.cos(lon),
        (radius + altitude_m) * cos_lat * math.sin(lon),
        (radius * (1 - EARTH_E2) + altitude_m) * sin_lat,
    ]


def ecef_to_geodetic(position):
    x, y, z = position
    lon = math.atan2(y, x)
    p = math.hypot(x, y)
    if p < 1e-8:
        return math.copysign(90.0, z), 0.0, abs(z) - EARTH_A * math.sqrt(1 - EARTH_E2)
    lat = math.atan2(z, p * (1 - EARTH_E2))
    for _ in range(15):
        sin_lat = math.sin(lat)
        radius = EARTH_A / math.sqrt(1 - EARTH_E2 * sin_lat * sin_lat)
        next_lat = math.atan2(z + EARTH_E2 * radius * sin_lat, p)
        if abs(next_lat - lat) < 1e-14:
            lat = next_lat
            break
        lat = next_lat
    radius = EARTH_A / math.sqrt(1 - EARTH_E2 * math.sin(lat) ** 2)
    altitude = p / math.cos(lat) - radius
    return math.degrees(lat), math.degrees(lon), altitude


def _norm(vector):
    return math.sqrt(sum(component * component for component in vector))


def _linear_solve(matrix, right):
    """Solve a small system by pivoted Gaussian elimination."""
    rows = [list(row) + [value] for row, value in zip(matrix, right)]
    for column in range(4):
        pivot = max(range(column, 4), key=lambda index: abs(rows[index][column]))
        if abs(rows[pivot][column]) < 1e-12:
            raise ValueError("Satellite geometry is singular.")
        rows[column], rows[pivot] = rows[pivot], rows[column]
        divisor = rows[column][column]
        for item in range(column, 5):
            rows[column][item] /= divisor
        for row in range(4):
            if row == column:
                continue
            factor = rows[row][column]
            for item in range(column, 5):
                rows[row][item] -= factor * rows[column][item]
    return [row[4] for row in rows]


def solve_position(satellites):
    """Estimate ECEF coordinates and receiver clock bias in metres."""
    if len(satellites) < 4:
        raise ValueError("At least four received satellites are needed.")
    estimate = [0.0, 0.0, 0.0, 0.0]
    for _ in range(30):
        normal = [[0.0] * 4 for _ in range(4)]
        right = [0.0] * 4
        for sat in satellites:
            delta = [estimate[i] - sat["position_ecef_m"][i] for i in range(3)]
            distance = _norm(delta)
            if distance < 1:
                raise ValueError("Receiver estimate coincides with a satellite.")
            row = [component / distance for component in delta] + [1.0]
            residual = sat["pseudorange_m"] - distance - estimate[3]
            for i in range(4):
                right[i] += row[i] * residual
                for j in range(4):
                    normal[i][j] += row[i] * row[j]
        update = _linear_solve(normal, right)
        estimate = [value + change for value, change in zip(estimate, update)]
        if not all(math.isfinite(value) for value in estimate):
            raise ValueError("Position solution diverged.")
        if max(abs(change) for change in update) < 0.0001:
            return estimate
    raise ValueError("Position solution did not converge.")


def _satellite_position(receiver, latitude, longitude, azimuth, elevation):
    lat, lon, az, el = map(math.radians, (latitude, longitude, azimuth, elevation))
    east = [-math.sin(lon), math.cos(lon), 0.0]
    north = [-math.sin(lat) * math.cos(lon), -math.sin(lat) * math.sin(lon), math.cos(lat)]
    up = [math.cos(lat) * math.cos(lon), math.cos(lat) * math.sin(lon), math.sin(lat)]
    direction = [
        math.cos(el) * math.sin(az) * east[i]
        + math.cos(el) * math.cos(az) * north[i]
        + math.sin(el) * up[i]
        for i in range(3)
    ]
    projection = sum(a * b for a, b in zip(receiver, direction))
    distance = -projection + math.sqrt(projection ** 2 + ORBIT_RADIUS ** 2 - _norm(receiver) ** 2)
    return [receiver[i] + distance * direction[i] for i in range(3)]


def simulate(config):
    values = _validate(config)
    rng = random.Random(values["seed"])
    receiver = geodetic_to_ecef(values["latitude_deg"], values["longitude_deg"], values["altitude_m"])
    environment = values["environment"]
    scale = values["noise_scale"]
    blocked_probability = {"open": 0.0, "trees": 0.10, "urban": 0.20}[environment]
    multipath_scale = {"open": 1.0, "trees": 5.0, "urban": 12.0}[environment]
    signal_loss = {"open": 0.0, "trees": 6.0, "urban": 10.0}[environment]
    correction = {"none": 1.0, "dgps": 0.3, "sbas": 0.5}[values["correction"]]
    elevations = (73, 24, 43, 17, 58, 31, 48, 21, 64, 37, 52, 27)
    satellites = []
    blocked = 0
    for index in range(values["satellite_count"]):
        azimuth = (index * 360.0 / values["satellite_count"] + rng.uniform(-5, 5)) % 360
        elevation = elevations[index] + rng.uniform(-3, 3)
        position = _satellite_position(receiver, values["latitude_deg"], values["longitude_deg"], azimuth, elevation)
        # Consume the same random draws in each environment for repeatable comparisons.
        blocked_draw = rng.random()
        satellite_clock = rng.gauss(0, 2.0) * scale
        ephemeris = rng.gauss(0, 1.5) * scale
        mapping = 1.0 / max(math.sin(math.radians(elevation)), 0.2)
        ionosphere = rng.uniform(2.0, 4.0) * mapping * scale
        troposphere = rng.uniform(1.0, 2.0) * mapping * scale
        multipath = rng.gauss(0, multipath_scale) * scale
        receiver_noise = rng.gauss(0, 1.0) * scale
        if blocked_draw < blocked_probability:
            blocked += 1
            continue
        errors = {
            "satellite_clock": satellite_clock * correction,
            "ephemeris": ephemeris * correction,
            "ionosphere": ionosphere * correction,
            "troposphere": troposphere * correction,
            "multipath": multipath,
            "receiver_noise": receiver_noise,
        }
        distance = _norm([a - b for a, b in zip(position, receiver)])
        satellites.append({
            "id": f"G{index + 1:02d}",
            "position_ecef_m": position,
            "elevation_deg": elevation,
            "azimuth_deg": azimuth,
            "signal_dbhz": 37.0 + 12.0 * math.sin(math.radians(elevation)) - signal_loss,
            "pseudorange_m": distance + values["clock_bias_m"] + sum(errors.values()),
            "errors_m": errors,
        })
    notes = [
        f"{blocked} of {values['satellite_count']} synthetic satellites blocked.",
        "Error and correction values are illustrative; signal strength is not used as a solver weight.",
    ]
    if len(satellites) == 4:
        notes.append("With four measurements, a small residual does not establish accuracy.")
    result = {
        "config": values,
        "true_position_ecef_m": receiver,
        "satellites": satellites,
        "solution": None,
        "error": None,
        "model_notes": notes,
    }
    try:
        estimate = solve_position(satellites)
    except ValueError as exc:
        result["error"] = str(exc)
        return result
    residuals = [
        sat["pseudorange_m"] - _norm([estimate[i] - sat["position_ecef_m"][i] for i in range(3)]) - estimate[3]
        for sat in satellites
    ]
    latitude, longitude, altitude = ecef_to_geodetic(estimate[:3])
    result["solution"] = {
        "position_ecef_m": estimate[:3],
        "latitude_deg": latitude,
        "longitude_deg": longitude,
        "altitude_m": altitude,
        "clock_bias_m": estimate[3],
        "position_error_m": _norm([a - b for a, b in zip(estimate[:3], receiver)]),
        "residual_rms_m": math.sqrt(sum(residual * residual for residual in residuals) / len(residuals)),
    }
    return result
