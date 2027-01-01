# Daylight hardware and parts list

The wall runs on a **Raspberry Pi 5 with 8 GB RAM and a 256 GB microSD card**. A 24.5-inch UPERFECT touchscreen rotates between portrait and landscape. The Pi and screen work together without either sensor or a network connection.

## Parts for one wall

The [CanaKit Raspberry Pi 5 Starter Kit PRO, Turbine Black](https://www.amazon.com/dp/B0CRSNCJ6Y?th=1) includes the board, case, cooling, Pi supply, display cables and reader. Its original 128 GB card was replaced with the 256 GB card in this installation.

| Item | Qty | Role in this build |
| --- | --- | --- |
| [Raspberry Pi 5](https://www.raspberrypi.com/products/raspberry-pi-5/) | 1 | Runs the desktop, browser, Daylight server and database. |
| 256 GB microSD | 1 | Holds Raspberry Pi OS, Daylight, settings, photos and caches. Daylight needs boot storage but has no 256 GB minimum. |
| CanaKit 45 W USB-C PD supply | 1 | Powers the Pi over USB-C. The 45 W rating is supply capacity. The Pi 5 supports a 5 V, 5 A input. |
| Turbine Black case and cooling | 1 set | Kit includes a low-noise fan and black anodized Mega Heat Sink. Keep airflow and the GPIO header accessible. |
| [UPERFECT ZX245CQ](https://uperfect.com/products/24-inch-monitor) | 1 | Also sold as UMax 24 Touch. The similar ZX245DQ lacks touch support. |
| Monitor supply and USB-C lead | 1 set | Powers the display separately. The panel is rated at 18 W and has no battery. |
| Video cable | 1 | Pi micro-HDMI to full-size HDMI, then the angled adapter to the monitor’s mini-HDMI. The kit supplies two 6 ft display cables. |
| USB data cable | 1 | Required for touch. Connect a Pi USB-A port to a monitor USB-C port with a data-capable lead. HDMI carries the picture and sound. |
| USB microSD reader | 1 | Included setup tool for writing the card. Remove after imaging. |

### Board and display specifications

| Component | Specification |
| --- | --- |
| Compute | Broadcom BCM2712, four 64-bit Arm Cortex-A76 cores at 2.4 GHz, VideoCore VII GPU, 8 GB LPDDR4X-4267. |
| Pi connections | Two micro-HDMI outputs, two USB 3.0 and two USB 2.0 ports, 40-pin GPIO header, Gigabit Ethernet, dual-band Wi-Fi 5 and Bluetooth 5.0. |
| Active image | 24.5-inch IPS, 16:9, 2560 × 1440 native. In portrait, 1440 × 2560 pixels over 11.91 × 21.32 inches at about 120 ppi. |
| Panel limits | 320 cd/m², 100% sRGB, up to 144 Hz via HDMI or 165 Hz via USB-C. Check the negotiated Pi mode separately. Rated for 10-point touch on Windows. Test contacts on the Pi. |
| Enclosure | 324 × 560 × 15 mm in portrait, 2.46 kg (5.42 lb), 75 × 75 mm VESA pattern. Two USB-C ports, one mini-HDMI, two 1 W speakers and a 3.5 mm audio output. |

## Mount, cables and sensors

These parts are optional for the local dashboard. The rotating installation uses the mount and offset plates together. Each automation needs its own sensor.

| Part and purchase link | Qty | Purpose |
| --- | --- | --- |
| [VideoSecu ML32B B74](https://www.amazon.com/dp/B00K1V1ESU) | 1 | Tilting, rotating wall mount with 75 × 75 and 100 × 100 mm VESA patterns. The smaller pattern matches the panel. |
| [Dedomy VESA extenders](https://www.amazon.com/dp/B0GHVT8BN2) | 2 plates | The 8.9-inch steel rails shift the pivot toward the assembly’s center of gravity. Without the offset, the panel feels side-heavy and is harder to rotate. |
| [AGVEE 180° adapters](https://www.amazon.com/dp/B0H1QSDXPX?th=1) | 3 | Two USB-C pass-throughs for power and touch, plus one mini-HDMI to HDMI adapter, Long Side Inward. All three fold the leads behind the panel. |
| [Sereficy hook-and-loop straps](https://www.amazon.com/dp/B0DF74PSXL?th=1) | As needed | Adhesive-backed reusable straps from an 80-pack hold cable runs against the rear panel. Leave slack at the pivot. |
| [NULLLAB MPU-6050](https://www.amazon.com/dp/B0H8XSL6ZD) | 1 | Three-axis accelerometer and gyroscope. The rotation helper reads gravity over I²C. Attach the board to the moving panel. |
| [DFRobot Gravity SEN0610](https://www.amazon.com/dp/B0CZ9D56KK?th=1) | 1 | C4001 24 GHz radar, rated up to 12 m. Presence wakes the display. Ten minutes of clear reports put the display to sleep. |
| Sensor leads | 2 sets | Four conductors per board for power, ground and two signal lines. The radar uses its Gravity connector. |
| Installation hardware | 1 set | Match anchors to the wall and fasteners to the rails and panel. Allow for sensor supports. The exact fasteners and offset vary by installation. |

### GPIO wiring

Shut down and unplug the Pi before wiring. These are **physical header pin numbers**. Set switch 2 on the radar to UART. The two boards can operate at the same time.

| Sensor | Power and ground | Signal connections |
| --- | --- | --- |
| [MPU-6050 wiring](../deploy/raspberry-pi.md#optional-mpu-6050-automatic-rotation) | VCC to 17 (3.3 V), GND to 14 | SDA to 3 (GPIO 2), SCL to 5 (GPIO 3). I²C bus 1, address `0x68` or `0x69`. |
| [SEN0610 wiring](../deploy/raspberry-pi.md#optional-sen0610-display-control) | + to 1 (3.3 V), − to 6 | D/T to 10 (Pi RX), C/R to 8 (Pi TX). UART at 9600 baud on `/dev/ttyAMA0`. |

### Check the installation

With the cables attached, rotate slowly through both positions. Check that the panel holds its angle, the leads stay clear of the pivot and no plug takes the weight of a cable. Test all four touch corners in each position with the [touch test](../deploy/raspberry-pi.md#check-drag-response-and-multi-touch).

See the [C4001 specifications](https://wiki.dfrobot.com/sen0610/), [MPU-6050 reference](https://www.joy-it.net/en/products/SEN-MPU6050) and [Daylight feature matrix](system.md#feature-matrix) for sensor details and software requirements.
