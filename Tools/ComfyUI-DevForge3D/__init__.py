from __future__ import annotations

import os
from typing import Any

import cv2
import numpy as np
import torch
import trimesh
from folder_paths import get_output_directory, get_save_image_path


class DevForgeIsolateObject:
    """Create an alpha cutout for a single centered game asset."""

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {"image": ("IMAGE",)},
            "optional": {"mask": ("MASK",)},
        }

    RETURN_TYPES = ("IMAGE", "IMAGE", "MASK")
    RETURN_NAMES = ("rgb", "rgba", "alpha_mask")
    FUNCTION = "isolate"
    CATEGORY = "DevForge/Image"

    @staticmethod
    def _segment(rgb: np.ndarray) -> np.ndarray:
        height, width = rgb.shape[:2]
        if width < 48 or height < 48:
            raise RuntimeError("A imagem é pequena demais para separar o objeto do fundo.")

        rgb8 = np.clip(rgb * 255.0, 0, 255).astype(np.uint8)
        bgr = cv2.cvtColor(rgb8, cv2.COLOR_RGB2BGR)

        # Learn the expected backdrop from all four image borders. LAB distance
        # is more reliable than raw RGB when the background has mild lighting shifts.
        lab = cv2.cvtColor(rgb8, cv2.COLOR_RGB2LAB).astype(np.float32)
        border_size = max(3, int(min(width, height) * 0.045))
        border_pixels = np.concatenate(
            (
                lab[:border_size, :, :].reshape(-1, 3),
                lab[-border_size:, :, :].reshape(-1, 3),
                lab[:, :border_size, :].reshape(-1, 3),
                lab[:, -border_size:, :].reshape(-1, 3),
            ),
            axis=0,
        )
        background_color = np.median(border_pixels, axis=0)
        border_variation = np.linalg.norm(border_pixels - background_color, axis=1)
        color_tolerance = float(
            np.clip(np.percentile(border_variation, 90) + 12.0, 14.0, 34.0)
        )
        background_distance = np.linalg.norm(
            lab - background_color.reshape(1, 1, 3), axis=2
        )

        # Use the measured backdrop as probable background and seed the outer
        # frame as certain background. This prevents paper, backdrop and props
        # from becoming foreground merely because they sit inside a large box.
        labels = np.full((height, width), cv2.GC_PR_FGD, dtype=np.uint8)
        labels[background_distance <= color_tolerance] = cv2.GC_PR_BGD

        hard_border = max(2, int(min(width, height) * 0.025))
        labels[:hard_border, :] = cv2.GC_BGD
        labels[-hard_border:, :] = cv2.GC_BGD
        labels[:, :hard_border] = cv2.GC_BGD
        labels[:, -hard_border:] = cv2.GC_BGD

        # The prompt centres the asset; a small seed helps GrabCut keep the
        # actual item when its colours are close to the backdrop.
        center_x, center_y = width // 2, height // 2
        seed_x = max(2, int(width * 0.025))
        seed_y = max(2, int(height * 0.025))
        labels[
            center_y - seed_y:center_y + seed_y + 1,
            center_x - seed_x:center_x + seed_x + 1,
        ] = cv2.GC_FGD

        background_model = np.zeros((1, 65), dtype=np.float64)
        foreground_model = np.zeros((1, 65), dtype=np.float64)
        try:
            cv2.grabCut(
                bgr,
                labels,
                None,
                background_model,
                foreground_model,
                5,
                cv2.GC_INIT_WITH_MASK,
            )
        except cv2.error as error:
            raise RuntimeError(
                "Não consegui separar automaticamente o item. Gere uma referência com um único objeto centralizado e fundo uniforme."
            ) from error

        foreground = np.where(
            (labels == cv2.GC_FGD) | (labels == cv2.GC_PR_FGD),
            1,
            0,
        ).astype(np.uint8)

        count, components, stats, _ = cv2.connectedComponentsWithStats(
            foreground, connectivity=8
        )
        if count > 1:
            areas = stats[1:, cv2.CC_STAT_AREA]
            largest = int(areas.max()) if areas.size else 0
            if largest:
                keep = np.zeros(count, dtype=np.uint8)
                for component_id in range(1, count):
                    # Keep small disconnected armor details (finger tips, rivets,
                    # plate edges) instead of deleting them as segmentation noise.
                    if stats[component_id, cv2.CC_STAT_AREA] >= max(
                        12, int(largest * 0.0002)
                    ):
                        keep[component_id] = 1
                foreground = keep[components]

        coverage = float(foreground.mean())
        if coverage < 0.004 or coverage > 0.90:
            raise RuntimeError(
                "A separação do fundo não ficou confiável. Gere novamente com um único objeto centralizado e fundo uniforme."
            )

        kernel = np.ones((3, 3), dtype=np.uint8)
        foreground = cv2.morphologyEx(
            foreground, cv2.MORPH_CLOSE, kernel, iterations=1
        )
        alpha = cv2.GaussianBlur(
            foreground.astype(np.float32), (3, 3), 0.6
        )
        return np.clip(alpha, 0.0, 1.0)

    def isolate(self, image, mask=None):
        if image.ndim == 3:
            image = image.unsqueeze(0)

        rgb_outputs = []
        rgba_outputs = []
        mask_outputs = []

        for batch_index in range(int(image.shape[0])):
            rgb = image[batch_index, ..., :3].clamp(0.0, 1.0)
            alpha = None

            # ComfyUI LoadImage returns an inverted alpha channel as MASK:
            # 1 means transparent, so invert it back to foreground alpha.
            if mask is not None:
                current_mask = mask[batch_index] if mask.ndim == 3 else mask
                current_alpha = (1.0 - current_mask).clamp(0.0, 1.0)
                if float(current_alpha.max() - current_alpha.min()) > 0.005:
                    alpha = current_alpha.to(device=image.device, dtype=image.dtype)

            if alpha is None and image.shape[-1] >= 4:
                current_alpha = image[batch_index, ..., 3].clamp(0.0, 1.0)
                if float(current_alpha.max() - current_alpha.min()) > 0.005:
                    alpha = current_alpha

            if alpha is None:
                alpha_array = self._segment(rgb.detach().cpu().numpy())
                alpha = torch.from_numpy(alpha_array).to(device=image.device, dtype=image.dtype)

            rgba = torch.cat((rgb, alpha.unsqueeze(-1)), dim=-1)
            rgb_outputs.append(rgb)
            rgba_outputs.append(rgba)
            mask_outputs.append(alpha)

        return (
            torch.stack(rgb_outputs, dim=0),
            torch.stack(rgba_outputs, dim=0),
            torch.stack(mask_outputs, dim=0),
        )


class DevForgeIsolateSword(DevForgeIsolateObject):
    """Sword-specific cutout that rejects broad studio backdrops and photo masks."""

    @staticmethod
    def _segment(rgb: np.ndarray) -> np.ndarray:
        height, width = rgb.shape[:2]
        if width < 48 or height < 48:
            raise RuntimeError("A imagem da espada é pequena demais para separar o fundo.")

        rgb8 = np.clip(rgb * 255.0, 0, 255).astype(np.uint8)
        bgr = cv2.cvtColor(rgb8, cv2.COLOR_RGB2BGR)
        lab = cv2.cvtColor(rgb8, cv2.COLOR_RGB2LAB).astype(np.float32)

        # Estimate the studio backdrop from the image borders. Treat a close
        # match as definite background, not probable background: GrabCut must
        # not be allowed to turn a large dark backdrop into part of the sword.
        border_size = max(3, int(min(width, height) * 0.045))
        border_pixels = np.concatenate(
            (
                lab[:border_size, :, :].reshape(-1, 3),
                lab[-border_size:, :, :].reshape(-1, 3),
                lab[:, :border_size, :].reshape(-1, 3),
                lab[:, -border_size:, :].reshape(-1, 3),
            ),
            axis=0,
        )
        background_color = np.median(border_pixels, axis=0)
        border_variation = np.linalg.norm(border_pixels - background_color, axis=1)
        color_tolerance = float(
            np.clip(np.percentile(border_variation, 90) + 20.0, 26.0, 46.0)
        )
        background_distance = np.linalg.norm(
            lab - background_color.reshape(1, 1, 3), axis=2
        )

        labels = np.full((height, width), cv2.GC_PR_BGD, dtype=np.uint8)
        labels[background_distance > color_tolerance] = cv2.GC_PR_FGD
        labels[background_distance <= color_tolerance] = cv2.GC_BGD

        hard_border = max(2, int(min(width, height) * 0.025))
        labels[:hard_border, :] = cv2.GC_BGD
        labels[-hard_border:, :] = cv2.GC_BGD
        labels[:, :hard_border] = cv2.GC_BGD
        labels[:, -hard_border:] = cv2.GC_BGD

        # This workflow is reserved for a catalog sword: keep GrabCut focused
        # on the horizontal weapon band so an oval backdrop cannot survive as
        # a second, oversized foreground object.
        center_y = height // 2
        half_band = max(16, int(height * 0.14))
        labels[:max(0, center_y - half_band), :] = cv2.GC_BGD
        labels[min(height, center_y + half_band):, :] = cv2.GC_BGD

        # Seed the visible blade/guard/grip pixels along the central line.
        # Dark leather is retained through its edge contrast and connection
        # to the brighter blade and guard.
        seed_half_height = max(3, int(height * 0.045))
        seed_top = max(0, center_y - seed_half_height)
        seed_bottom = min(height, center_y + seed_half_height + 1)
        seed_region = background_distance[seed_top:seed_bottom, :]
        foreground_seed = seed_region > color_tolerance + 3.0
        labels[seed_top:seed_bottom, :][foreground_seed] = cv2.GC_FGD

        background_model = np.zeros((1, 65), dtype=np.float64)
        foreground_model = np.zeros((1, 65), dtype=np.float64)
        try:
            cv2.grabCut(
                bgr,
                labels,
                None,
                background_model,
                foreground_model,
                5,
                cv2.GC_INIT_WITH_MASK,
            )
        except cv2.error as error:
            raise RuntimeError(
                "Não consegui separar a espada do fundo. A base precisa mostrar uma espada horizontal, centralizada e com contraste em relação ao fundo."
            ) from error

        foreground = np.where(
            (labels == cv2.GC_FGD) | (labels == cv2.GC_PR_FGD),
            1,
            0,
        ).astype(np.uint8)

        # The leather grip is dark and can be almost identical to a dark photo
        # backdrop. Detect the tall crossguard in the right side of the blade,
        # then preserve a narrow rounded corridor from the guard to the hilt end.
        # This geometry prior keeps the handle without restoring the oval backdrop.
        center_y = height // 2
        search_start = int(width * 0.68)
        search_end = max(search_start + 1, int(width * 0.89))
        profile_top = max(0, center_y - int(height * 0.14))
        profile_bottom = min(height, center_y + int(height * 0.14))
        guard_profile = foreground[profile_top:profile_bottom, search_start:search_end].sum(axis=0)
        guard_peak = int(guard_profile.max()) if guard_profile.size else 0
        if guard_peak >= max(20, int(height * 0.10)):
            guard_x = search_start + int(np.argmax(guard_profile))
            object_y, object_x = np.where(foreground > 0)
            if object_x.size:
                object_right = int(object_x.max())
                grip_start = guard_x + max(2, int(width * 0.004))
                grip_end = object_right - max(3, int(height * 0.018))
                if grip_end - grip_start >= int(width * 0.035):
                    grip_half_height = max(5, int(height * 0.022))
                    cv2.line(
                        foreground,
                        (grip_start, center_y),
                        (grip_end, center_y),
                        1,
                        thickness=grip_half_height * 2,
                        lineType=cv2.LINE_AA,
                    )

        # Rebuild the blade's thin, continuous silhouette from its surviving
        # columns. Metallic reflections can resemble the gray backdrop and leave
        # transparent notches; interpolate the upper/lower blade edges across
        # short missing runs, stopping before the crossguard.
        if guard_peak >= max(20, int(height * 0.10)):
            # Keep profile fitting close to the blade; avoid nearby background fragments.
            blade_y_top = max(0, center_y - int(height * 0.075))
            blade_y_bottom = min(height, center_y + int(height * 0.075) + 1)
            blade_object_y, blade_object_x = np.where(
                foreground[blade_y_top:blade_y_bottom, :] > 0
            )
            if blade_object_x.size:
                blade_left = int(blade_object_x.min())
                blade_end = guard_x - max(4, int(width * 0.012))
                if blade_end - blade_left >= int(width * 0.30):
                    blade_roi = foreground[
                        blade_y_top:blade_y_bottom, blade_left:blade_end
                    ]
                    sample_x = []
                    sample_top = []
                    sample_bottom = []
                    for column in range(blade_roi.shape[1]):
                        rows = np.flatnonzero(blade_roi[:, column])
                        if rows.size >= 2:
                            sample_x.append(column)
                            sample_top.append(float(np.percentile(rows, 5)))
                            sample_bottom.append(float(np.percentile(rows, 95)))

                    min_samples = max(10, int(blade_roi.shape[1] * 0.12))
                    if len(sample_x) >= min_samples:
                        all_x = np.arange(blade_roi.shape[1], dtype=np.float32)
                        top_profile = np.interp(all_x, sample_x, sample_top)
                        bottom_profile = np.interp(all_x, sample_x, sample_bottom)

                        # Smooth only the estimated edge profile. This bridges
                        # clear holes without making the blade silhouette jagged.
                        smooth_kernel = np.ones(5, dtype=np.float32) / 5.0
                        top_profile = np.convolve(
                            np.pad(top_profile, (2, 2), mode="edge"),
                            smooth_kernel,
                            mode="valid",
                        )
                        bottom_profile = np.convolve(
                            np.pad(bottom_profile, (2, 2), mode="edge"),
                            smooth_kernel,
                            mode="valid",
                        )

                        for column in range(blade_roi.shape[1]):
                            top = int(np.clip(np.floor(top_profile[column]), 0, blade_roi.shape[0] - 1))
                            bottom = int(np.clip(np.ceil(bottom_profile[column]), 0, blade_roi.shape[0] - 1))
                            if bottom < top:
                                top, bottom = bottom, top
                            foreground[
                                blade_y_top + top:blade_y_top + bottom + 1,
                                blade_left + column,
                            ] = 1

                    # Seal tiny gaps only inside the measured blade corridor.
                    # This does not modify the guard, leather grip, pommel or outer backdrop.
                    blade_region = foreground[
                        blade_y_top:blade_y_bottom, blade_left:blade_end
                    ]
                    foreground[
                        blade_y_top:blade_y_bottom, blade_left:blade_end
                    ] = cv2.morphologyEx(
                        blade_region,
                        cv2.MORPH_CLOSE,
                        np.ones((3, 3), dtype=np.uint8),
                        iterations=1,
                    )

        # Close small gaps in both directions. The blade is a thin horizontal
        # object, so a wider horizontal kernel repairs missing metal strips;
        # a smaller vertical kernel repairs short transparent scratches.
        # These operate only on the sword mask, after the backdrop was removed.
        foreground = cv2.morphologyEx(
            foreground, cv2.MORPH_CLOSE, np.ones((5, 15), dtype=np.uint8), iterations=1
        )
        foreground = cv2.morphologyEx(
            foreground, cv2.MORPH_CLOSE, np.ones((9, 3), dtype=np.uint8), iterations=1
        )
        # Fill enclosed transparent holes inside the weapon silhouette. The
        # outside background is flood-filled from a corner, so only interior
        # gaps in the blade/guard/grip are restored to opaque foreground.
        flood_filled = foreground.copy()
        flood_mask = np.zeros((height + 2, width + 2), dtype=np.uint8)
        cv2.floodFill(flood_filled, flood_mask, (0, 0), 2)
        foreground[flood_filled == 0] = 1

        # A sword is one connected object. Keep its main component and discard
        # any detached patches of backdrop that resemble foreground.
        count, components, stats, _ = cv2.connectedComponentsWithStats(
            foreground, connectivity=8
        )
        if count > 1:
            largest_component = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
            foreground = (components == largest_component).astype(np.uint8)

        coverage = float(foreground.mean())
        if coverage < 0.004 or coverage > 0.30:
            raise RuntimeError(
                "A máscara da espada não ficou confiável (fundo ainda misturado). A geração foi interrompida para evitar outra imagem com o fundo da base."
            )

        alpha = cv2.GaussianBlur(
            foreground.astype(np.float32), (3, 3), 0.6
        )
        # Selected sword pixels stay fully opaque; only the external edge is antialiased.
        alpha[foreground > 0] = 1.0
        return np.clip(alpha, 0.0, 1.0)

    def isolate(self, image, mask=None):
        # Ignore an embedded photo mask: a broad opaque backdrop can be stored
        # in that channel. Re-segment the RGB sword with the strict sword prior.
        return super().isolate(image[..., :3], mask=None)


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
    "DevForgeIsolateObject": DevForgeIsolateObject,
    "DevForgeIsolateSword": DevForgeIsolateSword,
    "DevForgeSaveMeshGLB": DevForgeSaveMeshGLB,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "DevForgeIsolateObject": "DevForge · Isolar objeto (fundo transparente)",
    "DevForgeIsolateSword": "DevForge · Isolar espada (fundo transparente)",
    "DevForgeSaveMeshGLB": "DevForge · Salvar modelo GLB",
}
