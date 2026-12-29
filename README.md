# CloudBox - Self-Hosted Docker Container & Live Log Manager

A lightweight, web-based Docker control panel that provisions, monitors, and manages isolated containers with Linux cgroup resource limits and real-time WebSocket log streaming.

## Features
- **Container Lifecycle Control:** One-click start, stop, restart, and remove operations via the Python Docker SDK.
- **Resource Limits (cgroups):** Enforce explicit CPU core and RAM (MB) caps when deploying containers.
- **Live Log Streaming:** Real-time stdout/stderr streaming directly in the browser over WebSockets (/ws/logs/{id}).
- **Live Resource Stats:** Periodic CPU and memory usage telemetry per container.
- **Containerized Stack:** Multi-stage Dockerfiles and docker-compose.yml for self-hosted deployment.
- **CI/CD Pipeline:** GitHub Actions workflow validating backend syntax, building the React frontend, and building Docker images on every push to main.

## Tech Stack
- **Backend:** Python 3.12, FastAPI, Uvicorn, Docker SDK (docker), WebSockets
- **Frontend:** React, Vite, Tailwind CSS v4, Lucide Icons
- **DevOps:** Docker, Docker Compose, GitHub Actions

## Quick Start (Local)
1. Backend: cd backend -> activate venv -> pip install -r requirements.txt -> uvicorn main:app --reload --port 8001
2. Frontend: cd frontend -> npm install -> npm run dev
3. Open http://localhost:5173 (with Docker Desktop running).

## Run with Docker Compose
Run: docker compose up --build
- Frontend: http://localhost:3000
- Backend API: http://localhost:8001/api/health
