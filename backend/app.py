# app.py - Backend server for IP camera streaming
from flask import Flask, Response, request, jsonify, send_from_directory
from flask_cors import CORS
import cv2
import numpy as np
import threading
import time
from collections import defaultdict
import base64
import urllib.request
import ssl

app = Flask(__name__)
CORS(app)

# Store camera configurations
cameras = {}
camera_streams = {}
stream_locks = defaultdict(threading.Lock)

# Camera class to handle streaming
class IPCamera:
    def __init__(self, camera_id, ip, username='admin', password=''):
        self.camera_id = camera_id
        self.ip = ip
        self.username = username
        self.password = password
        self.cap = None
        self.last_frame = None
        self.last_access = time.time()
        self.is_streaming = False
        self.stream_thread = None
        self.error_count = 0
        
    def get_stream_url(self):
        """Generate RTSP or MJPEG URL based on camera type"""
        if self.password:
            # Common RTSP URL formats
            urls = [
                f"rtsp://{self.username}:{self.password}@{self.ip}:554/stream1",
                f"rtsp://{self.username}:{self.password}@{self.ip}:554/h264",
                f"rtsp://{self.username}:{self.password}@{self.ip}:554/onvif1",
                f"rtsp://{self.username}:{self.password}@{self.ip}:554/11",
                f"http://{self.username}:{self.password}@{self.ip}/mjpeg/video.mjpg",
                f"http://{self.username}:{self.password}@{self.ip}/video",
            ]
        else:
            urls = [
                f"rtsp://{self.ip}:554/stream1",
                f"http://{self.ip}/mjpeg/video.mjpg",
            ]
        return urls
    
    def start_stream(self):
        """Start capturing video from IP camera"""
        if self.is_streaming:
            return
        
        self.is_streaming = True
        self.stream_thread = threading.Thread(target=self._capture_frames, daemon=True)
        self.stream_thread.start()
    
    def _capture_frames(self):
        """Background thread to capture frames from camera"""
        urls = self.get_stream_url()
        cap = None
        
        for url in urls:
            try:
                cap = cv2.VideoCapture(url)
                if cap.isOpened():
                    print(f"Connected to camera {self.camera_id} using {url}")
                    break
            except:
                continue
        
        if not cap or not cap.isOpened():
            print(f"Failed to connect to camera {self.camera_id}")
            return
        
        while self.is_streaming:
            try:
                ret, frame = cap.read()
                if ret:
                    self.last_frame = frame
                    self.last_access = time.time()
                    self.error_count = 0
                else:
                    self.error_count += 1
                    if self.error_count > 10:
                        print(f"Camera {self.camera_id} disconnected, reconnecting...")
                        break
                time.sleep(0.033)  # ~30 FPS
            except Exception as e:
                print(f"Error reading camera {self.camera_id}: {e}")
                time.sleep(1)
        
        cap.release()
        self.is_streaming = False
        self.cap = None
    
    def get_frame(self):
        """Get current frame as JPEG"""
        if self.last_frame is not None:
            _, buffer = cv2.imencode('.jpg', self.last_frame, [cv2.IMWRITE_JPEG_QUALITY, 70])
            return buffer.tobytes()
        return None
    
    def stop_stream(self):
        """Stop the camera stream"""
        self.is_streaming = False
        if self.stream_thread:
            self.stream_thread.join(timeout=2)

# In-memory storage (replace with database in production)
camera_configs = {}

@app.route('/api/cameras', methods=['GET'])
def get_cameras():
    """Get all camera configurations"""
    camera_list = []
    for cam_id, config in camera_configs.items():
        camera_list.append({
            'id': cam_id,
            'ip': config['ip'],
            'has_password': bool(config.get('password', '')),
            'is_online': cam_id in camera_streams and camera_streams[cam_id].is_streaming
        })
    return jsonify(camera_list)

@app.route('/api/cameras', methods=['POST'])
def add_camera():
    """Add a new camera"""
    data = request.json
    camera_id = data.get('id', int(time.time()))
    ip = data.get('ip')
    username = data.get('username', 'admin')
    password = data.get('password', '')
    
    if not ip:
        return jsonify({'error': 'IP address is required'}), 400
    
    # Store camera config
    camera_configs[camera_id] = {
        'id': camera_id,
        'ip': ip,
        'username': username,
        'password': password,
        'added_at': time.time()
    }
    
    # Initialize camera stream
    camera = IPCamera(camera_id, ip, username, password)
    camera_streams[camera_id] = camera
    camera.start_stream()
    
    return jsonify({'success': True, 'camera_id': camera_id}), 201

@app.route('/api/cameras/<int:camera_id>', methods=['PUT'])
def update_camera(camera_id):
    """Update camera configuration"""
    data = request.json
    
    if camera_id not in camera_configs:
        return jsonify({'error': 'Camera not found'}), 404
    
    # Stop existing stream
    if camera_id in camera_streams:
        camera_streams[camera_id].stop_stream()
        del camera_streams[camera_id]
    
    # Update config
    camera_configs[camera_id].update({
        'ip': data.get('ip', camera_configs[camera_id]['ip']),
        'username': data.get('username', camera_configs[camera_id].get('username', 'admin')),
        'password': data.get('password', camera_configs[camera_id].get('password', ''))
    })
    
    # Restart stream
    config = camera_configs[camera_id]
    camera = IPCamera(camera_id, config['ip'], config['username'], config['password'])
    camera_streams[camera_id] = camera
    camera.start_stream()
    
    return jsonify({'success': True})

@app.route('/api/cameras/<int:camera_id>', methods=['DELETE'])
def delete_camera(camera_id):
    """Delete a camera"""
    if camera_id in camera_configs:
        del camera_configs[camera_id]
    
    if camera_id in camera_streams:
        camera_streams[camera_id].stop_stream()
        del camera_streams[camera_id]
    
    return jsonify({'success': True})

@app.route('/api/stream/<int:camera_id>')
def video_stream(camera_id):
    """MJPEG stream endpoint for a specific camera"""
    def generate():
        if camera_id not in camera_streams:
            # Return error frame
            error_img = np.zeros((480, 640, 3), dtype=np.uint8)
            cv2.putText(error_img, f"Camera {camera_id} not found", (50, 240), 
                       cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 0, 255), 2)
            _, buffer = cv2.imencode('.jpg', error_img)
            yield (b'--frame\r\n'
                   b'Content-Type: image/jpeg\r\n\r\n' + buffer.tobytes() + b'\r\n')
            return
        
        camera = camera_streams[camera_id]
        
        # Start stream if not already
        if not camera.is_streaming:
            camera.start_stream()
        
        while True:
            frame = camera.get_frame()
            if frame is None:
                # Return offline frame
                offline_img = np.zeros((480, 640, 3), dtype=np.uint8)
                cv2.putText(offline_img, f"Camera {camera_id} - OFFLINE", (50, 240), 
                           cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 165, 0), 2)
                cv2.putText(offline_img, f"IP: {camera.ip}", (50, 280), 
                           cv2.FONT_HERSHEY_SIMPLEX, 0.5, (200, 200, 200), 1)
                _, buffer = cv2.imencode('.jpg', offline_img)
                yield (b'--frame\r\n'
                       b'Content-Type: image/jpeg\r\n\r\n' + buffer.tobytes() + b'\r\n')
            else:
                yield (b'--frame\r\n'
                       b'Content-Type: image/jpeg\r\n\r\n' + frame + b'\r\n')
            
            time.sleep(0.05)  # 20 FPS for stream
    
    return Response(generate(),
                   mimetype='multipart/x-mixed-replace; boundary=frame')

@app.route('/api/cameras/<int:camera_id>/status', methods=['GET'])
def camera_status(camera_id):
    """Get camera online/offline status"""
    if camera_id in camera_streams:
        camera = camera_streams[camera_id]
        is_online = camera.last_frame is not None and (time.time() - camera.last_access) < 5
        return jsonify({
            'online': is_online,
            'last_seen': camera.last_access
        })
    return jsonify({'online': False})

if __name__ == '__main__':
    print("=" * 50)
    print("Camera Streaming Backend Server")
    print("=" * 50)
    print("Server running at: http://localhost:5000")
    print("\nAPI Endpoints:")
    print("  GET  /api/cameras        - List all cameras")
    print("  POST /api/cameras        - Add new camera")
    print("  PUT  /api/cameras/<id>   - Update camera")
    print("  DELETE /api/cameras/<id> - Delete camera")
    print("  GET  /api/stream/<id>    - MJPEG stream")
    print("=" * 50)
    app.run(host='0.0.0.0', port=5000, debug=True, threaded=True)