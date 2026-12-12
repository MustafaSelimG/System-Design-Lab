"""
blender/prepare_character.py
---------------------------------------------------------------------------
Blender'da hazırladığın karakteri Three.js "isim sözleşmesi"ne göre DOĞRULAR,
küçük düzeltmeleri yapar ve GLB olarak dışa aktarır.

Kullanım (başsız):
  blender --background developer.blend --python blender/prepare_character.py -- public/models/developer.raw.glb

Çıkış kodu 0 = sözleşme tamam, 1 = zorunlu parça eksik (CI'da kullanılabilir).
Not: Bu script Blender dışında çalıştırılamaz (bpy gerekir).
"""
import re
import sys

import bpy

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "//developer.raw.glb"

REQUIRED_MATERIALS = ["MAT_Skin", "MAT_Shirt", "MAT_Pants", "MAT_Shoes", "MAT_Eye"]
OPTIONAL_MATERIALS = [
    "MAT_Hair", "MAT_Beard", "MAT_ShirtLogo", "MAT_ShoeSole", "MAT_Cap",
    "MAT_Teeth", "MAT_Watch", "MAT_WatchStrap", "MAT_Headset", "MAT_Glasses",
]
OPTIONAL_OBJECTS = [
    "Cap", "Hair_UnderCap", "Hair_Short", "Hair_Curly", "Hair_Long",
    "Beard", "Glasses", "Headset",
]
REQUIRED_SHAPE_KEYS = [
    "eyeBlinkLeft", "eyeBlinkRight", "jawOpen",
    "mouthSmileLeft", "mouthSmileRight", "browInnerUp",
]
NICE_SHAPE_KEYS = [
    "eyeWideLeft", "eyeWideRight", "browDownLeft", "browDownRight",
    "cheekSquintLeft", "cheekSquintRight",
    "eyeLookInLeft", "eyeLookInRight", "eyeLookOutLeft", "eyeLookOutRight",
    "eyeLookUpLeft", "eyeLookUpRight", "eyeLookDownLeft", "eyeLookDownRight",
]

errors, warnings = [], []


def strip_blender_suffixes():
    """MAT_Skin.001 → MAT_Skin (hedef ad boşsa), nesne adlarındaki '.' → '_'."""
    for mat in bpy.data.materials:
        base = re.sub(r"\.\d+$", "", mat.name)
        if base != mat.name and base not in bpy.data.materials:
            mat.name = base
    for obj in bpy.data.objects:
        # Three.js GLTFLoader nesne adlarından '.' ve boşlukları siler/dönüştürür
        clean = obj.name.replace(".", "_").replace(" ", "_")
        if clean != obj.name and clean not in bpy.data.objects:
            obj.name = clean


def check_materials():
    names = {re.sub(r"\.\d+$", "", m.name) for m in bpy.data.materials if m.users}
    for n in REQUIRED_MATERIALS:
        if n not in names:
            errors.append(f"Zorunlu malzeme yok: {n}")
    for n in OPTIONAL_MATERIALS:
        if n not in names:
            warnings.append(f"Opsiyonel malzeme yok: {n}")


def check_objects():
    names = {o.name for o in bpy.data.objects}
    for n in OPTIONAL_OBJECTS:
        if n not in names:
            warnings.append(f"Opsiyonel nesne yok (özelleştirici bunu atlar): {n}")


def check_armature():
    arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    if len(arms) != 1:
        errors.append(f"Tam 1 armature olmalı, bulunan: {len(arms)}")
        return
    bones = [b.name for b in arms[0].data.bones]
    if not any(re.search(r"head$", b, re.I) for b in bones):
        errors.append("Kemik adı 'Head' ile bitmeli (ör. mixamorig:Head) — bakış takibi için.")
    if not any(re.search(r"neck$", b, re.I) for b in bones):
        warnings.append("'Neck' kemiği yok; bakış yalnızca başa uygulanır.")


def check_shape_keys():
    found = set()
    for obj in bpy.data.objects:
        if obj.type == "MESH" and obj.data.shape_keys:
            found.update(k.name for k in obj.data.shape_keys.key_blocks)
    for n in REQUIRED_SHAPE_KEYS:
        if n not in found:
            errors.append(f"Zorunlu shape key yok: {n} (ARKit adı, büyük/küçük harf duyarlı)")
    for n in NICE_SHAPE_KEYS:
        if n not in found:
            warnings.append(f"Önerilen shape key yok: {n}")


def apply_scale_rotation():
    """Skinned mesh'lerde ölçek/rotasyonu uygula (Mixamo import'u sonrası sık sorun)."""
    bpy.ops.object.select_all(action="DESELECT")
    for obj in bpy.data.objects:
        if obj.type == "MESH" and obj.data.users == 1:
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
    try:
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    except RuntimeError as exc:  # çok kullanıcılı veri vb.
        warnings.append(f"transform_apply atlandı: {exc}")
    bpy.ops.object.select_all(action="DESELECT")


def triangle_report():
    total = 0
    deps = bpy.context.evaluated_depsgraph_get()
    for obj in bpy.data.objects:
        if obj.type == "MESH" and obj.visible_get():
            mesh = obj.evaluated_get(deps).to_mesh()
            mesh.calc_loop_triangles()
            total += len(mesh.loop_triangles)
            obj.evaluated_get(deps).to_mesh_clear()
    print(f"[bilgi] Toplam üçgen ≈ {total:,}  (web hedefi: 20K–40K, gösteri/hero: ≤ 80K)")
    if total > 80_000:
        warnings.append("Üçgen sayısı yüksek; retopoloji / decimate düşün.")


def export_glb(path):
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_apply=False,       # True olursa shape key'ler kaybolur
        export_morph=True,
        export_morph_normal=False,
        export_skins=True,
        export_animations=True,
        export_yup=True,
        export_image_format="AUTO",
    )


def main():
    strip_blender_suffixes()
    check_materials()
    check_objects()
    check_armature()
    check_shape_keys()
    apply_scale_rotation()
    triangle_report()

    for w in warnings:
        print(f"[uyarı] {w}")
    for e in errors:
        print(f"[HATA]  {e}")
    if errors:
        print(f"\n{len(errors)} zorunlu eksik var → GLB dışa aktarılmadı.")
        sys.exit(1)

    export_glb(OUT)
    print(f"\n✔ Dışa aktarıldı: {OUT}")


main()
