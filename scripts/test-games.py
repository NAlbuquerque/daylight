import runpy
import subprocess
import unittest
from unittest.mock import patch

helper = runpy.run_path("deploy/daylight-games")
select_drive = helper["select_drive"]
launch = helper["launch"]


class GamesTest(unittest.TestCase):
    def test_storage(self):
        sd = dict(name="/dev/mmcblk0", type="disk", tran="mmc", children=[dict(mountpoints=["/"])])
        part = dict(name="/dev/sda1", label="BATOCERA", fstype="vfat")
        usb = dict(name="/dev/sda", type="disk", tran="usb", children=[part])
        self.assertEqual(select_drive([sd]), ("missing", None))
        self.assertEqual(select_drive([sd, usb]), ("ready", "/dev/sda1"))
        self.assertEqual(select_drive([sd, usb, usb]), ("multiple", None))
        self.assertEqual(select_drive([usb]), ("unsupported", None))
        part["label"] = "OTHER"
        self.assertEqual(select_drive([sd, usb]), ("missing", None))

    def test_launch(self):
        for failure in ("order", "file", "firmware", "reboot", None):
            with self.subTest(failure=failure), patch("subprocess.check_output") as command:
                def simulate(args, **kwargs):
                    if args[0].endswith("vcgencmd"):
                        return "BOOT_ORDER=0xf14" if failure == "order" else "BOOT_ORDER=0xf461"
                    if args[0].endswith("mdir") and failure == "file":
                        raise subprocess.CalledProcessError(1, args)
                    if args[0].endswith("vcmailbox"):
                        if failure == "firmware" and args[-1] != "0":
                            return "28 0x80000000 0x3808b 4 4 0 0"
                        return "28 0x80000000 0x3808b 4 0x80000004 0 0"
                    if args[0].endswith("systemctl") and failure == "reboot":
                        raise subprocess.CalledProcessError(1, args)
                    return ""

                command.side_effect = simulate
                if failure:
                    with self.assertRaises((RuntimeError, subprocess.CalledProcessError)):
                        launch("/dev/sda1")
                else:
                    launch("/dev/sda1")
                calls = [call.args[0] for call in command.call_args_list]
                self.assertEqual(("/usr/bin/systemctl", "--no-block", "reboot") in calls,
                                 failure in (None, "reboot"))
                orders = [args[-1] for args in calls if args[0].endswith("vcmailbox")]
                self.assertEqual(orders, [] if failure in ("order", "file") else
                                 ["0xf14", "0"] if failure else ["0xf14"])


if __name__ == "__main__":
    unittest.main()
