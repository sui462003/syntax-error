"""Client CVAT (REST, chỉ đọc). Dùng token API hoặc username/password (đặt trong .env)."""
from __future__ import annotations

import os
import time

import requests

from .pcd import read_chunk_zip
from .vision2d import parse_context_image_payload


class CvatClient:
    def __init__(self, host: str, token: str | None = None, user: str | None = None,
                 password: str | None = None, org: str | None = None):
        self.host = host.rstrip("/")
        self.org = org
        self.s = requests.Session()
        self.token = token
        if token:
            self.s.headers["Authorization"] = f"Token {token}"
        elif user:
            self.s.auth = (user, password or "")

    @classmethod
    def from_env(cls, host: str | None = None, org: str | None = None) -> "CvatClient":
        _load_dotenv()
        return cls(host or os.environ.get("CVAT_HOST", "http://localhost:8080"),
                   os.environ.get("CVAT_TOKEN"), os.environ.get("CVAT_USER"),
                   os.environ.get("CVAT_PASSWORD"), org or os.environ.get("CVAT_ORG"))

    def _get(self, path: str, **params):
        if self.org:
            params.setdefault("org", self.org)
        url = self.host + path
        r = self.s.get(url, params=params, timeout=120)
        if r.status_code == 401 and self.token and self.s.headers.get("Authorization", "").startswith("Token"):
            # CVAT mới có thể dùng token dạng Bearer
            self.s.headers["Authorization"] = f"Bearer {self.token}"
            r = self.s.get(url, params=params, timeout=120)
        if r.status_code in (401, 403):
            raise PermissionError(f"CVAT từ chối ({r.status_code}). Kiểm tra CVAT_TOKEN hoặc CVAT_USER/CVAT_PASSWORD trong .env")
        r.raise_for_status()
        return r

    def job(self, job_id: int) -> dict:
        return self._get(f"/api/jobs/{job_id}").json()

    def task(self, task_id: int) -> dict:
        return self._get(f"/api/tasks/{task_id}").json()

    def annotations(self, job_id: int) -> dict:
        return self._get(f"/api/jobs/{job_id}/annotations").json()

    def labels(self, job_id: int) -> dict:
        out, page = {}, 1
        while True:
            d = self._get("/api/labels", job_id=job_id, page=page, page_size=100).json()
            for l in d["results"]:
                out[l["id"]] = l["name"]
            if not d.get("next"):
                return out
            page += 1

    def meta(self, job_id: int) -> dict:
        return self._get(f"/api/jobs/{job_id}/data/meta").json()

    def point_clouds(self, job_id: int, meta: dict | None = None) -> dict:
        """Trả về {frame tuyệt đối: mảng điểm (N,3)} bằng cách tải các chunk zip của job."""
        meta = meta or self.meta(job_id)
        start, stop, cs = meta["start_frame"], meta["stop_frame"], meta["chunk_size"]
        n_frames = stop - start + 1
        out = {}
        for idx in range((n_frames + cs - 1) // cs):
            for _ in range(30):
                r = self._get(f"/api/jobs/{job_id}/data", type="chunk", quality="compressed", index=idx)
                if r.status_code == 200:
                    break
                time.sleep(2)  # 202 = server đang chuẩn bị chunk
            for k, (_, pts) in enumerate(read_chunk_zip(r.content)):
                out[start + idx * cs + k] = pts
        return out

    def context_images(self, job_id: int, frame: int) -> dict[str, bytes]:
        """Tải ảnh camera 2D (related/context images) của một frame từ CVAT (chỉ đọc)."""
        for _ in range(30):
            r = self._get(
                f"/api/jobs/{job_id}/data",
                type="context_image",
                quality="original",
                number=frame,
            )
            if r.status_code == 200:
                return parse_context_image_payload(r.content)
            time.sleep(2)
        raise TimeoutError(f"CVAT chưa chuẩn bị xong context_image cho frame {frame}")


def _load_dotenv(path: str = ".env"):
    if not os.path.exists(path):
        return
    for line in open(path, encoding="utf-8"):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))
