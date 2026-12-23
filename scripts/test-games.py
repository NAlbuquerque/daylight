import runpy
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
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

    def test_library_mount_belongs_to_gaming_drive(self):
        sd = dict(name="/dev/mmcblk0", type="disk", tran="mmc", children=[dict(mountpoints=["/"])])
        boot = dict(name="/dev/sda1", label="BATOCERA", fstype="vfat")
        share = dict(name="/dev/sda2", label="SHARE", fstype="ext4", mountpoints=["/mnt/games"])
        usb = dict(name="/dev/sda", type="disk", tran="usb", children=[boot, share])
        self.assertEqual(helper["library_mount"]([sd, usb]), Path("/mnt/games"))
        self.assertIsNone(helper["library_mount"]([sd, usb, usb]))
        share["mountpoints"] = [None]
        self.assertIsNone(helper["library_mount"]([sd, usb]))

    def test_library_counts(self):
        with TemporaryDirectory() as directory:
            mount = Path(directory).resolve()
            roms = mount / "roms"
            roms.mkdir()
            self.assertIsNone(helper["library_counts"](mount))
            for system in ("nes", "arcade", "empty", "unindexed"):
                (roms / system).mkdir()
            (roms / "nes" / "images").mkdir()
            image = roms / "nes" / "images" / "one.png"
            image.write_bytes(b"preview")
            (roms / "nes" / "gamelist.xml").write_text(
                "<gameList><game><path>./one.zip</path><name>One</name><favorite>true</favorite>"
                "<image>./images/one.png</image></game><game><path>one.zip</path><favorite>true</favorite></game>"
                "<game><path>two.zip</path><hidden>true</hidden></game></gameList>")
            (roms / "arcade" / "gamelist.xml").write_text(
                "<gameList><game><path>one.zip</path></game><game><path>two.zip</path></game></gameList>")
            (roms / "empty" / "gamelist.xml").write_text("<gameList/>")
            result = helper["library_counts"](mount)
            self.assertEqual((result["systems"], result["games"], result["partial"]), (2, 3, False))
            self.assertEqual(result["favoriteCount"], 1)
            self.assertEqual(result["favorites"][0]["name"], "One")
            self.assertEqual(result["favorites"][0]["system"], "nes")
            self.assertEqual(result["favorites"][0]["artwork"]["path"], str(image))
            self.assertIsNone(helper["artwork_path"](roms / "nes", "../arcade/one.png"))
            self.assertIsNone(helper["artwork_path"](roms / "nes", "/etc/passwd"))
            (roms / "nes" / "images" / "link.png").symlink_to(image)
            self.assertIsNone(helper["artwork_path"](roms / "nes", "images/link.png"))
            (roms / "arcade" / "gamelist.xml").write_text("<broken>")
            result = helper["library_counts"](mount)
            self.assertEqual((result["systems"], result["games"], result["partial"]), (1, 1, True))
            (roms / "arcade" / "gamelist.xml").unlink()
            (roms / "arcade" / "gamelist.xml").symlink_to(roms / "nes" / "gamelist.xml")
            result = helper["library_counts"](mount)
            self.assertEqual((result["systems"], result["games"], result["partial"]), (1, 1, True))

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
