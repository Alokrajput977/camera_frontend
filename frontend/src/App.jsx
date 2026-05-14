// CameraDashboard.jsx - Updated to connect to Python backend
import React, { useState, useEffect, useRef, useCallback } from 'react';
import './styles.css';

const API_BASE_URL = 'http://localhost:5000/api';

const CameraDashboard = () => {
  const [cameras, setCameras] = useState([]);
  const [newIp, setNewIp] = useState('');
  const [newUsername, setNewUsername] = useState('admin');
  const [newPassword, setNewPassword] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editIp, setEditIp] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamStatus, setStreamStatus] = useState({});

  // Fetch cameras from backend
  const fetchCameras = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/cameras`);
      const data = await response.json();
      setCameras(data);
      
      // Fetch status for each camera
      for (const cam of data) {
        const statusRes = await fetch(`${API_BASE_URL}/cameras/${cam.id}/status`);
        const status = await statusRes.json();
        setStreamStatus(prev => ({ ...prev, [cam.id]: status.online }));
      }
    } catch (err) {
      console.error('Failed to fetch cameras:', err);
      setError('Cannot connect to backend. Make sure server is running on port 5000');
    }
  }, []);

  // Load cameras on mount
  useEffect(() => {
    fetchCameras();
    
    // Poll status every 10 seconds
    const interval = setInterval(fetchCameras, 10000);
    return () => clearInterval(interval);
  }, [fetchCameras]);

  // Validate IP address format
  const isValidIp = (ip) => {
    const ipPattern = /^(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
    return ipPattern.test(ip);
  };

  // Add new camera
  const handleAddCamera = async () => {
    setError('');
    setLoading(true);
    
    if (!newIp.trim()) {
      setError('Please enter camera IP address');
      setLoading(false);
      return;
    }
    
    if (!isValidIp(newIp.trim())) {
      setError('Invalid IP address format (e.g., 192.168.1.100)');
      setLoading(false);
      return;
    }
    
    if (cameras.length >= 30) {
      setError('Maximum 30 cameras allowed');
      setLoading(false);
      return;
    }
    
    try {
      const response = await fetch(`${API_BASE_URL}/cameras`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: Date.now(),
          ip: newIp.trim(),
          username: newUsername.trim(),
          password: newPassword.trim()
        })
      });
      
      if (response.ok) {
        setNewIp('');
        setNewPassword('');
        fetchCameras();
      } else {
        const data = await response.json();
        setError(data.error || 'Failed to add camera');
      }
    } catch (err) {
      setError('Failed to connect to backend');
    } finally {
      setLoading(false);
    }
  };

  // Remove camera
  const handleRemoveCamera = async (id) => {
    try {
      await fetch(`${API_BASE_URL}/cameras/${id}`, { method: 'DELETE' });
      fetchCameras();
    } catch (err) {
      setError('Failed to remove camera');
    }
  };

  // Update camera
  const handleEditSave = async (id) => {
    if (!isValidIp(editIp.trim())) {
      setError('Invalid IP address format');
      return;
    }
    
    try {
      await fetch(`${API_BASE_URL}/cameras/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ip: editIp.trim(),
          username: editUsername.trim(),
          password: editPassword.trim()
        })
      });
      
      setEditingId(null);
      fetchCameras();
    } catch (err) {
      setError('Failed to update camera');
    }
  };

  // Get stream URL
  const getStreamUrl = (cameraId) => {
    return `http://localhost:5000/api/stream/${cameraId}`;
  };

  return (
    <div className="dashboard-container">
      {/* Header */}
      <header className="dashboard-header">
        <div className="header-content">
          <div className="logo-section">
            <div className="camera-icon">
              <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
            </div>
            <div>
              <h1>Surveillance Hub</h1>
              <p>Live IP Camera Streaming • Max 30 Cameras</p>
            </div>
          </div>
          <div className="camera-counter">
            <span>{cameras.length} / 30 Cameras</span>
            {cameras.length > 0 && (
              <button onClick={() => cameras.forEach(c => handleRemoveCamera(c.id))} className="clear-all-btn">
                Clear All
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="main-content">
        {/* Add Camera Form */}
        <div className="add-camera-section">
          <h2 className="section-title">
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Add New Camera
          </h2>
          <div className="form-row">
            <div className="form-group">
              <label>Camera IP Address</label>
              <input
                type="text"
                value={newIp}
                onChange={(e) => setNewIp(e.target.value)}
                placeholder="192.168.1.100"
                className="form-input"
              />
            </div>
            <div className="form-group">
              <label>Username (optional)</label>
              <input
                type="text"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="admin"
                className="form-input"
              />
            </div>
            <div className="form-group">
              <label>Password (optional)</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Camera password"
                className="form-input"
              />
            </div>
            <div>
              <button
                onClick={handleAddCamera}
                disabled={loading || cameras.length >= 30}
                className="add-btn"
              >
                {loading ? 'Adding...' : 'Add Camera'}
              </button>
            </div>
          </div>
          {error && <div className="error-message">⚠️ {error}</div>}
          <div className="info-note">
            💡 Supports RTSP and MJPEG streams. Common formats: rtsp://IP:554/stream1
          </div>
        </div>

        {/* Cameras Grid */}
        {cameras.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">
              <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
            </div>
            <h3>No Cameras Added</h3>
            <p>Add your first IP camera using the form above</p>
          </div>
        ) : (
          <div className="camera-grid">
            {cameras.map((camera, index) => (
              <div key={camera.id} className="camera-card">
                <div className="video-container">
                  {editingId === camera.id ? (
                    <div className="edit-overlay">
                      <input
                        type="text"
                        value={editIp}
                        onChange={(e) => setEditIp(e.target.value)}
                        className="edit-input"
                        placeholder="IP Address"
                      />
                      <input
                        type="text"
                        value={editUsername}
                        onChange={(e) => setEditUsername(e.target.value)}
                        className="edit-input"
                        placeholder="Username"
                      />
                      <input
                        type="password"
                        value={editPassword}
                        onChange={(e) => setEditPassword(e.target.value)}
                        className="edit-input"
                        placeholder="Password"
                      />
                      <div className="edit-actions">
                        <button onClick={() => handleEditSave(camera.id)} className="save-btn">Save</button>
                        <button onClick={() => setEditingId(null)} className="cancel-btn">Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <img
                      src={getStreamUrl(camera.id)}
                      alt={`Camera ${camera.ip}`}
                      className="camera-feed"
                      key={camera.id}
                    />
                  )}
                  <div className="live-badge">
                    <span className={`live-dot ${streamStatus[camera.id] ? '' : 'offline'}`}></span>
                    {streamStatus[camera.id] ? 'LIVE' : 'OFFLINE'}
                  </div>
                  <div className="camera-index">#{index + 1}</div>
                </div>

                <div className="card-footer">
                  <div className="camera-info">
                    <div>
                      <p className="ip-address">{camera.ip}</p>
                      <p className="password-status">
                        {camera.has_password ? '🔒 Password protected' : '🔓 No password'}
                      </p>
                    </div>
                    <div className="card-actions">
                      <button
                        onClick={() => {
                          setEditingId(camera.id);
                          setEditIp(camera.ip);
                          setEditUsername(camera.username || 'admin');
                          setEditPassword('');
                        }}
                        className="icon-btn edit"
                      >
                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                        </svg>
                      </button>
                      <button
                        onClick={() => handleRemoveCamera(camera.id)}
                        className="icon-btn delete"
                      >
                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <footer className="dashboard-footer">
        <p>Connected to Python Backend • RTSP/MJPEG Streaming • Up to 30 cameras</p>
      </footer>
    </div>
  );
};

export default CameraDashboard;