import { WebSocketServer } from 'ws';

// WebSocket signaling server for WebRTC connection setup
// This server ONLY handles signaling (offer/answer/ICE candidates)
// It does NOT store or relay chat messages

const PORT = process.env.PORT || 8080;
const ADMIN_USER_ID = 'admin'; // Hardcoded admin user ID
const wss = new WebSocketServer({ port: PORT });

// Store active connections by user ID
const connections = new Map();

// Store user credentials (in-memory only, no database)
// Format: { username: { password: 'hashed', userId: 'user1', faceUnlockEnabled: false } }
const userCredentials = new Map();

// Admin credentials (default: admin/admin)
// In production, change this!
userCredentials.set('admin', {
  password: 'admin', // In production, use proper password hashing!
  userId: ADMIN_USER_ID,
  faceUnlockEnabled: false
});

// Store allowed users (in-memory only, no database)
// Admin is always allowed
const allowedUsers = new Set([ADMIN_USER_ID]);

console.log(`Signaling server running on port ${PORT}`);
console.log(`Admin user ID: ${ADMIN_USER_ID}`);

wss.on('connection', (ws, req) => {
  let userId = null;

  // Handle incoming messages from clients
  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message.toString());
      
      // Handle login
      if (data.type === 'login') {
        const { username, password } = data;
        
        if (!username || !password) {
          ws.send(JSON.stringify({ 
            type: 'login-error', 
            message: 'Username and password are required' 
          }));
          return;
        }

        const user = userCredentials.get(username);
        
        if (!user || user.password !== password) {
          ws.send(JSON.stringify({ 
            type: 'login-error', 
            message: 'Invalid username or password' 
          }));
          return;
        }

        userId = user.userId;
        connections.set(userId, ws);
        console.log(`User ${username} (${userId}) logged in`);

        // Notify user of successful login
        ws.send(JSON.stringify({ 
          type: 'login-success', 
          userId,
          username,
          isAdmin: userId === ADMIN_USER_ID,
          faceRegistered: user.faceRegistered || false,
          allowedUsers: Array.from(allowedUsers)
        }));

        // Notify all users about the updated user list
        broadcastUserList();
      }
      // Handle user registration (for WebRTC signaling after login)
      else if (data.type === 'register') {
        // Check if user is allowed (admin is always allowed)
        if (data.userId !== ADMIN_USER_ID && !allowedUsers.has(data.userId)) {
          ws.send(JSON.stringify({ 
            type: 'error', 
            message: 'Invalid user ID. You are not authorized to connect.' 
          }));
          ws.close();
          return;
        }

        userId = data.userId;
        connections.set(userId, ws);
        console.log(`User ${userId} connected for signaling`);

        // Notify user of successful registration
        ws.send(JSON.stringify({ 
          type: 'registered', 
          userId,
          isAdmin: userId === ADMIN_USER_ID,
          allowedUsers: Array.from(allowedUsers)
        }));

        // Notify all users about the updated user list
        broadcastUserList();
      }
      // Handle admin actions: add user with credentials
      else if (data.type === 'admin-add-user' && userId === ADMIN_USER_ID) {
        const { username, password, userId: newUserId } = data;
        
        if (!username || !password || !newUserId) {
          ws.send(JSON.stringify({ 
            type: 'admin-action-error', 
            message: 'Username, password, and user ID are required' 
          }));
          return;
        }

        if (newUserId === ADMIN_USER_ID) {
          ws.send(JSON.stringify({ 
            type: 'admin-action-error', 
            message: 'Cannot add admin user' 
          }));
          return;
        }

        if (userCredentials.has(username)) {
          ws.send(JSON.stringify({ 
            type: 'admin-action-error', 
            message: 'Username already exists' 
          }));
          return;
        }

        // Limit to maximum 2 users (excluding admin)
        const regularUsers = Array.from(userCredentials.values())
          .filter(user => user.userId !== ADMIN_USER_ID);
        
        if (regularUsers.length >= 2) {
          ws.send(JSON.stringify({ 
            type: 'admin-action-error', 
            message: 'Maximum 2 users allowed. Please remove a user first.' 
          }));
          return;
        }

        // Add user credentials
        userCredentials.set(username, {
          password: password, // In production, hash this!
          userId: newUserId,
          faceRegistered: false // Track if face is registered
        });

        allowedUsers.add(newUserId);
        console.log(`Admin added user: ${username} (${newUserId})`);
        broadcastUserList();
        ws.send(JSON.stringify({ 
          type: 'admin-action-success', 
          action: 'add-user',
          username,
          userId: newUserId 
        }));
      }
      // Handle admin actions: remove user
      else if (data.type === 'admin-remove-user' && userId === ADMIN_USER_ID) {
        const { username, userId: removeUserId } = data;
        
        if (!removeUserId || removeUserId === ADMIN_USER_ID) {
          ws.send(JSON.stringify({ 
            type: 'admin-action-error', 
            message: 'Cannot remove admin user' 
          }));
          return;
        }

        // Remove from credentials
        if (username) {
          userCredentials.delete(username);
        } else {
          // Find username by userId
          for (const [uname, user] of userCredentials.entries()) {
            if (user.userId === removeUserId) {
              userCredentials.delete(uname);
              break;
            }
          }
        }

        allowedUsers.delete(removeUserId);
        console.log(`Admin removed user: ${removeUserId}`);
        
        // Disconnect the user if they're connected
        const userConnection = connections.get(removeUserId);
        if (userConnection) {
          userConnection.send(JSON.stringify({ 
            type: 'kicked',
            message: 'You have been removed by admin'
          }));
          userConnection.close();
          connections.delete(removeUserId);
        }
        
        broadcastUserList();
        ws.send(JSON.stringify({ 
          type: 'admin-action-success', 
          action: 'remove-user',
          userId: removeUserId 
        }));
      }
      // Handle face registration confirmation
      else if (data.type === 'face-registered' && userId) {
        // Find user by userId and mark face as registered
        for (const [username, user] of userCredentials.entries()) {
          if (user.userId === userId) {
            user.faceRegistered = true;
            console.log(`User ${userId} registered their face`);
            ws.send(JSON.stringify({ 
              type: 'face-registration-confirmed', 
              success: true 
            }));
            break;
          }
        }
      }
      // Handle get user list request (with credentials info for admin)
      else if (data.type === 'get-user-list' && userId === ADMIN_USER_ID) {
        const usersList = Array.from(userCredentials.entries()).map(([username, user]) => ({
          username,
          userId: user.userId,
          faceRegistered: user.faceRegistered || false
        }));
        
        ws.send(JSON.stringify({ 
          type: 'user-list', 
          users: usersList,
          allowedUsers: Array.from(allowedUsers),
          connectedUsers: Array.from(connections.keys())
        }));
      }
      // Handle get user list request
      else if (data.type === 'get-user-list' && userId === ADMIN_USER_ID) {
        ws.send(JSON.stringify({ 
          type: 'user-list', 
          allowedUsers: Array.from(allowedUsers),
          connectedUsers: Array.from(connections.keys())
        }));
      }
      // Handle WebRTC signaling messages (offer, answer, ICE candidates)
      else if (data.type === 'signal' && userId) {
        const targetUserId = data.targetUserId;
        const targetConnection = connections.get(targetUserId);

        if (targetConnection && targetConnection.readyState === WebSocket.OPEN) {
          // Relay the signaling message to the target user
          targetConnection.send(JSON.stringify({
            type: 'signal',
            fromUserId: userId,
            signal: data.signal
          }));
        } else {
          ws.send(JSON.stringify({ 
            type: 'error', 
            message: `User ${targetUserId} is not connected` 
          }));
        }
      }
    } catch (error) {
      console.error('Error handling message:', error);
      ws.send(JSON.stringify({ 
        type: 'error', 
        message: 'Invalid message format' 
      }));
    }
  });

  // Handle client disconnection
  ws.on('close', () => {
    if (userId) {
      connections.delete(userId);
      console.log(`User ${userId} disconnected`);
      
      // Notify remaining users
      connections.forEach((conn) => {
        conn.send(JSON.stringify({ 
          type: 'user-disconnected', 
          userId 
        }));
      });
    }
  });

  // Handle errors
  ws.on('error', (error) => {
    console.error('WebSocket error:', error);
  });
});

/**
 * Broadcast updated user list to all connected clients
 */
function broadcastUserList() {
  const userListMessage = JSON.stringify({
    type: 'user-list-updated',
    allowedUsers: Array.from(allowedUsers),
    connectedUsers: Array.from(connections.keys())
  });
  
  connections.forEach((conn) => {
    if (conn.readyState === WebSocket.OPEN) {
      conn.send(userListMessage);
    }
  });
}

