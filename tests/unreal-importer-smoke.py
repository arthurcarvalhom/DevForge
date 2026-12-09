import csv
import importlib.util
import os
import sys
import tempfile
import types


class _Paths:
    @staticmethod
    def project_dir():
        return tempfile.gettempdir()


sys.modules["unreal"] = types.SimpleNamespace(Paths=_Paths)
script_path = os.path.join(
    os.path.dirname(__file__), "..", "Tools", "Unreal", "ImportDevForgePackage.py"
)
script_path = os.path.abspath(script_path)
spec = importlib.util.spec_from_file_location("devforge_unreal_importer", script_path)
importer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(importer)


def assert_true(condition, message):
    if not condition:
        raise AssertionError(message)


with tempfile.TemporaryDirectory(prefix="DevForge-Unreal-Importer-") as temp_dir:
    source_csv = os.path.join(temp_dir, "GameContent.csv")
    resolved_csv = os.path.join(temp_dir, "GameContent_Resolved.csv")
    with open(source_csv, "w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow([
            "Name", "ModelAssetId", "ImageAssetId", "GenerationBaseImageAssetId",
            "ModelAsset", "ImageAsset", "GenerationBaseImageAsset",
        ])
        writer.writerow(["Sword_123", "model-1", "image-1", "image-1", "", "", ""])

    count = importer._write_resolved_csv(
        source_csv,
        resolved_csv,
        {
            "model-1": "/Game/DevForge/Assets/Models/Model.Model",
            "image-1": "/Game/DevForge/Assets/Images/Image.Image",
        },
    )
    with open(resolved_csv, "r", encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    assert_true(count == 1, "A contagem de linhas do CSV resolvido esta incorreta.")
    assert_true(rows[0]["ModelAsset"].endswith("Model.Model"), "O caminho do modelo nao foi resolvido.")
    assert_true(rows[0]["ImageAsset"].endswith("Image.Image"), "O caminho da imagem nao foi resolvido.")
    assert_true(
        rows[0]["GenerationBaseImageAsset"] == rows[0]["ImageAsset"],
        "A imagem-base nao foi vinculada.",
    )

    empty_source = os.path.join(temp_dir, "Empty.csv")
    empty_resolved = os.path.join(temp_dir, "Empty_Resolved.csv")
    with open(empty_source, "w", encoding="utf-8-sig", newline="") as handle:
        csv.writer(handle).writerow([
            "Name", "DevForgeId", "ModelAssetId", "ImageAssetId", "GenerationBaseImageAssetId",
        ])
    empty_count = importer._write_resolved_csv(empty_source, empty_resolved, {})
    with open(empty_resolved, "r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        empty_rows = list(reader)
        empty_headers = reader.fieldnames
    assert_true(empty_count == 0 and not empty_rows, "O CSV vazio deve permanecer sem linhas.")
    assert_true(
        "GenerationBaseImageAsset" in empty_headers,
        "O CSV vazio perdeu os campos de referencia.",
    )

print("PASS: resolucao de referencias, preservacao de cabecalhos e CSV vazio validados.")
