# NEON RUSH ARENA 🏎️⚡
### Multiplayer 3D Car Racing Game with Smartphone Wireless Controllers (Tech Expo Edition)

Here the link NEON RUSH ARENA 🏎️⚡-https://neon-rush-car-racing.onrender.com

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
