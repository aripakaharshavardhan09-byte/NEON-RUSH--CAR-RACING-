import { PlayerSocket } from './network/PlayerSocket.js';
import { ControllerUI } from './ui/ControllerUI.js';

function initPlayer() {
  const socket = new PlayerSocket();
  const ui = new ControllerUI(socket);
  socket.socket.on("driver:history", rows=>{
    const last=rows[0];
    document.querySelector("#last-result").textContent=last?.result ? "LAST RACE   /   "+last.track.replaceAll("_"," ")+"   ·   "+(last.result.finished?"P"+last.result.position:last.result.status) : "ROOKIE   /   FIRST RACE";
  });

  // Synchronized countdown ticks (3, 2, 1) from server
  socket.onCountdownTick = (count) => {
    ui.onCountdownTick(count);
  };

  // Synchronized race start GO! from server
  socket.onRaceGo = () => {
    ui.onRaceGo();
  };

  // Player Eliminated Event
  socket.onEliminated = (data) => {
    ui.handleElimination(data.reason || 'CRITICAL DAMAGE');
  };

  // Race Finished Event
  socket.onFinished = (data) => {
    const isWinner = data && data.winner && socket.player && (data.winner.id === socket.player.id || data.winner.slot === socket.player.slot);
    ui.handleFinish(isWinner);
  };

  // Continuous live race state synchronization from host (speed, rank, HP, standings, track)
  socket.onLiveState = (data) => {
    if (!data || !Array.isArray(data.players)) return;
    if (data.trackId) {
      ui.setTrackId(data.trackId);
    }
    ui.updateLiveStandings(data.players);
    ui.handleLiveTelemetry(data.players);

    if (!socket.player) return;
    if (!ui.gamepadScreen.classList.contains('active')) {
      ui.activateGamepad();
    }

    const me = data.players.find(p => p.id === socket.player.id || p.slot === socket.player.slot);
    if (me) {
      ui.updateLiveStats(
        me.position || 1,
        me.lap || 1,
        1,
        me.health ?? 100,
        me.speed || 0,
        1.0
      );
      if (me.eliminated && !ui.isEliminated) {
        ui.handleElimination('CRITICAL DAMAGE');
      }
    }
  };

  // Update room stats, player position, health, and lap
  socket.onRoomUpdated = (room) => {
    if (!room) return;
    const currentTrackId = room.trackId || (room.room && room.room.trackId);
    if (currentTrackId) {
      ui.setTrackId(currentTrackId);
    }

    const players = room.players || (room.room && room.room.players);
    if (players) {
      ui.updateDriverCount(players.length);
      ui.updateLiveStandings(players);
      if (room.state === 'RACING' && socket.player && !ui.gamepadScreen.classList.contains('active')) {
        ui.activateGamepad();
      }
    }

    if (!socket.player) return;
    const me = players ? players.find(p => p.id === socket.player.id || p.slot === socket.player.slot) : null;
    if (me) {
      ui.updateLiveStats(
        me.position || 1,
        me.lap || 1,
        room.totalLaps || 1,
        me.health ?? 100
      );
    }
  };

  socket.onRoomReset = () => {
    ui.resetToPaddock();
  };

  socket.onRoomClosed = (data) => {
    ui.showToast(data.reason || 'Host closed session.');
    ui.resetToPaddock();
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initPlayer);
} else {
  initPlayer();
}
