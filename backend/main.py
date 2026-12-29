import asyncio
from typing import Optional
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from docker.errors import NotFound, APIError, ImageNotFound

from docker_mgr import manager

app = FastAPI(title="CloudBox Container Manager", version="1.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class CreateContainerRequest(BaseModel):
    image: str
    name: Optional[str] = None
    cpu_limit: float = 0.5
    mem_limit_mb: int = 256
    host_port: Optional[int] = None
    container_port: Optional[int] = None
    command: Optional[str] = None
    env: Optional[dict[str, str]] = None


class ExecRequest(BaseModel):
    command: str


@app.get("/api/health")
def health():
    return {"status": "online", "docker_connected": manager.is_connected()}


@app.get("/api/containers")
def list_containers():
    try:
        return {"containers": manager.list_containers()}
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@app.post("/api/containers")
def create_container(req: CreateContainerRequest):
    ports = None
    if req.host_port and req.container_port:
        ports = {f"{req.container_port}/tcp": req.host_port}
    try:
        created = manager.create_container(
            image=req.image.strip(),
            name=req.name.strip() if req.name else None,
            cpu_limit=req.cpu_limit,
            mem_limit_mb=req.mem_limit_mb,
            ports=ports,
            command=req.command.strip() if req.command else None,
            env=req.env,
        )
        return {"container": created}
    except ImageNotFound as e:
        raise HTTPException(status_code=404, detail=f"Image not found: {e}")
    except APIError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@app.post("/api/containers/{container_id}/exec")
def container_exec(container_id: str, req: ExecRequest):
    if not req.command.strip():
        raise HTTPException(status_code=400, detail="Command cannot be empty.")
    try:
        return manager.exec_command(container_id, req.command.strip())
    except NotFound:
        raise HTTPException(status_code=404, detail="Container not found.")
    except RuntimeError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/api/containers/{container_id}/{action}")
def container_action(container_id: str, action: str):
    if action not in {"start", "stop", "restart", "remove"}:
        raise HTTPException(status_code=400, detail="Invalid action.")
    try:
        result = manager.perform_action(container_id, action)
        return {"result": result}
    except NotFound:
        raise HTTPException(status_code=404, detail="Container not found.")
    except APIError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@app.get("/api/images")
def list_images():
    try:
        return {"images": manager.list_images()}
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@app.post("/api/system/prune")
def prune_system():
    try:
        return manager.prune_system()
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@app.get("/api/containers/{container_id}/stats")
def container_stats(container_id: str):
    try:
        return manager.get_stats(container_id)
    except NotFound:
        raise HTTPException(status_code=404, detail="Container not found.")
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@app.websocket("/ws/logs/{container_id}")
async def stream_logs(websocket: WebSocket, container_id: str):
    await websocket.accept()
    loop = asyncio.get_running_loop()
    try:
        c = manager.get_container_obj(container_id)
        log_stream = c.logs(stream=True, follow=True, tail=80)

        def read_next():
            try:
                return next(log_stream)
            except StopIteration:
                return None

        while True:
            chunk = await loop.run_in_executor(None, read_next)
            if chunk is None:
                break
            await websocket.send_text(chunk.decode("utf-8", errors="replace"))
    except WebSocketDisconnect:
        pass
    except Exception as e:
        try:
            await websocket.send_text(f"[CloudBox Error] {e}\n")
        except Exception:
            pass
    finally:
        try:
            await websocket.close()
        except Exception:
            pass
