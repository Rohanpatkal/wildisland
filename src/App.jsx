import React, { useEffect, useRef } from 'react';
import { Game } from './core/Game.js';
import { BottomVitalsAndHotbar } from './components/hud/BottomVitalsAndHotbar.jsx';
import { CombatOverlays } from './components/hud/CombatOverlays.jsx';
import { TopBar } from './components/hud/TopBar.jsx';
import { AdminModal } from './components/modals/AdminModal.jsx';
import { ChatDrawer } from './components/modals/ChatDrawer.jsx';
import { ControlsModal } from './components/modals/ControlsModal.jsx';
import { DeathModal } from './components/modals/DeathModal.jsx';
import { InventoryModal } from './components/modals/InventoryModal.jsx';
import { MultiplayerModal } from './components/modals/MultiplayerModal.jsx';
import { PauseModal } from './components/modals/PauseModal.jsx';
import { RotatePrompt } from './components/modals/RotatePrompt.jsx';
import { SettingsModal } from './components/modals/SettingsModal.jsx';
import { StorageModal } from './components/modals/StorageModal.jsx';
import { WorldsModal } from './components/modals/WorldsModal.jsx';
import { StoreAndFarmingModal } from './components/store/StoreAndFarmingModal.jsx';
import { TouchControls } from './components/touch/TouchControls.jsx';
import { VehicleDashboard } from './components/vehicle/VehicleDashboard.jsx';

/**
 * Root React component mounting the Three.js WebGL Game viewport alongside
 * modular, reactive HUD, Store/Farming, Vehicle, Touch, and Modal components.
 */
export function App() {
  const canvasRef = useRef(null);
  const bootedRef = useRef(false);

  useEffect(() => {
    if (bootedRef.current || !canvasRef.current) return;
    bootedRef.current = true;
    const game = new Game(canvasRef.current);
    game.start();
  }, []);

  return (
    <div id="app">
      <canvas ref={canvasRef} id="game-canvas" aria-label="WildLand 3D game viewport" />

      <TopBar />
      <CombatOverlays />
      <VehicleDashboard />
      <BottomVitalsAndHotbar />
      <TouchControls />

      <InventoryModal />
      <StoreAndFarmingModal />
      <StorageModal />
      <AdminModal />
      <DeathModal />
      <ControlsModal />
      <WorldsModal />
      <PauseModal />
      <SettingsModal />
      <MultiplayerModal />
      <ChatDrawer />
      <RotatePrompt />
    </div>
  );
}
