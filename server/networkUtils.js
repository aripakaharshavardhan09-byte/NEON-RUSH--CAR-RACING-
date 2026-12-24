import os from 'os';

/**
 * Get the local IPv4 address of the laptop on the Wi-Fi or LAN network.
 * Accurately detects active Wi-Fi adapters (e.g. 172.25.x.x, 192.168.x.x, 10.x.x.x)
 * and ignores loopbacks and virtual network adapters (WSL, Hyper-V, Docker, etc.).
 */
export function getLocalIpAddress() {
  let interfaces; try { interfaces = os.networkInterfaces(); } catch { return '127.0.0.1'; }
  const candidates = [];

  for (const name of Object.keys(interfaces)) {
    // Skip virtual or internal adapters
    const isVirtual = /docker|vEthernet|VirtualBox|VMware|Loopback|Hyper-V|Tailscale|ZeroTier|Virtual|wsl/i.test(name);
    const isWifi = /wi-fi|wireless|wlan/i.test(name);
    const isEthernet = /ethernet|eth|en/i.test(name);

    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal && iface.address !== '127.0.0.1') {
        let priority = 0;
        if (isVirtual) {
          priority = 1;
        } else if (isWifi) {
          // Wi-Fi adapter is highest priority for mobile phone QR scanning
          priority = 50;
        } else if (isEthernet) {
          priority = 30;
        } else if (iface.address.startsWith('192.168.')) {
          priority = 20;
        } else if (iface.address.startsWith('172.')) {
          priority = 20;
        } else if (iface.address.startsWith('10.')) {
          priority = 15;
        } else {
          priority = 5;
        }

        candidates.push({ ip: iface.address, priority, name });
      }
    }
  }

  // Sort by priority descending
  candidates.sort((a, b) => b.priority - a.priority);

  if (candidates.length > 0) {
    return candidates[0].ip;
  }

  return 'localhost';
}

/**
 * Resolve the best host address for QR codes and mobile joining on local Wi-Fi.
 */
export function resolveHostAddress(clientHostname) {
  if (clientHostname && clientHostname !== 'localhost' && clientHostname !== '127.0.0.1' && clientHostname !== '0.0.0.0') {
    return clientHostname;
  }
  return getLocalIpAddress();
}

