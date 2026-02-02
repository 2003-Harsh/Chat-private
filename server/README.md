# Signaling Server Deployment

This WebSocket signaling server needs to be deployed separately from the Netlify frontend.

## Deployment Options

### Option 1: Railway (Recommended)
1. Go to [Railway.app](https://railway.app)
2. Create a new project
3. Connect your GitHub repository
4. Add a new service and select "Deploy from GitHub repo"
5. Select the `server` directory
6. Railway will auto-detect Node.js and deploy
7. Get the deployment URL and update `VITE_SIGNALING_SERVER_URL` in Netlify

### Option 2: Render
1. Go to [Render.com](https://render.com)
2. Create a new "Web Service"
3. Connect your GitHub repository
4. Set:
   - Build Command: `cd server && npm install`
   - Start Command: `cd server && node server.js`
   - Environment: Node
5. Get the deployment URL and update `VITE_SIGNALING_SERVER_URL` in Netlify

### Option 3: Heroku
1. Install Heroku CLI
2. Run:
   ```bash
   cd server
   heroku create your-app-name
   git subtree push --prefix server heroku main
   ```
3. Get the deployment URL and update `VITE_SIGNALING_SERVER_URL` in Netlify

### Option 4: DigitalOcean App Platform
1. Go to DigitalOcean App Platform
2. Create a new app
3. Select your repository
4. Configure:
   - Type: Web Service
   - Source Directory: `server`
   - Build Command: `npm install`
   - Run Command: `node server.js`
5. Get the deployment URL and update `VITE_SIGNALING_SERVER_URL` in Netlify

## Environment Variables

Set these in your hosting platform:
- `PORT` (optional, defaults to 8080)

## Important Notes

- The server URL must use `wss://` (secure WebSocket) for HTTPS sites
- Update the `VITE_SIGNALING_SERVER_URL` environment variable in Netlify with your server URL
- Example: `wss://your-signaling-server.railway.app` or `wss://your-app.onrender.com`

