// Application controller and Mock PLC Logic
// Dual-Sided Assembly Line Control Simulator

document.addEventListener('DOMContentLoaded', () => {
  // 1. Initialize 3D Simulation
  const sim = new AssemblyLineSimulation('canvas-container');
  window.sim = sim; // Expose for debugging
  
  // 2. Application State variables
  let connectionMode = 'sim'; // 'sim' or 'hardware'
  let isConnected = false;
  let wsClient = null;
  let plcIntervalId = null;
  let activeAlert = false;
  
  // Metrics counters
  let totalSuccess = 0;
  let totalCrashes = 0;
  let totalStuck = 0;
  
  // Timer for stuck detection
  let sensorAArrivalTime = null;
  let sensorBArrivalTime = null;
  let stuckTimeoutDuration = 8000; // default 8 seconds
  
  // Log cache for CSV export
  const eventLogs = [];
  
  // 3. UI Selectors (Matching new index.html)
  const btnConnect = document.getElementById('btn-connect');
  const ipField = document.getElementById('ip-field');
  const portField = document.getElementById('port-field');
  const connPill = document.getElementById('pill-modbus');
  const connIndicator = document.getElementById('led-modbus');
  const connText = document.getElementById('txt-modbus');
  const netModeBadge = document.getElementById('mode-badge');
  
  const btnStart = document.getElementById('btn-start');
  const btnPause = document.getElementById('btn-pause');
  const btnReset = document.getElementById('btn-reset');
  const simPill = document.getElementById('pill-sim');
  const simIndicator = document.getElementById('led-sim');
  const simText = document.getElementById('txt-sim');
  
  const logDisplay = document.getElementById('log-box');
  const btnClearLogs = document.getElementById('btn-clear');
  
  // Metrics UI elements
  const valMerged = document.getElementById('val-ok');
  const valCrashes = document.getElementById('val-crash');
  const valStuck = document.getElementById('val-stuck');
  const valOee = document.getElementById('val-oee');
  
  // Instructor drawer elements
  const drawer = document.getElementById('drawer');
  const btnOpenInstructor = document.getElementById('btn-open-instructor');
  const btnCloseDrawer = document.getElementById('btn-close-drawer');
  const btnAuthCancel = document.getElementById('btn-auth-cancel');
  const authOverlay = document.getElementById('auth-mask');
  const passwordField = document.getElementById('auth-pw');
  const btnSubmitAuth = document.getElementById('btn-auth');
  
  const optMergeRobot = document.getElementById('opt-robot');
  const optMergePusher = document.getElementById('opt-pusher');
  const speedSlider = document.getElementById('sl-speed');
  const valSpeedSlider = document.getElementById('lbl-speed');
  const timeoutSlider = document.getElementById('sl-timeout');
  const valTimeoutSlider = document.getElementById('lbl-timeout');
  const btnExportLogs = document.getElementById('btn-export');
  const btnForceStopAll = document.getElementById('btn-force-all');
  
  // Toast
  const toast = document.getElementById('toast');
  const toastIcon = document.getElementById('toast-ico');
  const toastMsg = document.getElementById('toast-msg');
  
  // Connection toggles
  const optModeSim = document.getElementById('opt-sim');
  const optModeHardware = document.getElementById('opt-hw');
  
  // System Alert overlay
  const systemAlertModal = document.getElementById('fault-modal');
  const alertModalTitle = document.getElementById('fault-title');
  const alertModalMsg = document.getElementById('fault-msg');
  const btnResetAlert = document.getElementById('btn-fault-reset');
  
  // 4. Utility Functions
  function logEvent(message, type = 'info') {
    const now = new Date();
    const timeStr = now.toTimeString().split(' ')[0];
    
    // Add to HTML display
    const entry = document.createElement('div');
    entry.className = `log-entry ${type}`;
    entry.innerHTML = `<span class="log-time">${timeStr}</span><span class="log-msg">${message}</span>`;
    logDisplay.appendChild(entry);
    logDisplay.scrollTop = logDisplay.scrollHeight;
    
    // Cache for export
    eventLogs.push({
      timestamp: now.toISOString(),
      time: timeStr,
      event: message,
      type: type.toUpperCase()
    });
  }
  
  function showToast(message, type = 'info') {
    toastMsg.textContent = message;
    toast.className = `toast show ${type}`;
    
    // Icon selection
    toastIcon.className = 'fa-solid ';
    if (type === 'success') toastIcon.classList.add('fa-circle-check');
    else if (type === 'warning') toastIcon.classList.add('fa-triangle-exclamation');
    else if (type === 'danger') toastIcon.classList.add('fa-circle-exclamation');
    else toastIcon.classList.add('fa-circle-info');
    
    setTimeout(() => {
      toast.classList.remove('show');
    }, 3000);
  }
  
  function updateOEE() {
    const totalAttempts = totalSuccess + totalCrashes + totalStuck;
    let oeeValue = 0.0;
    if (totalAttempts > 0) {
      oeeValue = (totalSuccess / totalAttempts) * 100;
      valOee.textContent = `${oeeValue.toFixed(1)}%`;
    } else {
      valOee.textContent = `—`;
    }
    
    // Visual indicators color based on performance
    if (oeeValue >= 85) valOee.style.color = 'var(--green)';
    else if (oeeValue >= 50) valOee.style.color = 'var(--amber)';
    else if (totalAttempts > 0) valOee.style.color = 'var(--red)';
  }
  
  // 5. Connection Logic
  optModeSim.addEventListener('click', () => {
    if (isConnected) disconnect();
    connectionMode = 'sim';
    optModeSim.classList.add('selected');
    optModeHardware.classList.remove('selected');
    netModeBadge.textContent = 'SIMULATOR';
    ipField.value = '127.0.0.1';
    portField.value = '5020';
    ipField.disabled = true;
    portField.disabled = true;
    logEvent("Mode koneksi diubah ke Simulasi Internal.", "info");
  });
  
  optModeHardware.addEventListener('click', () => {
    if (isConnected) disconnect();
    connectionMode = 'hardware';
    optModeHardware.classList.add('selected');
    optModeSim.classList.remove('selected');
    netModeBadge.textContent = 'ESP32 HW';
    ipField.value = '';
    portField.value = '502';
    ipField.disabled = false;
    portField.disabled = false;
    logEvent("Mode koneksi diubah ke Perangkat Keras (ESP32).", "info");
  });
  
  btnConnect.addEventListener('click', () => {
    if (isConnected) {
      disconnect();
    } else {
      connect();
    }
  });
  
  function connect() {
    isConnected = true;
    btnConnect.innerHTML = '<i class="fa-solid fa-link-slash"></i> Putuskan';
    btnConnect.className = 'btn btn-danger';
    
    connIndicator.className = 'led on-green pulse';
    
    if (connectionMode === 'sim') {
      connText.textContent = "Modbus: Virtual Connected";
      logEvent("Terhubung ke Server Modbus internal (Virtual PLC).", "success");
      showToast("Tersambung ke PLC virtual!", "success");
    } else {
      const ip = ipField.value.trim() || '192.168.1.50';
      const port = portField.value.trim() || '502';
      connText.textContent = `Modbus: ${ip}:${port}`;
      logEvent(`Menghubungkan ke ESP32 Modbus TCP Server di ${ip}:${port}...`, "info");
      
      initWebSocketBridge(ip, port);
    }
    
    btnStart.disabled = false;
    btnReset.disabled = false;
  }
  
  function disconnect() {
    isConnected = false;
    btnConnect.innerHTML = '<i class="fa-solid fa-link"></i> Hubungkan';
    btnConnect.className = 'btn btn-primary';
    
    connIndicator.className = 'led';
    connText.textContent = "Modbus: Terputus";
    
    if (connectionMode === 'hardware' && wsClient) {
      wsClient.close();
      wsClient = null;
    }
    
    stopPLCLoop();
    
    logEvent("Koneksi Modbus diputuskan.", "info");
    showToast("Koneksi terputus.", "info");
    
    btnStart.disabled = false;
    btnPause.disabled = true;
  }
  
  function initWebSocketBridge(ip, port) {
    const wsUrl = `ws://localhost:8080`;
    logEvent(`Membuka WebSocket bridge ke gateway lokal...`, "info");
    
    wsClient = new WebSocket(wsUrl);
    
    wsClient.onopen = () => {
      logEvent("WebSocket Gateway Terhubung. Mengirim handshake Modbus TCP...", "success");
      wsClient.send(JSON.stringify({
        type: 'connect',
        ip: ip,
        port: parseInt(port)
      }));
    };
    
    wsClient.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        
        if (data.type === 'connection_status') {
          if (data.connected) {
            logEvent(`Modbus TCP Handshake Sukses ke ESP32 (${ip}:${port})`, "success");
            showToast("Koneksi ESP32 Berhasil!", "success");
          } else {
            logEvent(`Gagal menghubungi ESP32 Modbus Server: ${data.error}`, "danger");
            showToast("Gagal konek ESP32!", "danger");
            disconnect();
          }
        } 
        else if (data.type === 'registers_update') {
          if (!activeAlert && !sim.isPaused) {
            sim.setConveyorAMotor(data.coils[0]);
            sim.setConveyorBMotor(data.coils[1]);
            sim.setMergeActuator(data.coils[2]);
            
            checkInterlockingConstraints();
          }
          sendSensorDataToBridge();
        }
      } catch (err) {
        console.error("Error parsing WebSocket packet:", err);
      }
    };
    
    wsClient.onerror = (err) => {
      logEvent("Gagal berkomunikasi dengan Python Bridge (WebSocket error). Pastikan gateway aktif.", "danger");
      showToast("Gateway Offline!", "danger");
      disconnect();
    };
    
    wsClient.onclose = () => {
      logEvent("Koneksi Gateway terputus.", "info");
      disconnect();
    };
  }
  
  function sendSensorDataToBridge() {
    if (!wsClient || wsClient.readyState !== WebSocket.OPEN) return;
    
    wsClient.send(JSON.stringify({
      type: 'write_inputs',
      sensors: {
        10: sim.sensorATripped,
        11: sim.sensorBTripped,
        12: sim.sensorMergeTripped,
        13: activeAlert,
        14: sim.cycleCompletePulse || false
      },
      telemetry: {
        10: totalSuccess,
        11: totalCrashes,
        12: totalStuck
      }
    }));
  }
  
  // 6. Simulation & PLC Running Loops
  btnStart.addEventListener('click', () => {
    if (activeAlert) {
      showToast("Selesaikan kondisi error terlebih dahulu!", "danger");
      return;
    }
    
    sim.isPaused = false;
    sim.setStackStatus('run');
    btnStart.disabled = true;
    btnPause.disabled = false;
    
    simIndicator.className = 'led on-green pulse';
    simText.textContent = "Sistem: Berjalan";
    logEvent("Simulasi lini perakitan dijalankan.", "info");
    
    if (connectionMode === 'sim') {
      startPLCLoop();
    } else {
      if (wsClient && wsClient.readyState === WebSocket.OPEN) {
        wsClient.send(JSON.stringify({ type: 'start_polling' }));
      }
    }
  });
  
  btnPause.addEventListener('click', () => {
    sim.isPaused = true;
    sim.setStackStatus('idle');
    btnStart.disabled = false;
    btnPause.disabled = true;
    
    simIndicator.className = 'led on-amber pulse';
    simText.textContent = "Sistem: Paused";
    logEvent("Simulasi lini perakitan ditangguhkan.", "warning");
    
    stopPLCLoop();
    
    if (connectionMode === 'hardware' && wsClient && wsClient.readyState === WebSocket.OPEN) {
      wsClient.send(JSON.stringify({ type: 'stop_polling' }));
    }
  });
  
  btnReset.addEventListener('click', () => {
    resetSystem();
  });
  
  btnResetAlert.addEventListener('click', () => {
    resetSystem();
  });
  
  function resetSystem() {
    sim.resetSimulationState();
    
    activeAlert = false;
    systemAlertModal.classList.remove('active');
    
    sensorAArrivalTime = null;
    sensorBArrivalTime = null;
    
    sim.setConveyorAMotor(false);
    sim.setConveyorBMotor(false);
    sim.setMergeActuator(false);
    
    simIndicator.className = 'led';
    simText.textContent = "Sistem: Idle";
    
    btnStart.disabled = false;
    btnPause.disabled = true;
    
    stopPLCLoop();
    
    if (connectionMode === 'sim' && isConnected) {
      btnStart.click();
    } else if (connectionMode === 'hardware' && isConnected) {
      if (wsClient && wsClient.readyState === WebSocket.OPEN) {
        wsClient.send(JSON.stringify({ type: 'reset_plc' }));
      }
      btnStart.click();
    }
    
    logEvent("Simulasi direset ke kondisi awal.", "info");
    showToast("Sistem direset.", "info");
  }
  
  // 7. CLIENT-SIDE MOCK PLC INTERLOCK LOGIC
  function startPLCLoop() {
    stopPLCLoop();
    
    logEvent("Virtual PLC Core Interlock aktif.", "info");
    
    let coil0_motorA = true;
    let coil1_motorB = true;
    let coil2_merge = false;
    
    sim.setConveyorAMotor(coil0_motorA);
    sim.setConveyorBMotor(coil1_motorB);
    sim.setMergeActuator(coil2_merge);
    
    plcIntervalId = setInterval(() => {
      if (sim.isPaused || activeAlert) return;
      
      const input10_sensorA = sim.sensorATripped;
      const input11_sensorB = sim.sensorBTripped;
      const input12_sensorMerge = sim.sensorMergeTripped;
      
      // 1. Motor A Interlock
      if (input10_sensorA && !coil2_merge && !input12_sensorMerge) {
        coil0_motorA = false;
        if (!sensorAArrivalTime) {
          sensorAArrivalTime = Date.now();
          logEvent("Base component tiba di Sensor A. Menunggu Lid.", "info");
        }
      }
      
      // 2. Motor B Interlock
      if (input11_sensorB && !coil2_merge && !input12_sensorMerge) {
        coil1_motorB = false;
        if (!sensorBArrivalTime) {
          sensorBArrivalTime = Date.now();
          logEvent("Lid component tiba di Sensor B. Menunggu Base.", "info");
        }
      }
      
      // 3. Trigger Merge when BOTH components are locked at sensors
      if (input10_sensorA && input11_sensorB && !sim.mergeInProgress && !coil2_merge) {
        coil2_merge = true;
        logEvent("Interlock OK: Kedua komponen terdeteksi. Mengaktifkan Merge Actuator.", "success");
        
        sensorAArrivalTime = null;
        sensorBArrivalTime = null;
      }
      
      // 4. Reset merge coil after cycle completed
      if (sim.cycleCompletePulse) {
        coil2_merge = false;
        coil0_motorA = true;
        coil1_motorB = true;
        sim.cycleCompletePulse = false;
      }
      
      sim.setConveyorAMotor(coil0_motorA);
      sim.setConveyorBMotor(coil1_motorB);
      sim.setMergeActuator(coil2_merge);
      
      checkInterlockingConstraints();
      
    }, 100);
  }
  
  function stopPLCLoop() {
    if (plcIntervalId) {
      clearInterval(plcIntervalId);
      plcIntervalId = null;
      logEvent("Virtual PLC Core dihentikan.", "info");
    }
  }
  
  // 8. INTERLOCK FAULT DETECTION
  function checkInterlockingConstraints() {
    if (activeAlert) return;
    
    let isCrash = false;
    let crashReason = "";
    
    // Bounding Box overlap crash
    if (sim.boxA && sim.boxB && !sim.mergeInProgress) {
      const dist = sim.boxA.position.distanceTo(sim.boxB.position);
      if (dist < 0.6) {
        isCrash = true;
        crashReason = "Tabrakan Komponen: Benturan fisik terdeteksi di area merge akibat kegagalan interlock konveyor.";
      }
    }
    
    // Empty merge trigger crash
    if (sim.mergeActuator && !sim.mergeInProgress) {
      if (!sim.sensorATripped || !sim.sensorBTripped) {
        isCrash = true;
        crashReason = "Mechanical Jam: Merge Actuator dipicu secara tidak aman saat komponen belum siap di sensor.";
      }
    }
    
    if (isCrash) {
      triggerFaultState('crash', crashReason);
      return;
    }
    
    // Stuck detection
    const now = Date.now();
    if (sensorAArrivalTime && (now - sensorAArrivalTime > stuckTimeoutDuration)) {
      triggerFaultState('stuck', `Jalur A Stuck: Komponen Base menunggu di Sensor A melebihi toleransi waktu (${stuckTimeoutDuration/1000}s) tanpa kedatangan Lid.`);
      sensorAArrivalTime = null;
    } 
    else if (sensorBArrivalTime && (now - sensorBArrivalTime > stuckTimeoutDuration)) {
      triggerFaultState('stuck', `Jalur B Stuck: Komponen Lid menunggu di Sensor B melebihi toleransi waktu (${stuckTimeoutDuration/1000}s) tanpa kedatangan Base.`);
      sensorBArrivalTime = null;
    }
  }
  
  function triggerFaultState(type, reason) {
    activeAlert = true;
    sim.isPaused = true;
    stopPLCLoop();
    
    if (connectionMode === 'hardware' && wsClient && wsClient.readyState === WebSocket.OPEN) {
      wsClient.send(JSON.stringify({ type: 'write_fault', address: 13, value: true }));
      wsClient.send(JSON.stringify({ type: 'stop_polling' }));
    }
    
    simIndicator.className = 'led on-red pulse';
    simText.textContent = "Sistem: FAULT";
    
    btnPause.disabled = true;
    
    if (type === 'crash') {
      totalCrashes++;
      valCrashes.textContent = totalCrashes;
      sim.triggerCrash();
      logEvent(reason, "danger");
      showToast("CRASH TERJADI!", "danger");
      
      alertModalTitle.textContent = "TABRAKAN DETECTED (CRASH)";
      alertModalMsg.textContent = reason;
      alertModalTitle.style.color = 'var(--red)';
    } else {
      totalStuck++;
      valStuck.textContent = totalStuck;
      sim.triggerStuck();
      logEvent(reason, "warning");
      showToast("STUCK DETECTED!", "warning");
      
      alertModalTitle.textContent = "KEMACETAN DETECTED (STUCK)";
      alertModalMsg.textContent = reason;
      alertModalTitle.style.color = 'var(--amber)';
    }
    
    updateOEE();
    systemAlertModal.classList.add('active');
  }
  
  sim.onCycleCompleted = () => {
    totalSuccess++;
    valMerged.textContent = totalSuccess;
    sim.cycleCompletePulse = true;
    
    logEvent(`Assembly cycle #${totalSuccess} selesai sukses!`, "success");
    showToast("Assembly Sukses!", "success");
    updateOEE();
    
    sim.spawnBoxA();
    sim.spawnBoxB();
  };
  
  // 9. UI CONTROL INTERACTIONS
  btnClearLogs.addEventListener('click', () => {
    logDisplay.innerHTML = '';
    logEvent("Log dibersihkan.", "info");
  });
  
  btnOpenInstructor.addEventListener('click', () => {
    drawer.classList.add('open');
  });
  
  const closeInstructor = () => {
    drawer.classList.remove('open');
    authOverlay.classList.remove('hidden');
    passwordField.value = '';
  };
  
  btnCloseDrawer.addEventListener('click', closeInstructor);
  btnAuthCancel.addEventListener('click', closeInstructor);
  
  btnSubmitAuth.addEventListener('click', () => {
    if (passwordField.value === 'admin123') {
      authOverlay.classList.add('hidden');
      showToast("Akses Instruktur Diberikan", "success");
      logEvent("Instruktur mengakses panel kontrol.", "info");
    } else {
      showToast("Sandi Salah!", "danger");
      passwordField.value = '';
    }
  });
  
  optMergeRobot.addEventListener('click', () => {
    optMergeRobot.classList.add('selected');
    optMergePusher.classList.remove('selected');
    sim.setMergeMechanism('robot');
    logEvent("Mekanisme merge diubah ke Robotic Arm.", "info");
  });
  
  optMergePusher.addEventListener('click', () => {
    optMergePusher.classList.add('selected');
    optMergeRobot.classList.remove('selected');
    sim.setMergeMechanism('pusher');
    logEvent("Mekanisme merge diubah ke Cross Pusher.", "info");
  });
  
  speedSlider.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    valSpeedSlider.textContent = `${val.toFixed(1)}×`;
    sim.updateSpeeds(val);
  });
  
  timeoutSlider.addEventListener('input', (e) => {
    const val = parseInt(e.target.value);
    valTimeoutSlider.textContent = `${val} s`;
    stuckTimeoutDuration = val * 1000;
  });
  
  btnExportLogs.addEventListener('click', () => {
    if (eventLogs.length === 0) {
      showToast("Log kosong. Tidak ada data diekspor.", "warning");
      return;
    }
    
    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "ISO Timestamp,Waktu,Event,Tipe\n";
    
    eventLogs.forEach(log => {
      const row = `"${log.timestamp}","${log.time}","${log.event.replace(/"/g, '""')}","${log.type}"`;
      csvContent += row + "\n";
    });
    
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `evaluasi_lini_perakitan_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    showToast("Data log CSV diunduh!", "success");
    logEvent("Laporan evaluasi kelas diekspor ke CSV.", "success");
  });
  
  btnForceStopAll.addEventListener('click', () => {
    disconnect();
    resetSystem();
    showToast("Force Stop Semua Sesi!", "danger");
    logEvent("Instruktur memicu EMERGENCY SHUTDOWN semua sesi.", "danger");
  });
  
  document.querySelectorAll('.session-force-stop').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const ip = e.target.getAttribute('data-ip');
      showToast(`Menghentikan paksa sesi ${ip}`, "warning");
      logEvent(`Instruktur menghentikan paksa koneksi dari IP: ${ip}`, "warning");
    });
  });
});
