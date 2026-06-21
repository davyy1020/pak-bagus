#!/usr/bin/env python3
"""
Dual-Sided Assembly Line Control Simulator - Local Web Server & Bridge
Menjalankan local HTTP server untuk visualisasi 3D Three.js dan HMI.
"""

import http.server
import socketserver
import os
import sys
import threading
import webbrowser
import json

PORT = 8000
DIRECTORY = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'public')

# Custom HTTP request handler to serve files from the public folder
class MyHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

    def log_message(self, format, *args):
        # Silence default request logging to keep console clean
        pass

def run_http_server():
    socketserver.TCPServer.allow_reuse_address = True
    try:
        with socketserver.TCPServer(("", PORT), MyHandler) as httpd:
            print(f"[OK] Web Server berjalan di http://localhost:{PORT}")
            print(f"[INFO] Menyajikan berkas dari: {DIRECTORY}")
            
            # Open browser automatically
            try:
                webbrowser.open(f"http://localhost:{PORT}")
            except Exception:
                pass
                
            httpd.serve_forever()
    except Exception as e:
        print(f"[EROR] Gagal menjalankan HTTP Web Server: {e}")

# Check for hardware communication packages
hardware_support = False
try:
    from pyModbusTCP.client import ModbusClient
    import websockets
    import asyncio
    hardware_support = True
except ImportError:
    pass

async def ws_handler(websocket, path=None):
    """
    WebSocket server handler to bridge browser requests to Modbus TCP
    """
    print("[WS] Browser terhubung ke gateway.")
    mb_client = None
    polling_task = None
    
    async def poll_modbus(ip, port):
        nonlocal mb_client
        while True:
            try:
                if mb_client and mb_client.is_open:
                    # Read Coils (0: Motor A, 1: Motor B, 2: Merge)
                    coils = mb_client.read_coils(0, 3)
                    if coils:
                        # Send status to browser
                        await websocket.send(json.dumps({
                            'type': 'registers_update',
                            'coils': coils
                        }))
                await asyncio.sleep(0.1) # 100ms polling rate
            except Exception as e:
                print(f"[WS] Polling error: {e}")
                break

    try:
        async for message in websocket:
            data = json.loads(message)
            msg_type = data.get('type')
            
            if msg_type == 'connect':
                ip = data.get('ip')
                port = data.get('port', 502)
                print(f"[MODBUS] Menghubungkan ke ESP32 di {ip}:{port}")
                
                try:
                    mb_client = ModbusClient(host=ip, port=port, auto_open=True, timeout=2.0)
                    connected = mb_client.open()
                    
                    await websocket.send(json.dumps({
                        'type': 'connection_status',
                        'connected': connected,
                        'error': None if connected else "Gagal melakukan handshake Modbus TCP"
                    }))
                except Exception as e:
                    await websocket.send(json.dumps({
                        'type': 'connection_status',
                        'connected': False,
                        'error': str(e)
                    }))
                    
            elif msg_type == 'start_polling':
                if mb_client and mb_client.is_open:
                    print("[WS] Memulai loop polling Modbus.")
                    if not polling_task or polling_task.done():
                        polling_task = asyncio.create_task(poll_modbus(mb_client.host, mb_client.port))
                        
            elif msg_type == 'stop_polling':
                print("[WS] Menghentikan loop polling Modbus.")
                if polling_task:
                    polling_task.cancel()
                    polling_task = None
                    
            elif msg_type == 'write_inputs':
                # Write virtual sensors and stats back to ESP32 coils/registers
                if mb_client and mb_client.is_open:
                    sensors = data.get('sensors', {})
                    # Write coils: 10: Sensor A, 11: Sensor B, 12: Sensor Merge, 13: Error, 14: Pulse
                    for addr_str, val in sensors.items():
                        addr = int(addr_str)
                        mb_client.write_single_coil(addr, bool(val))
                        
                    telemetry = data.get('telemetry', {})
                    # Write holding registers: 10: Success count, 11: Crashes, 12: Stuck
                    for addr_str, val in telemetry.items():
                        addr = int(addr_str)
                        mb_client.write_single_register(addr, int(val))
                        
            elif msg_type == 'reset_plc':
                # Clear coils/registers on reset
                if mb_client and mb_client.is_open:
                    mb_client.write_single_coil(13, False) # Clear error
                    mb_client.write_single_coil(14, False) # Clear pulse
                    
    except Exception as e:
        print(f"[WS] Connection closed: {e}")
    finally:
        if polling_task:
            polling_task.cancel()
        if mb_client:
            mb_client.close()
        print("[WS] Browser terputus.")

def run_ws_server():
    if not hardware_support:
        return
    
    # Run async loop in a separate thread
    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)
    
    start_server = websockets.serve(ws_handler, "localhost", 8080)
    loop.run_until_complete(start_server)
    print("[OK] WebSocket Gateway berjalan di ws://localhost:8080")
    loop.run_forever()

if __name__ == '__main__':
    print("="*60)
    print("      SIMULATOR LINI PERAKITAN DUA SISI - THREE.JS & HMI")
    print("="*60)
    
    if not os.path.exists(DIRECTORY):
        print(f"[EROR] Direktori '{DIRECTORY}' tidak ditemukan. Pastikan berkas frontend lengkap.")
        sys.exit(1)
        
    # Start HTTP Server thread
    http_thread = threading.Thread(target=run_http_server, daemon=True)
    http_thread.start()
    
    if hardware_support:
        print("[INFO] Pustaka Modbus & WebSocket terdeteksi. Fitur Koneksi ESP32 Aktif.")
        try:
            run_ws_server()
        except KeyboardInterrupt:
            print("\n[INFO] Menghentikan simulator...")
    else:
        print("[PERINGATAN] Modbus/WebSockets tidak terpasang. Simulator hanya berjalan offline.")
        print("[TIPS] Untuk mengaktifkan koneksi ke ESP32, jalankan perintah:")
        print("       pip install pyModbusTCP websockets")
        print("\nTekan Ctrl+C untuk menghentikan server web...")
        try:
            while True:
                import time
                time.sleep(1)
        except KeyboardInterrupt:
            print("\n[INFO] Menghentikan simulator...")
