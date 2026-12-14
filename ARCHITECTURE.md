# SWAH.IN MERN Stack Architecture

## Overview

This project has been restructured into a proper **MERN stack** with:
- **Backend**: Express + MongoDB API server (backend/)
- **Frontend**: Static HTML/CSS/JS frontend with proxying (frontend/)
- **Single Command Runner**: `node run.js` starts both servers

## Directory Structure

```
swah-store/
├── backend/          # Express API (backend)
│   ├── server.js     # Express app (110 lines, CORS-enabled)
│   ├── package.json  # backend dependencies
│   └── ...           # All backend files
├── frontend/         # Static frontend with dev server (frontend/)
│   ├── server.js     # Node static+proxy server (dependency-free)
│   ├── package.json  # frontend scripts
│   └── ...           # All frontend files
├── run.js            # Single command to start both servers
├── package.json      # Root scripts
└── ...               # All other files
```

## Key Components

### Backend (backend/)
- **server.js**: Express app with:
  - CORS middleware (for frontend proxy)
  - Session management
  - Google OAuth (passport.js)
  - API routes for all business logic
- **models/**: Mongoose schemas (User, Order)
- **utils/**: Shared utilities (catalog.js, emailService.js)
- **middleware/**: Auth guards (auth.js), file uploads (upload.js)

### Frontend (frontend/)
- **server.js**: Node.js dev server that:
  - Serves static files (HTML, CSS, JS, images)
  - Proxies API calls to backend (`/api`, `/js/products.js`, `/uploads`)
  - No third-party dependencies (uses only Node built-ins)
- **package.json**: Scripts for dev server
- **All static files**: HTML, CSS, JS, images in frontend/

### Single Command Runner (run.js)
- Starts both servers simultaneously
- Keeps both alive
- Handles shutdown gracefully
- Uses only Node's built-in `child_process`

## Data Flow

1. **Frontend** (http://localhost:5200) serves static files
2. **Frontend** makes API calls to `/api/...` which are proxied to backend
3. **Backend** (http://localhost:3100) serves API routes and static files
4. **Backend** connects to MongoDB for persistent data
5. **Admin panel** (`/admin.html`) uses the same API as the storefront

## Development Workflow

1. `npm install` → installs both backend and frontend dependencies
2. `npm run dev` → starts both servers with one command
3. Open `http://localhost:5200` → view and interact with the storefront
4. All API calls are dynamically proxied to the backend

## ✅ Benefits of This Structure

- **Testable**: Backend services are isolated from frontend
- **Maintainable**: Clear separation of concerns
- **Scalable**: Frontend and backend can evolve independently
- **Production-ready**: Same codebase works in production
- **Single command**: `node run.js` starts everything

## 📁 Files That Were Moved/Created

- All HTML/CSS/JS/images → frontend/
- All server-side files → backend/
- Created new `server.js` files in both directories
- Created `run.js` for single command execution
- Updated `package.json` scripts for both parts
- Updated `.gitignore` to handle new structure
- Created `ARCHITECTURE.md` for documentation