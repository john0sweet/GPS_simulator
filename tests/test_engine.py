import math
import unittest

from gps_simulator.engine import ecef_to_geodetic, geodetic_to_ecef, simulate, solve_position


class SimulationTests(unittest.TestCase):
    def test_noise_free_position_and_clock(self):
        for latitude, longitude, altitude in [(51.5, -0.1, 0), (-33.9, 151.2, 100), (90, 0, 20)]:
            with self.subTest(latitude=latitude):
                result = simulate({"latitude_deg": latitude, "longitude_deg": longitude, "altitude_m": altitude,
                                   "noise_scale": 0, "clock_bias_m": 1234, "satellite_count": 4})
                self.assertIsNotNone(result["solution"], result["error"])
                self.assertLess(result["solution"]["position_error_m"], 0.001)
                self.assertAlmostEqual(result["solution"]["clock_bias_m"], 1234, delta=0.001)
                self.assertAlmostEqual(result["solution"]["altitude_m"], altitude, delta=0.001)
                self.assertIn("small residual", result["model_notes"][-1])

    def test_repeatability_and_correction(self):
        base = {"seed": 12, "environment": "open"}
        original = simulate(base)
        self.assertEqual(original, simulate(base))
        corrected = simulate({**base, "correction": "dgps"})
        for before, after in zip(original["satellites"], corrected["satellites"]):
            self.assertEqual(before["position_ecef_m"], after["position_ecef_m"])
            self.assertAlmostEqual(after["errors_m"]["ionosphere"], before["errors_m"]["ionosphere"] * 0.3)
            self.assertEqual(after["errors_m"]["multipath"], before["errors_m"]["multipath"])

    def test_environment_can_block_satellites_and_prevent_fix(self):
        result = simulate({"environment": "urban", "satellite_count": 4, "seed": 1})
        self.assertLess(len(result["satellites"]), 4)
        self.assertIsNone(result["solution"])
        self.assertIn("four", result["error"])

    def test_singular_geometry_is_reported(self):
        satellite = {"position_ecef_m": [20000000, 0, 0], "pseudorange_m": 20000000}
        with self.assertRaisesRegex(ValueError, "singular"):
            solve_position([satellite] * 4)

    def test_invalid_inputs_are_rejected(self):
        for config in ({"latitude_deg": 91}, {"seed": True}, {"seed": 10 ** 400}, {"satellite_count": 4.5},
                       {"noise_scale": math.nan}, {"environment": []}, {"extra": 1}):
            with self.subTest(config=config), self.assertRaises(ValueError):
                simulate(config)

    def test_geodetic_round_trip(self):
        for coords in [(0, 0, 10), (70, -120, 1000), (-90, 0, 20)]:
            actual = ecef_to_geodetic(geodetic_to_ecef(*coords))
            for expected, value in zip(coords, actual):
                self.assertAlmostEqual(expected, value, delta=0.001)


if __name__ == "__main__":
    unittest.main()
