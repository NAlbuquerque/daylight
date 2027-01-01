interface GuideTopic {
  id: string;
  title: string;
  summary: string;
}

export const guideTopics: readonly GuideTopic[] = [
  {
    id: 'wall-dock',
    title: 'Switch apps',
    summary: 'Open Settings → App Tray and choose Top or Bottom. Pull the handle inward or tap it to open the tray. Swipe it back toward the edge or tap the canvas to hide it.\nTap Apps for wall apps. Tap Games for Daylight games, Batocera, or PS5 Remote Play.',
  },
  {
    id: 'wall-startup',
    title: 'Start Daylight',
    summary: 'The startup screen shows the installed version, available updates, and which services are loading. After 10 seconds the wall opens with the data it has and lists any services still loading or unavailable.',
  },
  {
    id: 'wall-notifications',
    title: 'Dismiss wall notifications',
    summary: 'Calendar reminders appear in the upper right across wall apps. Daylight checks selected calendars for the first display or sound alert on each event today and over the next seven days. By default, all-day reminders stay through the last day and timed reminders stay until the event ends.\nFor recycling or other recurring tasks, choose Keep alerts until dismissed in the phone console under Settings → Integrations → iCloud Calendar. Choose Marked #sticky and put #sticky on its own line in the event notes, or choose All alerts. Set an alert in Apple Calendar. Tap View all to see more reminders. Tap Dismiss to clear just that occurrence, even after the event ends.\nWith travel estimates enabled, Time to leave appears at the departure time shown on the Calendar tile. Swipe an ordinary notification left or right, or tap × to dismiss it. Dismissed reminders stay hidden on this wall after a reload.\nWhen Sonos changes tracks, the title and available cover art appear for six seconds by default unless the Sonos app is visible.\nIn Settings → Screen saver → Wall notifications, turn on Show notifications over the screen saver to see alerts without waking the wall. Open Settings → Notifications to choose how long Sonos and delivery alerts stay on the wall. These durations do not affect calendar or departure reminders.',
  },
  {
    id: 'scroll-panels',
    title: 'Scroll panels',
    summary: 'Swipe inside a panel to see more. Pinching does not zoom the page. Scrollbars appear while you scroll and hide shortly after you stop.',
  },
  {
    id: 'administration',
    title: 'Unlock and update Daylight',
    summary: 'The wall opens only on the Pi. On a phone, scan the QR code or use the complete link. Opening the address alone shows a scan reminder.\nEnter your edit PIN the first time an admin action needs it. Daylight stays unlocked on that browser until you lock it in Settings → App lock.\nOpen Settings → Help on the wall to browse sample screens. Scroll through Plan the day, Around the house and Game night. Tap a feature to change the preview, then tap Read the guide for instructions. Choose Help manual for instructions or Feature tour to return to the previews. About shows the current version and credits. For updates, open Settings → Software update on the wall or Overview → Software update on your phone. A New badge beside Software update means a newer version is available. Compare Running now with Update available, or tap Check for updates to refresh. You can go straight to the latest release, even if you missed several versions. When an update is available, open What’s new to read its release notes before installing from the wall or phone console.\nOpen Release history to read the installed version’s notes or choose a previous release.\nAfter a phone update, the wall reloads when you finish editing and close any open dialogs.\nTo refresh the current page, open Settings → Browser → Reload browser.',
  },
  {
    id: 'wall-recovery',
    title: 'Recover a blank wall',
    summary: 'If the wall fails to open or loses its content, Daylight tries to reopen the dashboard. If the problem repeats, tap Open dashboard to retry. Unsaved edits may be lost.\nIf the kiosk stops responding for 90 seconds, the Pi can restart Chromium up to twice. On your phone, open Activity → General log to check failures and recoveries.',
  },
  {
    id: 'send-youtube',
    title: 'Send and control wall video',
    summary: 'To cast from YouTube, open Settings → Video on the wall, turn on experimental casting and apply with your edit PIN. Use a trusted network because casting skips the PIN. Close Settings, tap Cast in YouTube on the same Wi-Fi and choose Daylight or your device name. Playback continues if your phone loses its connection. Tap Disconnect in YouTube to return to the dashboard. If casting stalls or loses sync, check Activity → General log on your phone for YouTube Cast warnings.\nTo send a link instead, unlock the phone console with your edit PIN and open Video, or scan the QR code under Settings → Video on the wall. Paste a YouTube link and tap Send video. The remote shows the video title and playback status. Use it to play, pause, skip 15 seconds, mute, or set the volume.\nOpening a video dismisses the wall screen saver and keeps it off while the player is open. If autoplay is blocked, tap Play on the wall. Tap the floating X in the upper-right corner of the wall or the close button on your phone to return to Daylight.',
  },
  {
    id: 'update-troubleshooting',
    title: 'If the wall still shows the old version',
    summary: 'Check Running now in Software update. Software update shows installation progress and reconnects during a restart. Look under Activity → General log for failed checks and installation results. Older Pi updaters show only a general result. The Pi keeps the previous version if the new one fails to start.\nIf the installed version is correct, finish any open edits and close the wall settings. For an older wall browser, use Settings → Browser → Reload browser. This refreshes just that screen.',
  },
  {
    id: 'display-orientation',
    title: 'Keep the wall in portrait',
    summary: 'On the wall or phone, open Settings → Wall display. If the picture and touch controls are already correct, tap Lock current orientation. Daylight restores this rotation when the display reconnects or wakes.\nIf the picture is sideways, choose Portrait left or Portrait right and tap Preview rotation. Test touch at the corners of the wall, then tap Keep orientation within 30 seconds. Tap Revert or let the timer run out to undo the change.\nTo release the lock, choose Automatic and tap Remove lock. Raspberry Pi OS then controls rotation.',
  },
  {
    id: 'auto-rotate-display',
    title: 'Rotate the wall automatically',
    summary: 'With a wired MPU-6050, the Pi helper can switch the display between portrait and landscape. Choose Automatic and remove any display lock, then follow Optional MPU-6050 automatic rotation in the Raspberry Pi setup guide to calibrate and start the helper.',
  },
  {
    id: 'wall-audio',
    title: 'Adjust sound and reconnect Bluetooth',
    summary: 'On the wall or phone, open Settings → Sound & Bluetooth. Drag the slider or tap Mute to adjust the Pi’s default output. Sonos and video player volume are separate.\nWake a paired device and tap Reconnect beside its name. Tap Refresh to check the connection and volume after switching outputs. Pair new devices on the Pi desktop.',
  },
  {
    id: 'kiosk-mode',
    title: 'Exit or enter kiosk mode',
    summary: 'On the Pi, open Settings → Browser. Tap Exit kiosk mode to reopen Daylight in a regular Chromium window. Return to Browser and tap Enter kiosk mode to go full screen. If the launcher is unavailable after an update, log out of the Pi desktop and back in.',
  },
  {
    id: 'screen-saver',
    title: 'Set up the wall screen saver',
    summary: 'Open System Settings → Screen saver on the wall, or Settings → Screen saver in the phone console. Turn it on, choose an inactivity delay, then choose a Style. Clock & upcoming events shows the time, date, and up to three upcoming events from visible calendars through the next seven days. Event titles appear only on the wall.\nChoose Trivia and select Pop culture, World events, or both. Questions work offline. The wall shuffles unseen questions each time it starts and only repeats after all selected questions have appeared. Preview has its own history. Guess while the bar counts down for 15 seconds. The answer appears for 8 seconds before the next question. The clock and date alternate between the top and bottom every five minutes.\nFor Letter Board, choose Current board or select Presets and check the boards you want. Removing the last selected preset in Letter Board restores Current board.\nSelect two or more presets to see Board rotation. Under On each start, choose Next in order or Random board. Under Change board, choose how often to cycle through boards in order, or choose Never to keep the first board on screen.\nUnder Screen protection, the board shifts slightly every minute by default. Turn on Photo breaks to run the Photos screen saver for 5 minutes after every 30 minutes of boards. Breaks use the same photos, shuffle setting, and clock as Photos.\nChoose Photos under Style and open Photo library to add up to 100 JPEG, PNG, WebP, or HEIC/HEIF images or try the six included sample photos. Photos upload to the Pi as soon as you select them. iPhone HEIC photos are converted to JPEG in your browser.\nTurn on Show clock and date to display them over the photos. The clock switches between the top and bottom every five minutes. Shuffle photos creates a new order each time the screen saver starts and uses that order until you dismiss it. Photos rotate in place. Between layouts, the screen fades to black and switches to a new set of photos when enough are available. One landscape photo can span both columns. Photos crop to fill their tiles. With at least six photos and one landscape, the saver opens with six tiles and cycles through the layouts.\nFor photo breaks, switch back to Letter Board after configuring Photos. Choose Preview Screen Saver to see your choices, then tap Apply to save settings or photo removals.\nTap anywhere to close a preview or return to your wall app. The inactivity timer starts again automatically. The Pi’s display power controls operate independently.',
  },
  {
    id: 'presence-display',
    title: 'Wake the Pi display on presence',
    summary: 'The Pi release includes a helper you can run from the desktop with a wired SEN0610 sensor. It wakes the display when someone is detected and turns it off when the area clears. Follow Optional SEN0610 display control in the Raspberry Pi setup guide.',
  },
  {
    id: 'server-setup',
    title: 'Server Setup',
    summary: 'Open Server Setup in Settings to see the weather location and which integrations are configured. On the wall, it also shows the Pi’s current LAN IPv4 address. Under Sonos music information, choose On, Off, or Default for Gemini liner notes and MusicBrainz. Default follows the Pi configuration. Tap Apply music settings. You can also do this under Settings → Integrations on your phone. Credentials stay on the Pi.',
  },
  {
    id: 'dashboard-shortcut',
    title: 'Quick return to Dashboard',
    summary: 'The main Daylight address opens the wall dashboard. From a wall app, tap the Dashboard shortcut to go back. The shortcut hides after 10 seconds.\nGray bars stay visible while a card loads or retries its first request. If a refresh fails, Home, Sonos, and weather cards may show the last reading with a “May be out of date” label.',
  },
  {
    id: 'app-tray-order',
    title: 'Customize the App Tray',
    summary: 'Open Settings → App Tray. Dashboard stays pinned. Check the apps to keep in the tray. Other apps appear while open. Drag a handle or focus it and press Up or Down to reorder. Games, Apps, and Settings stay at the end. Changes are saved on this browser. Reset to defaults restores the top position, original pins, and order.\nYou can also press and hold an app in the tray and drag it left or right, or focus it and press Alt + Left or Right.',
  },
  {
    id: 'word',
    title: 'Word of the Day',
    summary: 'Add Word of the Day from the Module Tray in Arrange and tap Apply. Each browser shuffles a year of words with playful definitions for middle schoolers and up. A new word appears at midnight in the dashboard time zone. Tap the card to reveal the skip icon, then tap the icon to move the word to the back of the pile. Tap Picture when available to see a cartoon.',
  },
  {
    id: 'photos',
    title: 'Photos',
    summary: 'Open Apps → Photos. On the same network, scan the + tile with your phone and choose one or more photos. You can also upload from Settings → Photos in the phone console.\nTap a photo to fit it on a black screen. Tap again to return. The trash icon moves photos to Removed, where you can restore them. Photos and Party Mode have no photo count limit. Images in Removed still use disk space. On the wall, open Removed and tap a photo’s trash icon or Delete all. Confirm with Delete forever to erase the photos and their party messages and votes. SQLite can reuse the space even if the database file stays the same size.\nAdd Photos from the Module Tray. Tall uses one column and Wide uses two. Both are two rows high. The card shows a random photo every two minutes. Tap it to open Photos.\nWhile a party runs in the background, the card shows only party photos. New uploads appear with confetti and the guest’s message. Tap the card to open the party wall. Ending the party restores the regular rotation.\nTap Party Mode and choose NYE 2027 under Theme. Preview party uses sample photos and lets you rehearse the final ten seconds. Choose Start party on the Pi with phone access and an edit PIN configured. In Settings → Guest Wi-Fi, enter the network name and password, enable Show Join Wi-Fi on the party wall and tap Apply. Guests tap Join Wi-Fi and scan the code with their camera. You can also use Show Wi-Fi QR on an unlocked phone. Anyone with this code can join.\nGuests on the same Wi-Fi scan the party code. If the phone can’t find the server, tap Try another code on the wall and scan again. This option appears on local HTTP setups. Tap Vote for photos, choose an award, then tap a photo or its wall number to vote. A check marks your pick. Choose the award again to change it.\nTap Upload photos, choose your photos and review them. Add an optional message and tap Share with NYE 2027. The regular Photos code only adds to the library. The phone shows your last six uploads until you reload. Tap Add to Home Screen to return while the code is valid.\nOn the wall, tap Live standings for ranked photos, vote counts and percentages by award. Award groups rotate every 12 seconds. Tap Pause or use the arrows to browse. Tap Back to photos to resume the rotation. Only party uploads appear, immediately. The countdown takes over for the final minute.\nRun in background returns to normal wall apps after you enter the edit PIN. Guests can still upload and vote. Tap Photos → Resume party to bring it back. End party closes uploads and voting.\nOpen Photos → Party albums to browse or play a slideshow. In the phone console, open Settings → Photos → Party albums to download a ZIP or tap Share with guests. Guests on your Wi-Fi can tap Watch live or Album on the party page or open the read-only guest link. That link still shows the album after the party ends, until you tap Stop sharing or delete the album.\nFor Apple Photos, choose Contact sheets. Pick one to four photos per page and preview the guest messages and awards. Save JPEG downloads the current page. For all pages, tap Prepare ZIP, then Download ZIP. Unzip the file and add the JPEGs in Contact sheets to your shared album.\nIn the unlocked phone console, select an ended party under Settings → Photos → Party albums and tap Delete album. Choose Keep photos (the default) or Delete album and photos, enter your edit PIN again and confirm. Both options erase messages and votes and disable the guest link. Deleting photos permanently erases all photos from that party, including those in Removed.',
  },
  {
    id: 'tic-tac-toe',
    title: 'Play Tic Tac Toe',
    summary: 'Tap Games → Tic Tac Toe. Tap Help to pause and see illustrated instructions. Two players take turns on the same screen. X goes first. Look for an X in the blue glow on the left or an O in the pink glow on the right to see whose turn it is. Each mark has its own sound. Tap the speaker to mute or unmute the game. Get three in a row across, down, or diagonally to win and light up the board in your color with confetti.\nThe score counts wins, including timeouts. Tap Reset scores at any time to clear both totals without interrupting the round. The board and scores stay when you switch apps and clear when the page reloads.',
  },
  {
    id: 'four-in-a-row',
    title: 'Play Four in a Row',
    summary: 'Open Games → Four in a Row. Tap Help to pause and see illustrated instructions. Blue X goes first. Tap anywhere in a column to drop a disc, then wait for it to land. Line up four across, down, or diagonally to win. There’s no time limit.\nTake turns on the same screen or tap Solo to have the computer play pink O. Play again keeps the scores. Reset scores clears both totals. Switching apps keeps your game until the page reloads.',
  },
  {
    id: 'remote-play',
    title: 'Stream PS5 games on the wall',
    summary: 'Open Games in the App Tray or Overview → Raspberry Pi on your phone. Choose PS5 Remote Play and unlock Daylight. Open Chiaki-ng on the Pi to pair your PS5. Quit Chiaki-ng, enter the registered nickname and local IP address, then tap Apply. With the PS5 awake, tap Play PS5. Quit Chiaki-ng or close it from your phone to return to Daylight.',
  },
  {
    id: 'batocera',
    title: 'Launch Games on a USB drive',
    summary: 'Connect the gaming SSD and tap Games → Batocera in the App Tray. On your phone, open Overview → Raspberry Pi → Games. The launch screen shows indexed systems, games, favorites, and saved artwork if the SSD’s SHARE partition is readable. Tap a system to filter favorites. With direct play set up, tap a favorite and confirm Play to restart into that game. Launch Games opens Batocera normally. Enter the edit PIN if asked. Daylight and the phone console go offline during play. With BATOCERA_AUTO_ROTATE enabled in Batocera, hold the screen steady for a second after turning it. Some games may need to be reopened to fit. Quit the game, then choose Restart System in Batocera to return to Daylight.',
  },
  {
    id: 'one-second',
    title: 'Time one second',
    summary: 'Open Games → One Second. Tap the red button twice, aiming for exactly one second between taps. The timer stays hidden until you stop. Tap again for another try. The wall remembers your closest time and number of attempts. Within 50 milliseconds, enter your name with the touch keyboard or choose Skip. High scores shows the five closest named attempts with dates.',
  },
  {
    id: 'boxing',
    title: 'Box against Pulse',
    summary: 'Open Games → Boxing. Tap the ring or press Space to start. Swipe on either side for that glove. Up, sideways and down target high, mid and low. One finger throws a light punch, two a slower heavy punch. Swipe two up for an uppercut. In the middle third, swipe two fingers sideways to sway or down to duck hooks. Drag one finger from the middle to match the side and height of an attack. Green means covered. A block costs 2 health, a hit costs 10. Dodge for free and counter. Use Q/A/Z or P/L/M with Shift for heavy punches, arrows to dodge and Space + arrows to guard. Pulse steps back before combinations. Hit the gold opening for stars and 6 extra damage. Mix heights. Two blocked punches in a row turn your gloves amber and halve punch power. Rest briefly or dodge to recover. Land a punch to gain one Super notch. Lose one when Pulse blocks. At eight, swipe both sides up together or press Q and P, then keep punching until the gold line runs out. Charge clears on use, knockdowns and at the bell. Drop Pulse with a Super or heavy counter for a KO. Tap or press Space repeatedly to beat the ten-count. Three knockdowns in one round mean a TKO. After three 60-second rounds, total damage decides the match. Big hits draw cheers and camera flashes. Tap the speaker to mute the crowd, punches and round bells. Reduced motion turns off camera flashes.',
  },
  {
    id: 'trivia',
    title: 'Play Trivia',
    summary: 'Open Games → Trivia and choose a category, Pop culture, or All topics. Tap one of three answers within 15 seconds to see the result right away. If time runs out, the answer appears automatically. Tap Next question or wait 8 seconds to advance automatically. Tap Topics to switch decks.',
  },
  {
    id: 'plinko',
    title: 'Play Plinko',
    summary: 'Open Games → Plinko. Before the first drop, choose 2–4 players, a mode and a winning score of 10, 15, 20 or 25 points. Points uses the values on the board. Party adds optional prompts. Play as Blue X, Pink Circle, Mint Triangle or Gold Diamond. The current player’s shape appears at the top right for the last player and at the top left for everyone else. Drag across the top rail. The puck swings under your finger. Flick sideways or let it settle before releasing for a straight drop. With a keyboard, focus the puck, aim with the arrow keys and press Enter. Escape cancels a drag. Tap Next player after each result.\nThe first player to reach or pass the target wins. From round 4, one Joker pocket moves each round in both modes. It earns 2 or 4 points or costs 2. Scores stay at zero or above. In Party, Cheers and Shield earn 1 point each. A shield blocks one loss. Mystery gives 2 points or costs 1, down to zero. King earns 3. Restart clears scores and lets you change players, mode or winning score.',
  },
  {
    id: 'shuffleboard',
    title: 'Play Shuffleboard',
    summary: 'Open Games → Shuffleboard. Tap Help to pause and see illustrated instructions. Pull the center puck down for power, angle it opposite your shot and release. Return to center to cancel. With a keyboard, focus the puck, aim with arrows and press Enter to shoot or Escape to cancel.\nX and O alternate four shots each. Glancing hits spin the pucks. Knock rivals off the sides or far end. Pucks short of the dashed line leave play. A puck must fully cross a scoring line to earn that value. Only pucks ahead of the other player’s best puck score. Tap Next round to continue. First to 15 wins.',
  },
  {
    id: 'quick-turn',
    title: 'Quick Turn in Tic Tac Toe',
    summary: 'Tap Quick Turn to start a 15-second clock for each move. The bar shrinks as time runs out. The tiles start shaking gently with 10 seconds left and move faster as zero approaches. Quick Turn also starts automatically after three straight draws. Each further draw cuts the next round to 10 seconds, then 5. Run out of time and the other player wins. A win ends Quick Turn. Tap Quick Turn again to turn it off at any time.',
  },
  {
    id: 'whiteboard',
    title: 'Draw on the Whiteboard',
    summary: 'Open Apps → Whiteboard. Draw with Pen or drag from start to finish with Line. Choose one of four dots for pen or eraser size. The largest gives extra-bold strokes. A ring shows exactly where the eraser works. In landscape, tools move to the left. Rotating keeps your drawing upright and in proportion. Clear to start a full-size sheet in the new orientation. The board starts black in a dark theme and white in a light theme. Tap the moon or sun beside the pen colors to switch just the board. Your choice stays after a reload. You can undo a Clear until you reload.\nThe wall saves completed strokes automatically and restores your drawing after a reload. Tap Clear to sweep away the ink in a trail of colored dust. This clears the saved drawing. Tap Save to Photos to keep a separate picture, including the background.',
  },
  {
    id: 'letter-board',
    title: 'Letter Board',
    summary: 'Tap the board, then Edit. Current board is the message on display. Use the touch keyboard to type, Select all to replace text, or ☺♪ for symbols. Tap between letters or use the arrows to move the cursor. Drag letters between lines. Each line fits 20 characters. Letters shrink as you add lines. Tap Text again to hide the keyboard, or drag the grip to move the editor.\nIn Style, pick the felt, font and border finish. Choose Christmas for lights, New Year’s for swaying gold stars, or Valentine’s Day for swaying paper hearts. Decorations stay still while you edit. Choose None to keep the frame without decorations.\nUnder Saved, check the previews or choose New board to start blank or Copy current to reuse the message and style. Tap Create to add it to the list. Edit and Update change a saved board without replacing the current one. Load puts it on display.\nTap Save to send your changes to the Pi. If other layout edits are pending, review them together and tap Apply.',
  },
  {
    id: 'calendar-app',
    title: 'Browse the calendar',
    summary: 'Open Calendar from the App Tray and choose a 3-, 5-, or 7-day timeline. The Americana banner follows the month of the first day shown. To hide it, open Settings → Modules → Calendar and set Header theme to None.\nThe month, year, controls, and grid headings stay visible as you scroll. All-day events sit above the hours. When weather is configured, dates with a forecast show a condition icon and high and low temperatures. Tap the Calendars filter icon to show or hide a calendar, or tap an event for details.\nMonth shows up to four events per date. Tap the date or + more to open its timeline. Tap Today in the toolbar to jump back. Recent dates stay visible while Calendar refreshes. Gray bars mark dates still loading.',
  },
  {
    id: 'meals',
    title: 'Plan meals',
    summary: 'In the phone console, open Settings → Integrations → Find calendars. Select your shared calendar, turn on Use in Meals and tap Apply.\nAdd Meals from the wall’s Module Tray. Plan recipes and notes in Mela. Meals shows today and the next six days, including empty dates. Wide shows a table. Narrow and Tall stack meals by day. Scroll for more days.',
  },
  {
    id: 'family-profiles',
    title: 'Family profiles',
    summary: 'In the phone console, open Settings → Family. Tap a name to edit that person or tap Add person. Enter a name and the email used for calendar invitations. Choose a photo, drag to center the face, adjust Zoom, and tap Use photo. Tap Apply to save. Only the cropped thumbnail is saved. Choose the original photo again to change the crop.\nMatching invitees appear beside events as photos or initials. Tap an event to see their names.',
  },
  {
    id: 'today-settings',
    title: 'Calendar settings',
    summary: 'In the phone console, open Settings → Integrations and tap Find calendars. Connect each iCloud calendar, choose Show in Calendar and Countdown independently, then tap Apply. On the wall, open Settings → Modules → Calendar to change visibility, colors, and the event limit. Tap a color dot, choose a hue on the rainbow strip and a shade in the square, then tap Done.',
  },
  {
    id: 'today-look-ahead',
    title: 'Look ahead',
    summary: 'For A/B days, choose Use for school schedule on one iCloud calendar in the phone console. Clear Show in Calendar to hide the individual events. The tile shows today and the next school day within a week. After 6 PM it looks ahead to tomorrow.\nThe Calendar tile groups events under Today, Tomorrow, and Coming up. In Tall size it fills the available space with events from the next seven days and counts the extra events that don’t fit. After 6 PM it keeps any events still ahead today and shows tomorrow’s schedule. Tap the tile to open Calendar.',
  },
  {
    id: 'dashboard-pet',
    title: 'Dashboard pet',
    summary: 'The pet floats in the bottom right as you scroll the dashboard. Tap it to make it jump. Tap the speech bubble for a few tips about today. Choose Details for the full briefing. Tap Hourly weather to compare conditions, temperatures, and precipitation chances for the rest of today. Automatic summaries refresh at 6 AM, noon, 4 PM and 8 PM when enabled. Changes to plans, meals or weather hazards can refresh the summary sooner. It looks around and bobs along to music. It follows visible modules. Weather alerts come first, followed by Leave now reminders, countdowns within the hour, and celebrations. During the day it also notices rain and Sonos playback. The nearest Countdown event sets its hat. It gets sleepy at 9 PM and sleeps from 10 PM to 7 AM.',
  },
  {
    id: 'next-up',
    title: 'Next up',
    summary: 'The Narrow tile shows the nearest event. Wide and Tall show up to three. Tap the tile to switch between short dates and full dates with start times. The counter shows days, then hours and minutes, minutes and seconds, and finally seconds. All-day events count calendar days in the wall’s time zone, then count down to midnight on the final day. When a birthday or recognized holiday countdown reaches zero, a themed greeting stays until local midnight. Drag a day counter up or down to flip through numbers. It flips back to the real count after you let go. Marked & special dates includes birthdays and recognized holidays. For other events, put [Countdown] at either end of the title or use a dedicated countdown calendar.',
  },
  {
    id: 'today-travel',
    title: 'Travel estimates',
    summary: 'With Google Maps configured, the Calendar tile shows when to leave. Use Show travel estimates in Calendar settings to turn it on or off.',
  },
  {
    id: 'activity',
    title: 'Events and general log',
    summary: 'Open the General log in Settings or the phone console to see module activity, Daylight update results, and restart and shutdown requests. Use Events to dismiss or clear alerts.',
  },
  {
    id: 'appearance',
    title: 'Appearance',
    summary: 'On the wall, open Settings → Appearance to choose Light or Dark, pick an accent color (Blue, Sage, Apricot, Lilac, Rose, Aqua, Warm Gray, or Cool Gray), and set the wall text size to Small, Medium, Large, or Extra Large. Under Dashboard background, choose Frosted glass and select one picture from Photos. Adjust Dimming and Card opacity in the preview, then tap Apply. Choose Default and tap Apply to turn it off. Removing the picture from Photos restores the default background until you restore the picture or choose another.\nChoose Scale and Fade, Fade, or Instant for app switching. Under App date and time (experimental), choose Top, Bottom, or Off. The clock stays visible as you scroll, independently of the App Tray. Dashboard, games, and screen savers keep their own layouts. Appearance changes save automatically.',
  },
  {
    id: 'weather-app',
    title: 'Weather',
    summary: 'Drag up to peek at tomorrow or down for today. On a wide card, drag left for tomorrow or right for today. On a multi-touch screen, you can peek at the forecast with one finger while flipping a Countdown with another. Tap the tile to open the Weather station. Tap a forecast day to see its hourly chart. Swipe between days or choose a date, then drag across the chart to check an hour. Switch between temperature, precipitation, wind, feels like, humidity, and UV. In Radar, choose Past hour for observations or Next 12 hours for forecast precipitation. Tap a possible arrival time to jump to that frame. The local forecast and map may differ. If a frame fails to load, tap Retry frame on the map. Check Activity → General log for forecast map failures. Play or scrub either timeline, switch between Local and Regional, or expand the map. Tap an NWS alert in Weather to check timing, safety instructions, affected areas, and impacts. Expand Original bulletin for the full message. Weather tiles show an alert badge.',
  },
  {
    id: 'indoor-home',
    title: 'Indoor climate & lights',
    summary: 'Tap Apps → Home to see your dashboard climate reading and selected light controls under At a glance. Browse all connected devices by room or type below. Tap the Climate tile to reveal its Home shortcut. When lights are connected, the tile is called Climate & lights. In Settings, choose Indoor climate & lights to pick a dashboard climate reading and the lights to control together. A thermostat shows its indoor temperature, setpoint, and eight-hour history. Colored bars show when Home Assistant recorded heating and cooling within the last eight hours. Below the graph, see when the latest run began and how long it lasted. Drag across the graph to inspect an earlier run, or turn off Show eight-hour temperature graph in Settings. Selections save automatically.',
  },
  {
    id: 'front-door',
    title: 'Front-door camera',
    summary: 'In Home, tap Watch live or maximize the camera to fill the screen. A configured doorbell opens the camera for 30 seconds. Available detection sensors show what’s happening at the door. By default, a delivery dismisses the screen saver and shows a ten-second alert. Tap the alert to open the camera. The amber package button stays on the dashboard tile until pickup. If a pickup is missed, tap Mark collected in Home or the camera window to clear the alert and photo. In the phone console, Activity shows delivery and pickup times. Dismissing an event leaves the package on the wall.',
  },
  {
    id: 'sonos',
    title: 'Sonos',
    summary: 'Tap the Sonos tile to show the arrow, then tap the arrow to open the full app. Compact keeps playback and group volume controls visible. In Vinyl, tap the record to show the arrow. The ring around Play or Pause shows progress when the track length is known. The number on the speaker icon shows how many speakers are in the playback group. Tap Play or Pause beside the song title. During playback, the record turns slowly and the tonearm moves inward. The tonearm returns to its vertical rest when playback pauses or a record changes. It moves back over the record when playback resumes or the next record is in place. Drag the cartridge or the little stylus at the end of the tonearm to seek on tracks with a duration. Drop the arm back on its rest to pause, or focus the arm and press R. Drag it onto the record to seek while paused. Daylight checks that Sonos reached the new position. Open Sonos from the App Tray for playback and volume controls at the bottom right of the turntable. In Settings → Sonos, choose Show or Hide for album sleeves in the Sonos app. When several stories are available, they rotate every 18 seconds of playback. The preview fits the available space. Tap the sleeve or anywhere on Liner notes to read the full stories, see recording dates in order, and spot chart highlights. Credits, recording and production dates, chart history, and artist stories appear when available. At the end of Liner notes, check Sources and Last lookup for the time, result, and cache status. Failed requests appear in Activity → General log. You can open Liner notes even without artwork. Choose Show back when a rear scan is available. Daylight looks for both sides on vinyl first, then CD or cassette. Tap Zoom in and drag to read the print. Tap Fit to return to the details or the × in the upper right to close. Swipe any row of Favorites below the turntable to scroll all three rows together. Tap a favorite to see its full title. Sonos may also provide the music service, artist, album, year, genre, or description. Tap Play to start it now or Add to queue to append it without interrupting playback. Radio stations and other direct streams only offer Play. Tap elsewhere to dismiss the controls. When the queue is empty or a source like Sonos Radio has no queue, liner notes fill the row if Sonos provides artist, album, or playlist details. Up next shows up to ten upcoming tracks, depending on the space available. Tap Shuffle in the queue header to toggle it when supported. With shuffle on, the list shows queue order. Tap View queue for the full list or Show current track to return to the playing track. While Sonos loads a different view, tap Cancel to keep the current one. Liner notes can show who wrote and played on a song, where it was recorded, or when it first came out. With Gemini liner notes enabled, Daylight automatically looks for stories as you listen, even without an album or MusicBrainz credits. The Pi remembers successful stories and credits for up to a year. Look for recording details, chart peaks, certifications, and surprises from the artist’s early career. If Gemini can’t provide a story, you may see a short Wikipedia excerpt. Turn on Gemini liner notes in Server Setup on the wall or Integrations on your phone, then tap Apply music settings. Album details stay visible alongside credits for musicians, producers, and studios when available. Pausing keeps the record and notes in view. Stopping clears both.\nTap Arrange to drag favorites by their handles, use the arrows, or pin favorites to the front. Create a collection and check its favorites. Tap Apply to save in Daylight. Choose All favorites to filter by collection or media type. Daylight shows only favorites that Sonos can play directly. Changes leave Sonos Favorites untouched.\nTap Speakers below the turntable to open the speaker tray over the queue. The button shows how many speakers are in the playback group. Tap Speakers again, tap ×, or press Escape to close the tray. Tapping outside the player also closes it. Choose a playback group and check the speakers you want to hear together. All speakers selects every room. When you change the selection, tap Apply to update the group or Cancel to discard your edits. Each room’s volume slider works immediately. Press anywhere on a volume slider and drag left or right, even beyond the track. A circle follows your finger and a line connects it to the volume level. Shorter sliders need a longer drag for the same change. The main volume percentage appears while dragging. At the right or left screen edge, pull up or down to approach maximum or minimum volume. Ease back to reduce the effect. Release to set the volume. The player shows playlist, service, and lossless information when Sonos provides it.',
  },
  {
    id: 'time-weather',
    title: 'Time & Weather',
    summary: 'Add Time & Weather from the Module Tray in Arrange. The date sits above the clock. A glow follows the sun across the tile, warming at sunrise and sunset and softening in clouds, rain, or snow. At night, the moon shows its current phase as it moves toward dawn. Rain soon appears when rain is expected in the next 15 minutes. In Tall size, seven days of conditions, highs, and lows sit along the bottom. Tap the tile to open Weather. Check the configured forecast location in Server Setup.',
  },
  {
    id: 'clock',
    title: 'Clock',
    summary: 'See the live time and date at a glance. Resize or move the Clock like any card.',
  },
  {
    id: 'arrange',
    title: 'Arrange and resize',
    summary: 'Press and hold a module to enter Arrange. Choose Narrow for one column, Wide for two columns, or Tall for two rows. Photos offers Tall and Wide, both two rows high. Drag one card at a time to reorder or add one from the Module Tray. Tap Done, Apply, or Discard to finish.\nWith a keyboard, focus a module and press F2.',
  },
  {
    id: 'hidden-modules',
    title: 'Hide and restore modules',
    summary: 'Tap the crossed-out eye to hide a card. Restore it from Add modules.',
  },
  {
    id: 'pi-shutdown',
    title: 'Reboot or shut down the Raspberry Pi',
    summary: 'On the wall, open Settings → Raspberry Pi. On your phone, open Overview → Raspberry Pi. Choose Reboot Pi to restart the whole device. Confirm and enter your PIN if prompted. Wait for the console to reconnect.\nOverview → Daylight service → Restart Daylight restarts only the app service. To switch off the Pi completely, choose Shut down Pi and confirm. Use the Pi’s power button to turn it back on.',
  },
  {
    id: 'phone-console',
    title: 'Manage Daylight from your phone',
    summary: 'On the wall, open Settings → Phone console. Scan the QR code with a phone on the same network and enter your edit PIN to open the console. In Overview, check system status or open Software update, Daylight service, Raspberry Pi, or About. In Settings, choose a topic. Integrations shows configured services like Gemini and the Batocera drive status.\nIn Settings → This phone, choose System, Light, or Dark and pick an accent color for this browser. Tap Add to Home Screen for installation options. Use HTTPS for full app installation. Arrange dashboard cards on the wall.',
  },
  {
    id: 'regional-settings',
    title: 'Regional settings',
    summary: 'In the phone console, open Settings → Regional settings. Tap °F or °C and 12 hr or 24 hr, then choose your time zone and tap Save settings.',
  },
  {
    id: 'demo-modules',
    title: 'Demo modules',
    summary: 'The Calendar tile shows samples until iCloud is configured. In development, open Dev tools → Module lab to try sample weather and compare module sizes.',
  },
];
