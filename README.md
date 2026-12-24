# Neon Rush Arena | Online test edition

## Host a private game over mobile data

Use a VM with Docker Compose, a public IP and a domain pointing to that IP. Allow inbound TCP 80 and 443. Run from this project directory after replacing the example hostname with your own.

```sh
echo ARENA_DOMAIN=race.example.com > .env
docker compose up -d --build
docker compose logs web arena
```

Caddy terminates HTTPS and forwards WebSocket traffic. Open the domain on the host and keep its tab visible. Click the invitation address to copy it, or scan the QR. Drivers can use /player with a six-character code. Anyone holding the code can join. The host simulates the race and reports results. Host disconnect ends the session. The Android client accepts the same HTTPS URL or the full invitation. The laptop and phones may use different networks. A private VPN also works if every device can reach the configured trusted HTTPS origin.

On another hosting provider use one always-on Node 24 instance with WebSockets. Install with npm ci including dev dependencies, run npm run build, then npm start with NODE_ENV=production, PUBLIC_ORIGIN set to the external HTTPS origin and DB_PATH set to a writable persistent SQLite path. Back up the database using SQLite backup tools. Live rooms stay in memory. Do not scale to multiple replicas.

## Local test

Use Node 24. Run npm ci, npm run build and npm start with NODE_ENV=production and PUBLIC_ORIGIN unset. Open http://localhost:3000. LAN play still needs shared network access. Use touch controls when motion permission is unavailable.

Tests after building are node test/online.js and node test/lanes.js. Lane assist locks the steering path to the starting lane. Leave it off for manual steering. The time limit for stale phone input is 450 ms. Choose a server close to players.

## Data and release limits

SQLite stores the latest guest name and car configuration on join, completed races and per-driver result links. The browser keeps a random device key and per-model paint. Clearing site data loses the link to prior results. Use separate browser profiles on shared devices. There is no password login, cloud account sync or deletion UI. Use test names only. Before a public launch add account authentication, edge rate limits, retention controls, server verification of results and device testing. The host is trusted. No public service is included.

## Android test client

Android 8+ with up-to-date WebView and WebGL support. Enter a trusted deployment URL and select Join as Driver or Host a Race. Back returns to setup. Use landscape during racing. This is a networked WebView client. It does not bundle the server or game. The demo signing key is temporary. Rebuild with your own stable release signing key before distribution.

To reproduce the test package on Linux set BT to the Android SDK Build Tools 35 directory, PLATFORM to the API 35 android.jar file and ECJ to the Eclipse compiler 3.38 jar, then run bash android/build.sh with Java 21 and zip installed.

---

## Original LAN edition notes (use the instructions above for this version)

# NEON RUSH ARENA 🏎️⚡
### Multiplayer 3D Car Racing Game with Smartphone Wireless Controllers (Tech Expo Edition)

**NEON RUSH ARENA** is an arcade multiplayer 3D car racing game designed for technology expos, campus showcases, and multiplayer party play. One laptop or big screen acts as the **Host Arena**, while players scan a dynamic QR code using their smartphones to use them as **wireless motion/touch gamepad controllers**.

---

## 🌟 Highlights
- **Bright, Colorful Futuristic World**: Daylight blue skies, turquoise ocean water, mountain ranges, lush island verges, and modern skyscrapers. Avoids dreary dark-cyberpunk cliches in favor of energetic festival vibes.
- **Dynamic Procedural Circuit**: Asphalt road with painted curbs, bridges, tunnels, grandstands, arches, energy barriers, and glowing boost pads.
- **Multiple 3D Sports Cars**: Speedster, Falcon, Blaze, Titan, Nova, Wave, Apex, and Vortex with spinning wheels, steering yaw, glowing taillights on braking, and signature underglow neons.
- **Smart Local Networking**: Automatic local Wi-Fi IP detection and real-time QR code rendering for instant phone pairing.
- **Dual Smartphone Control Modes**:
  - **Touch Slider**: Responsive touch steering with auto-re-centering.
  - **Tilt Gyroscope**: Real-time phone tilt steering using device motion sensors, complete with a center-calibration button.
  - **Tactile Buttons**: Gas, Brake/Reverse, Nitro, Drift, Horn, and Reset Car with haptic vibration feedback.
- **Expo Mode Automation**: Automatic 15-second countdown on the podium results screen that loops back to the lobby ready for the next heat.
- **Host Controls & Bots**: Dedicated keyboard controls (`WASD` / Arrow keys, `Space` for Nitro, `C` for camera toggle) and a **"+ ADD BOT"** button for instant solo testing.

---

## 🚀 Quick Start Guide

### 1. Install Dependencies
```bash
npm install
```

### 2. Build or Run in Development Mode
To build production bundles:
```bash
npm run build
```

### 3. Launch the Server
```bash
node server/server.js
```
The console will display:
```
=================================================
  🏎️  NEON RUSH ARENA - TECH EXPO RACING SERVER
=================================================
  Host Screen:   http://localhost:3000
  LAN Join URL:  http://<YOUR_LAN_IP>:3000/player
  Status: Ready for Expo Connections on port 3000
=================================================
```

### 4. Open the Host Screen
Open Chrome/Edge on the host laptop and visit:
[http://localhost:3000](http://localhost:3000)

### 5. Connect Smartphone Controllers
1. Connect smartphones to the same Wi-Fi network as the laptop.
2. Scan the QR code displayed on the host screen, or visit `http://<YOUR_LAN_IP>:3000/player`.
3. Select a car, enter a name, and tap **"ENTER RACING ARENA"**.
4. When ready, the host clicks **"START RACE"**!
