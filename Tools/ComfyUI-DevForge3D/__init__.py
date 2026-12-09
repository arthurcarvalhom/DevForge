from __future__ import annotations

import os
from typing import Any

import numpy as np
import trimesh
from folder_paths import get_output_directory, get_save_image_path


class DevForgeSaveMeshGLB:
    """Export a TripoSR mesh as a GLB file for DevForge."""

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "mesh": ("MESH",),
                "filename_prefix": (
                    "STRING",
                    {"default": "DevForge/asset-3d", "multiline": False},
                ),
            }
        }

    RETURN_TYPES = ()
    FUNCTION = "save"
    OUTPUT_NODE = True
    CATEGORY = "DevForge/3D Local"

    @staticmethod
    def _to_numpy(value: Any) -> np.ndarray:
        if hasattr(value, "detach"):
            value = value.detach().cpu().numpy()
        return np.asarray(value)

    def save(self, mesh, filename_prefix="DevForge/asset-3d"):
        scene = trimesh.Scene()
        transform = np.asarray(
            [
                [1.0, 0.0, 0.0, 0.0],
                [0.0, 0.0, 1.0, 0.0],
                [0.0, -1.0, 0.0, 0.0],
                [0.0, 0.0, 0.0, 1.0],
            ],
            dtype=np.float32,
        )

        # The compatible node on ComfyUI 0.3.x returns trimesh objects.
        if isinstance(mesh, trimesh.Trimesh):
            mesh_items = [mesh]
        elif isinstance(mesh, (list, tuple)) and all(
            isinstance(item, trimesh.Trimesh) for item in mesh
        ):
            mesh_items = list(mesh)
        else:
            mesh_items = None

        if mesh_items is not None:
            for index, source_mesh in enumerate(mesh_items):
                if len(source_mesh.vertices) == 0 or len(source_mesh.faces) == 0:
                    continue
                current_mesh = source_mesh.copy()
                current_mesh.apply_transform(transform)
                scene.add_geometry(current_mesh, node_name=f"asset_{index}")
        else:
            # Keep compatibility with the tensor MESH object used by newer ComfyUI.
            vertices = self._to_numpy(mesh.vertices)
            faces = self._to_numpy(mesh.faces)
            if vertices.ndim == 2:
                vertices = vertices[None, ...]
            if faces.ndim == 2:
                faces = faces[None, ...]

            vertex_colors_value = getattr(mesh, "vertex_colors", None)
            vertex_colors = self._to_numpy(vertex_colors_value) if vertex_colors_value is not None else None
            if vertex_colors is not None and vertex_colors.ndim == 2:
                vertex_colors = vertex_colors[None, ...]

            vertex_counts_value = getattr(mesh, "vertex_counts", None)
            face_counts_value = getattr(mesh, "face_counts", None)
            vertex_counts = self._to_numpy(vertex_counts_value).reshape(-1) if vertex_counts_value is not None else None
            face_counts = self._to_numpy(face_counts_value).reshape(-1) if face_counts_value is not None else None

            for index in range(int(vertices.shape[0])):
                vertex_count = int(vertex_counts[index]) if vertex_counts is not None and index < len(vertex_counts) else vertices.shape[1]
                face_count = int(face_counts[index]) if face_counts is not None and index < len(face_counts) else faces.shape[1]
                current_vertices = np.asarray(vertices[index, :vertex_count], dtype=np.float32)
                current_faces = np.asarray(faces[index, :face_count], dtype=np.int64)
                if current_vertices.size == 0 or current_faces.size == 0:
                    continue

                kwargs = {}
                if vertex_colors is not None:
                    colors = np.asarray(vertex_colors[index, :vertex_count])
                    if colors.shape[0] == current_vertices.shape[0] and colors.ndim == 2 and colors.shape[1] in (3, 4):
                        kwargs["vertex_colors"] = colors

                current_mesh = trimesh.Trimesh(
                    vertices=current_vertices,
                    faces=current_faces,
                    process=False,
                    **kwargs,
                )
                current_mesh.apply_transform(transform)
                scene.add_geometry(current_mesh, node_name=f"asset_{index}")

        if not scene.geometry:
            raise RuntimeError("O TripoSR terminou, mas não produziu uma malha 3D válida.")

        output_folder, filename, counter, subfolder, _ = get_save_image_path(
            filename_prefix or "DevForge/asset-3d",
            get_output_directory(),
        )
        output_name = f"{filename}_{counter:05}_.glb"
        output_path = os.path.join(output_folder, output_name)
        scene.export(output_path, file_type="glb")

        return {
            "ui": {
                "mesh": [
                    {
                        "filename": output_name,
                        "subfolder": subfolder,
                        "type": "output",
                    }
                ]
            }
        }


NODE_CLASS_MAPPINGS = {
    "DevForgeSaveMeshGLB": DevForgeSaveMeshGLB,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "DevForgeSaveMeshGLB": "DevForge · Salvar modelo GLB",
}
