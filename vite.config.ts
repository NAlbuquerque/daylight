import { readFileSync } from 'node:fs';
import { blockPrivateRequest } from './server/browser-access.ts';
import { guestWifiEndpoint } from './src/domain/guestWifi.ts';
import { whiteboardEndpoint } from './src/domain/whiteboard.ts';
import { openBriefingRoute } from './server/briefing.ts';
import { handlesPhotos } from './server/photos.ts';
import { handlesScreenSaver } from './server/screen-saver.ts';
import { openWallVideoRoute } from './server/wall-video.ts';
import { openAppUpdate } from './server/app-update.ts';
import { openHomeAssistantRoute } from './server/home-assistant.ts';
import { openUiConfigRoute } from './server/ui-config.ts';
import { openSonosRoute } from './server/sonos.ts';
import { defineConfig, loadEnv, searchForWorkspaceRoot } from 'vite';
import react from '@vitejs/plugin-react';
import { handlesCalendar, openCalendarIntegration } from './server/calendar/settings.ts';
import { openLayout } from './server/layout.ts';
import { openWeatherRoute } from './server/weather.ts';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'HOMECALENDAR_');
  return {
    plugins: [
      react(),
      {
        name: 'daylight-startup-logo',
        transformIndexHtml(html) {
          const logo = readFileSync(new URL('./public/assets/horizon.svg', import.meta.url), 'utf8');
          return html.replace('<!-- startup-logo -->', logo);
        },
      },
      {
        name: 'home-calendar-layout',
        configureServer(server) {
          const layout = openLayout(env.HOMECALENDAR_DATA_DIR || '.homecalendar', env.HOMECALENDAR_PIN, env);
          const calendar = openCalendarIntegration(env, layout);
          const sonos = openSonosRoute(env, layout.activity, layout.musicSettings);
          const homeAssistant = openHomeAssistantRoute(env, fetch, layout.deliveries);
          const appUpdate = openAppUpdate(process.cwd(), undefined, layout.unlocked, { remotePlay: layout.remotePlay.status });
          const uiConfig = openUiConfigRoute(env, undefined, layout.unlocked, layout.musicSettings);
          const wallVideo = openWallVideoRoute(layout.unlocked, fetch, layout.cast);
          const briefing = openBriefingRoute(env);
          const weather = openWeatherRoute(env, fetch, layout.activity);
          server.middlewares.use((request, response, next) => {
            if (blockPrivateRequest(request, response, layout.unlocked)) return;
            const path = request.url?.split('?')[0];
            if (path === '/api/update' || path === '/api/restart' || path === '/api/shutdown' || path === '/api/reboot' || path === '/api/releases' || path === '/api/system') void appUpdate.handle(request, response);
            else if (path === '/api/remote-play') void layout.remotePlay.handle(request, response);
            else if (path === '/api/wall-video') void wallVideo(request, response);
            else if (path === '/api/ui-config') uiConfig(request, response);
            else if (path === '/api/briefing') void briefing(request, response);
            else if (path === '/api/weather') void weather(request, response);
            else if (path === '/api/home-assistant') void homeAssistant(request, response);
            else if (path === '/api/sonos') void sonos(request, response);
            else if (handlesCalendar(path)) void calendar(request, response);
            else if (path === guestWifiEndpoint || path === whiteboardEndpoint || handlesPhotos(path) || handlesScreenSaver(path) || path === '/api/layout' || path === '/api/activity' || path === '/api/access' || path === '/api/music-settings' || path === '/api/preferences' || path === '/api/orientation') layout.handle(request, response);
            else next();
          });
          server.httpServer?.once('close', layout.close);
        },
      },
    ],
    server: {
      host: '127.0.0.1',
      port: 5173,
      fs: {
        allow: [searchForWorkspaceRoot(process.cwd())],
        deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.homecalendar/**', '**/*.sqlite*'],
      },
    },
  };
});
