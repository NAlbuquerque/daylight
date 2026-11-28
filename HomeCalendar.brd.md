# Home Calendar

## Use Case
- A family "hub" device to present dynamic information in a whimsical, fun, and easy to use touch screen display. This is similar to what Skylight and Cozyla do, but no subscriptions or hardware dependencies.
- Requirements are listed by order of importance

## App Name Ideas
- Daylight
- Huddle
- Nook

## Requirements

### Feature Software Ideas
1. Two Way Sync Calendars (Google, Apple, iCal)
    - Color per cal, custom calendar names
    - A/B Days at school (custom calendar)
    - Day View, Upcoming Events, Birthdays, integration with Countdown Clock
    - Calendar Types (special occasions, birthdays, holidays)
    - Sports Team Schedule, How to Stream (what provider), Live Score, and Last Game Score (Sports Scores module integration)
    - Home maintenance
2. RSS Calendar
3. Letter Board (defaults to Screen Saver or Always On)
    - allows dragging letters onto board
    - saving the board for recall
    - set board as screen saver enabled
    - isomorphic design
4. Time/Weather
    - Digital Clock
    - Today's weather, and Rest of Week, and notable advisories
5. Screen Saver
    - no screen saver toggle
    - how long before screensaver turns on
    - what turns screen saver off (touch, motion, after x time go to sleep)
    - custom photos, shared via apple photos, google photos, and or custom storage solution tbd
    - school certificates, homework
    - special occasion celebrations (integration with calendar)
    - countdown clock (integration with countdown clocks) eg x days til event
    - simple black or screen completely off
    - word of the day
    - jokes
    - game high scores (if enabled)
6.5 Week/Day plan and summary / School and activity organizer
    - for example, "Tomorrow Dec x, it's A day at school, the weather will be x so dress warm, and there is softball practice scheduled for 6PM. There are 4 other appointments scheduled this week."
    - this may need AI assistant to summarize
6. Sonos Control (Album Art, play/pause/skip)
7. Pool Status/Temp
8. Sports Scores
9. Meal Planning
     - A weekly meal plan for breakfast, lunch, dinner
10. Mobile/Web Control View
    - Allows modifying system settings, module enablement and config, uploading photos if needed, calendar config etc.)
    - Each module should be configurable via web config.
    - A quickview dashboard to see representation of modules on phone/table/computer screen.
11. Countdown Clocks (eg. Birthday, Christmas, special events) with celebratory themes like balloons, confetti
12. Doorbell Camera when doorbell rings (integration with Home Assistant which as access to google Google Cameras and homekit)
    - when the doorbell rings, we see the front doorbell camera
13. Simple games like Pac Man, Whack-a-mole, Mr. Patato Head builder, Snowman builder, Whiteboard simple draw app, Mike Tyson Punch-out Style game
14. Sticky notes, overlay everything, can be hidden/dismissed 
    - Sticky notes always overlay other modules, except screen savers
    - Sticky notes can be different colors, but default to yellow
    - Sticky notes each get a slight rotation, make them fun to move and stick
15. Home Light Control
    - Govee Light Control (status, toggle on off, favoirte lights quick control)
    - Matter Devices
    - Philips Hue
    - HomeKit devices
    - Home Assistant
16. Video playback, YouTube cast or playback, Apple TV.
16. Digital assistant, with custom voice, whimsical personality powered by Eleven Labs (free), understands family relationships and names, likes, dislikes, some memory about prior interactions, birthdays, special events like aniversaries.
17. Digital Pet, has name, needs food, rest, funny actions, custom color, poops, farts, walks and runs and fetches/plays, has age, birthdays, follows themes puts on hats, costume, dressup for each theme occasion (eg santa beard, elf on a shelf, easter bunny, leprechaun, rubber ducky with swimming floaty)

### System Operating Software

1. Security: Locked to admin pin, family pin, child pin to make changes.
    - Allow locking of system for when people are over where only Guest Mode features are available
2. Modular, each software feature can be enabled/disabled, future items follow the same
3. Navigation "dock" to swtich apps, which can be configured, reorganized, re-ordered, managed by family pin
4. Modular by design, every presentational module requires :
    - adaptive UI for a few known display screens and aspect ratios (for example, full screen or within the dahsboard widget layouts)
    - light and dark mode
    - opt into themed UI
    - security level (non-sensitive, sensitive, confidential) which depending on current state of the app we can suppress. For example a calendar with medical appointments we want to keep suppressed if the app is in "locked down" mode for when guests are over.
    - 
5. Dashboard view where modules can be re-arranged to take up varying areas of the screen.
    - Dashboard views should allow for "presets" per day/time. For example things that are important in the morning may not be relevant at night or past the schedule. We want the dashboard present time-relevant and meaningful information 
6. Display Brightness auto adjustment integration (if possible)
7. Sound level, with system clicks etc
8. On Screen Keyboard where needed, can by system provided
9. System must start up on computer boot automatically, restart on crash except if repeated crashes
10. Allow diagnostics via remote logs uploaded to central location or on screen.
11. Admin/Logs screen to review/troubleshoot on device.
12. Running system web based preferred, but open to native platform software (TBD)
13 Auto update via Github release or similar
14. Allow module development, so developers can add their own modules by pointing to a specific github repo
15. Voice Control, AI assisted if possible to complete simple tasks with expanding feature in future
16. Offline operation and recovery

## Design
- Use apple design aesthetic, simple ui with revealing patterns as information and ui is required, never cluttered
- Allow light and dark modes, as well as  color themes
- Allow thematic/occasion styles, eg Christmas Style, Easter, Halloween 
    - for example christmas we can hang an ornament or two, and christmas lights
    - for halloween we can have spider webs, bats, ghosts
- Optimize for touch screen UI in portrait mode, wall mounted

## NFR

- Must run in emulation environment with test harness for quick development on a Mac
- End user UI Must be easily controlled via touch screen, active display area is 21.32 × 11.91 inches
- Multi-touch UI not required, but would be a plus dependent on hardware used
- Must work in bright environments (indoor sunlight) and low light (dark room)
- Disable display when no one is around (human motion detection)to prevent monitor burn in
- Must be version controlled
- Must be auto updatable, either manually or automatically from specified release branches/tags and via remote trigger/ui
- All code must be have unit tests
- Target platform must allow auto launching of this app on start


## Hardware

- Uperfect 24.5" Touch Screen display 2K Resolution
- Raspberry Pi 5 128GB SD Card Storage (backup mac mini M1)
- XMSJSIY Mini Computer Speaker for Desktop PC 3.5mm TRS Input -1.2M/3.9FT
- Motion sensor (tbd, recommend one that works)
- Light sensor (tbd)

## Available systems

- Wifi / LAN
- HomeAssistant server
- Mac Studio able to run server software
- Synology NAT
- Matter connected home
- Philips Hue
- Google Home
- Sonos speakers
- Apple TV
- Nest Cameras
- Vercel
- Supabase
- Google Gemini API
- Github Repo
- Apple Music
- Apple TV
- Netflix
- YouTube
- Ollama (not installed but can be with smaller models running in mac studio)

## Security

- All data at rest must be encrypted
- Account/Admin logins must use industry best practices
- pin lock, personal info requires pin to unlock

## Preferred Technologies

- Preferred that data be stored on device systems, tbd
- Prefer free 3rd party platforms defined in available if needed. 
- Paid systems such as LLM or AI Voice should be opt in, or locally hosted server
- Prefer TypeScript if possible, otherwise best/most performant software tech stack
