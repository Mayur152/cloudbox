import docker
from docker.errors import DockerException


class DockerManager:
    def __init__(self):
        self.client = None
        self._connect()

    def _connect(self):
        try:
            self.client = docker.from_env()
            self.client.ping()
        except DockerException:
            self.client = None

    def is_connected(self) -> bool:
        if self.client is None:
            self._connect()
        if self.client is None:
            return False
        try:
            self.client.ping()
            return True
        except DockerException:
            self.client = None
            return False

    def _format_container(self, c) -> dict:
        ports = {}
        raw_ports = c.attrs.get("NetworkSettings", {}).get("Ports") or {}
        for k, v in raw_ports.items():
            if v:
                ports[k] = f"{v[0].get('HostIp', '')}:{v[0].get('HostPort', '')}"
            else:
                ports[k] = None

        host_cfg = c.attrs.get("HostConfig", {})
        mem_limit_bytes = host_cfg.get("Memory") or 0
        nano_cpus = host_cfg.get("NanoCpus") or 0

        return {
            "id": c.short_id,
            "full_id": c.id,
            "name": c.name,
            "image": c.image.tags[0] if c.image.tags else (c.attrs.get("Config", {}).get("Image") or "unknown"),
            "status": c.status,
            "created": c.attrs.get("Created", ""),
            "ports": ports,
            "mem_limit_mb": round(mem_limit_bytes / (1024 * 1024)) if mem_limit_bytes else 0,
            "cpu_limit": round(nano_cpus / 1e9, 2) if nano_cpus else 0,
        }

    def list_containers(self) -> list[dict]:
        if not self.is_connected():
            raise RuntimeError("Docker Desktop is not running or unreachable.")
        containers = self.client.containers.list(all=True)
        return [self._format_container(c) for c in containers]

    def create_container(
        self,
        image: str,
        name: str | None = None,
        cpu_limit: float = 0.5,
        mem_limit_mb: int = 256,
        ports: dict | None = None,
        command: str | None = None,
        env: dict | None = None,
    ) -> dict:
        if not self.is_connected():
            raise RuntimeError("Docker Desktop is not running or unreachable.")
        nano_cpus = int(cpu_limit * 1e9) if cpu_limit and cpu_limit > 0 else 0
        mem_limit = f"{int(mem_limit_mb)}m" if mem_limit_mb and mem_limit_mb > 0 else None

        kwargs = {
            "image": image,
            "detach": True,
            "name": name or None,
            "ports": ports or {},
            "command": command or None,
            "environment": env or None,
        }
        if nano_cpus:
            kwargs["nano_cpus"] = nano_cpus
        if mem_limit:
            kwargs["mem_limit"] = mem_limit

        container = self.client.containers.run(**kwargs)
        container.reload()
        return self._format_container(container)

    def perform_action(self, container_id: str, action: str) -> dict:
        if not self.is_connected():
            raise RuntimeError("Docker Desktop is not running or unreachable.")
        c = self.client.containers.get(container_id)
        if action == "start":
            c.start()
        elif action == "stop":
            c.stop(timeout=5)
        elif action == "restart":
            c.restart(timeout=5)
        elif action == "remove":
            c.remove(force=True)
            return {"status": "removed", "id": container_id}
        else:
            raise ValueError(f"Unsupported action: {action}")
        c.reload()
        return self._format_container(c)

    def exec_command(self, container_id: str, cmd: str) -> dict:
        if not self.is_connected():
            raise RuntimeError("Docker Desktop is not running or unreachable.")
        c = self.client.containers.get(container_id)
        if c.status != "running":
            raise RuntimeError("Container must be running to execute commands.")
        res = c.exec_run(["sh", "-c", cmd], demux=False)
        output = res.output.decode("utf-8", errors="replace") if res.output else ""
        return {"exit_code": res.exit_code, "output": output}

    def list_images(self) -> list[dict]:
        if not self.is_connected():
            raise RuntimeError("Docker Desktop is not running or unreachable.")
        images = self.client.images.list()
        result = []
        for img in images:
            tags = img.tags or ["<none>:<none>"]
            size_mb = round((img.attrs.get("Size") or 0) / (1024 * 1024), 1)
            result.append({
                "id": img.short_id.replace("sha256:", ""),
                "tags": tags,
                "size_mb": size_mb,
            })
        return result

    def prune_system(self) -> dict:
        if not self.is_connected():
            raise RuntimeError("Docker Desktop is not running or unreachable.")
        c_res = self.client.containers.prune()
        i_res = self.client.images.prune(filters={"dangling": True})
        reclaimed_bytes = (c_res.get("SpaceReclaimed") or 0) + (i_res.get("SpaceReclaimed") or 0)
        return {
            "containers_deleted": len(c_res.get("ContainersDeleted") or []),
            "images_deleted": len(i_res.get("ImagesDeleted") or []),
            "reclaimed_mb": round(reclaimed_bytes / (1024 * 1024), 2),
        }

    def get_stats(self, container_id: str) -> dict:
        if not self.is_connected():
            raise RuntimeError("Docker Desktop is not running or unreachable.")
        c = self.client.containers.get(container_id)
        if c.status != "running":
            return {"cpu_percent": 0.0, "mem_used_mb": 0.0, "mem_limit_mb": 0.0, "mem_percent": 0.0}

        stats = c.stats(stream=False)
        cpu_delta = (
            stats["cpu_stats"]["cpu_usage"]["total_usage"]
            - stats["precpu_stats"]["cpu_usage"]["total_usage"]
        )
        system_delta = (
            stats["cpu_stats"].get("system_cpu_usage", 0)
            - stats["precpu_stats"].get("system_cpu_usage", 0)
        )
        num_cpus = stats["cpu_stats"].get("online_cpus") or len(
            stats["cpu_stats"]["cpu_usage"].get("percpu_usage") or [1]
        )
        cpu_percent = (cpu_delta / system_delta) * num_cpus * 100.0 if system_delta > 0 and cpu_delta > 0 else 0.0

        mem_used = stats["memory_stats"].get("usage", 0)
        mem_limit = stats["memory_stats"].get("limit", 1)
        mem_percent = (mem_used / mem_limit) * 100.0 if mem_limit else 0.0

        return {
            "cpu_percent": round(cpu_percent, 2),
            "mem_used_mb": round(mem_used / (1024 * 1024), 1),
            "mem_limit_mb": round(mem_limit / (1024 * 1024), 1),
            "mem_percent": round(mem_percent, 2),
        }

    def get_container_obj(self, container_id: str):
        if not self.is_connected():
            raise RuntimeError("Docker Desktop is not running or unreachable.")
        return self.client.containers.get(container_id)


manager = DockerManager()
