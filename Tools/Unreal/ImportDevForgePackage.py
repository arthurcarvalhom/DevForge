# DevForge package importer for Unreal Engine 5.6.
# Run from the extracted package: unreal/ImportDevForgePackage.py

import csv
import json
import os
import re
import shutil
import traceback
import unicodedata

import unreal

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PACKAGE_ROOT = os.path.dirname(SCRIPT_DIR)
PLUGIN_SOURCE_DIR = os.path.join(SCRIPT_DIR, "plugin", "DevForgeImporter")
PROJECT_DIR = os.path.abspath(unreal.Paths.project_dir())
ROW_STRUCT_PATH = "/Script/DevForgeImporter.DevForgeGameContentRow"
CONTENT_ROOT = "/Game/DevForge"
MODEL_EXTENSIONS = {".glb", ".fbx", ".obj"}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".tga", ".bmp"}


def _message(title, message, warning=False):
    if warning:
        unreal.log_warning("[DevForge] " + message)
    else:
        unreal.log("[DevForge] " + message)
    try:
        unreal.EditorDialog.show_message(title, message, unreal.AppMsgType.OK)
    except Exception:
        pass


def _slug(value, fallback="Asset"):
    normalized = unicodedata.normalize("NFKD", str(value or ""))
    ascii_value = normalized.encode("ascii", "ignore").decode("ascii")
    cleaned = re.sub(r"[^A-Za-z0-9_]+", "_", ascii_value).strip("_")
    return cleaned[:64] or fallback


def _find_project_descriptor():
    candidates = [
        name for name in os.listdir(PROJECT_DIR)
        if name.lower().endswith(".uproject")
    ]
    if not candidates:
        raise RuntimeError("Nao encontrei o arquivo .uproject na pasta do projeto.")
    if len(candidates) > 1:
        raise RuntimeError("Ha mais de um .uproject na pasta do projeto; mantenha apenas o projeto que sera importado.")
    return os.path.join(PROJECT_DIR, candidates[0])


def _install_plugin_and_enable_dependencies():
    if not os.path.isdir(PLUGIN_SOURCE_DIR):
        raise RuntimeError("A pasta unreal/plugin/DevForgeImporter nao existe no pacote extraido.")

    plugins_dir = os.path.join(PROJECT_DIR, "Plugins")
    plugin_target = os.path.join(plugins_dir, "DevForgeImporter")
    os.makedirs(plugins_dir, exist_ok=True)

    if not os.path.isdir(plugin_target):
        shutil.copytree(PLUGIN_SOURCE_DIR, plugin_target)
        unreal.log("[DevForge] Plugin copiado para: " + plugin_target)
    elif not os.path.isfile(os.path.join(plugin_target, "DevForgeImporter.uplugin")):
        raise RuntimeError(
            "Ja existe Plugins/DevForgeImporter, mas a estrutura esta incompleta. "
            "Nao alterei a pasta existente para evitar sobrescrever arquivos do projeto."
        )

    descriptor_path = _find_project_descriptor()
    with open(descriptor_path, "r", encoding="utf-8") as source:
        descriptor = json.load(source)

    required_plugins = [
        "DevForgeImporter",
        "PythonScriptPlugin",
        "EditorScriptingUtilities",
        "InterchangeEditor",
        "InterchangeFramework",
    ]
    configured = descriptor.setdefault("Plugins", [])
    configured_by_name = {
        entry.get("Name"): entry for entry in configured if isinstance(entry, dict)
    }
    changed = False
    for plugin_name in required_plugins:
        entry = configured_by_name.get(plugin_name)
        if entry is None:
            configured.append({"Name": plugin_name, "Enabled": True})
            changed = True
        elif entry.get("Enabled") is not True:
            entry["Enabled"] = True
            changed = True

    if changed:
        backup_dir = os.path.join(PROJECT_DIR, "Saved", "DevForgeImport")
        os.makedirs(backup_dir, exist_ok=True)
        backup_path = os.path.join(
            backup_dir, os.path.basename(descriptor_path) + ".before-devforge.bak"
        )
        if not os.path.exists(backup_path):
            shutil.copy2(descriptor_path, backup_path)
        temporary_path = descriptor_path + ".devforge-tmp"
        with open(temporary_path, "w", encoding="utf-8", newline="\n") as destination:
            json.dump(descriptor, destination, ensure_ascii=False, indent=2)
            destination.write("\n")
        os.replace(temporary_path, descriptor_path)

    try:
        unreal.load_module("DevForgeImporter")
    except Exception:
        pass

    row_struct = unreal.load_object(None, ROW_STRUCT_PATH)
    if row_struct is None:
        _message(
            "DevForge — reinicio necessario",
            "O plugin DevForgeImporter foi instalado e habilitado no projeto. "
            "Feche o Unreal Editor, abra o projeto novamente e aceite a compilacao do plugin. "
            "Depois execute este mesmo script uma segunda vez."
        )
        return None
    return row_struct


def _read_csv(file_path):
    with open(file_path, "r", encoding="utf-8-sig", newline="") as source:
        return list(csv.DictReader(source))


def _safe_package_file(relative_path):
    candidate = os.path.realpath(
        os.path.join(PACKAGE_ROOT, str(relative_path).replace("/", os.sep))
    )
    root = os.path.realpath(PACKAGE_ROOT)
    if os.path.commonpath([root, candidate]) != root:
        raise RuntimeError("Caminho de arquivo fora do pacote: " + str(relative_path))
    if not os.path.isfile(candidate):
        raise RuntimeError("Arquivo exportado nao encontrado: " + str(relative_path))
    return candidate


def _mesh_types():
    return tuple(
        asset_type
        for asset_type in (
            getattr(unreal, "StaticMesh", None),
            getattr(unreal, "SkeletalMesh", None),
        )
        if asset_type is not None
    )


def _asset_object_path(imported_paths, expected_kind):
    for object_path in imported_paths:
        try:
            asset = unreal.EditorAssetLibrary.load_asset(object_path)
        except Exception:
            asset = None
        if asset is None:
            continue
        if expected_kind == "image" and isinstance(asset, unreal.Texture2D):
            return asset.get_path_name()
        mesh_types = _mesh_types()
        if expected_kind == "model" and mesh_types and isinstance(asset, mesh_types):
            return asset.get_path_name()
    return ""


def _find_existing_import(folder, expected_kind):
    try:
        paths = unreal.EditorAssetLibrary.list_assets(folder, True, False)
    except Exception:
        return ""
    return _asset_object_path(paths, expected_kind)


def _import_asset_rows(mapping_rows):
    asset_tools = unreal.AssetToolsHelpers.get_asset_tools()
    resolved = {}
    warnings = []
    imported_count = 0

    for row in mapping_rows:
        if str(row.get("IsCurrent", "")).strip().lower() != "true":
            continue

        asset_id = str(row.get("AssetId", "")).strip()
        relative_file = str(row.get("File", "")).strip()
        if not asset_id or not relative_file:
            warnings.append("Linha de AssetMapping sem AssetId ou File.")
            continue

        extension = os.path.splitext(relative_file)[1].lower()
        if extension in IMAGE_EXTENSIONS:
            kind, group = "image", "Images"
        elif extension in MODEL_EXTENSIONS:
            kind, group = "model", "Models"
        else:
            continue

        source_file = _safe_package_file(relative_file)
        folder = CONTENT_ROOT + "/Assets/" + group + "/" + _slug(asset_id, "Asset")[:36]
        unreal.EditorAssetLibrary.make_directory(folder)

        existing_path = _find_existing_import(folder, kind)
        if existing_path:
            resolved[asset_id] = existing_path
            continue

        task = unreal.AssetImportTask()
        task.set_editor_property("filename", source_file)
        task.set_editor_property("destination_path", folder)
        task.set_editor_property(
            "destination_name",
            _slug(os.path.splitext(os.path.basename(source_file))[0]),
        )
        task.set_editor_property("automated", True)
        task.set_editor_property("replace_existing", False)
        task.set_editor_property("save", True)

        try:
            asset_tools.import_asset_tasks([task])
            imported_paths = list(task.get_editor_property("imported_object_paths") or [])
            try:
                result_objects = list(task.get_editor_property("result") or [])
            except Exception:
                result_objects = []
            imported_paths.extend(
                asset.get_path_name() for asset in result_objects if asset is not None
            )
            object_path = _asset_object_path(imported_paths, kind)
            if object_path:
                resolved[asset_id] = object_path
                imported_count += 1
            else:
                warnings.append(
                    "Nao foi possivel identificar o asset importado: "
                    + os.path.basename(source_file)
                )
        except Exception as error:
            warnings.append(
                "Falha ao importar " + os.path.basename(source_file) + ": " + str(error)
            )

    return resolved, imported_count, warnings


def _write_resolved_csv(source_csv, destination_csv, resolved_assets):
    with open(source_csv, "r", encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        fieldnames = list(reader.fieldnames or [])
        rows = list(reader)

    for column in ("ModelAsset", "ImageAsset", "GenerationBaseImageAsset"):
        if column not in fieldnames:
            fieldnames.append(column)

    for row in rows:
        row["ModelAsset"] = resolved_assets.get(
            str(row.get("ModelAssetId", "")).strip(), ""
        )
        row["ImageAsset"] = resolved_assets.get(
            str(row.get("ImageAssetId", "")).strip(), ""
        )
        row["GenerationBaseImageAsset"] = resolved_assets.get(
            str(row.get("GenerationBaseImageAssetId", "")).strip(), ""
        )

    os.makedirs(os.path.dirname(destination_csv), exist_ok=True)
    with open(destination_csv, "w", encoding="utf-8-sig", newline="") as destination:
        writer = csv.DictWriter(destination, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
    return len(rows)


def _create_or_update_data_table(csv_path, row_struct):
    asset_path = CONTENT_ROOT + "/Data/DT_DevForgeGameContent"
    unreal.EditorAssetLibrary.make_directory(CONTENT_ROOT + "/Data")
    table = unreal.EditorAssetLibrary.load_asset(asset_path)

    if table is not None and not isinstance(table, unreal.DataTable):
        raise RuntimeError(
            "Ja existe um asset com o nome DT_DevForgeGameContent, mas ele nao e uma DataTable."
        )

    if table is None:
        factory = unreal.DataTableFactory()
        factory.set_editor_property("struct", row_struct)
        table = unreal.AssetToolsHelpers.get_asset_tools().create_asset(
            "DT_DevForgeGameContent",
            CONTENT_ROOT + "/Data",
            unreal.DataTable,
            factory,
        )
    if table is None:
        raise RuntimeError("O Unreal nao conseguiu criar a DataTable.")

    success = table.fill_from_csv_file(csv_path, row_struct)
    if not success:
        raise RuntimeError(
            "A DataTable recusou o CSV. Consulte o Output Log para ver os campos que falharam."
        )
    if not unreal.EditorAssetLibrary.save_loaded_asset(table):
        raise RuntimeError("A DataTable foi preenchida, mas nao foi possivel salva-la.")
    return asset_path, len(list(table.get_row_names()))


def main():
    required_files = [
        os.path.join(PACKAGE_ROOT, "manifest.json"),
        os.path.join(PACKAGE_ROOT, "assets"),
        os.path.join(SCRIPT_DIR, "GameContent.csv"),
        os.path.join(SCRIPT_DIR, "AssetMapping.csv"),
    ]
    missing = [item for item in required_files if not os.path.exists(item)]
    if missing:
        raise RuntimeError(
            "Pacote incompleto. Extraia o ZIP inteiro, sem separar unreal/ da pasta assets/."
        )

    row_struct = _install_plugin_and_enable_dependencies()
    if row_struct is None:
        return

    mapping_rows = _read_csv(os.path.join(SCRIPT_DIR, "AssetMapping.csv"))
    resolved_assets, imported_count, warnings = _import_asset_rows(mapping_rows)

    staging_dir = os.path.join(PROJECT_DIR, "Saved", "DevForgeImport")
    resolved_csv = os.path.join(staging_dir, "GameContent_Resolved.csv")
    row_count = _write_resolved_csv(
        os.path.join(SCRIPT_DIR, "GameContent.csv"),
        resolved_csv,
        resolved_assets,
    )
    table_path, table_rows = _create_or_update_data_table(resolved_csv, row_struct)

    message = (
        "Importacao concluida.\n\n"
        "Assets importados nesta execucao: {0}\n"
        "Referencias resolvidas: {1}\n"
        "Linhas na DataTable: {2}\n"
        "DataTable: {3}\n"
        "CSV resolvido: Saved/DevForgeImport/GameContent_Resolved.csv"
    ).format(imported_count, len(resolved_assets), table_rows, table_path)

    if warnings:
        message += "\n\nAvisos ({0}):\n- ".format(len(warnings))
        message += "\n- ".join(warnings[:12])
        if len(warnings) > 12:
            message += "\n- ... e mais {0} aviso(s). Consulte o Output Log.".format(
                len(warnings) - 12
            )
    _message("DevForge — importacao concluida", message, bool(warnings))
    unreal.log("[DevForge] Linhas lidas do CSV: {0}".format(row_count))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        unreal.log_error("[DevForge] " + str(error))
        unreal.log_error(traceback.format_exc())
        _message(
            "DevForge — falha na importacao",
            str(error) + "\n\nConsulte o Output Log para detalhes.",
            True,
        )
