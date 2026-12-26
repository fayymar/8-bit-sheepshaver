using System.Collections.Generic;
using System.IO;
using System.Linq;
using Strigal.Core;
using Strigal.Economy;
using Strigal.World;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;

namespace Strigal.EditorTools
{
    /// <summary>Модели MODELS-M11 и шесть видов фермы. Расстановка временная: её легко менять, правила игры от неё не зависят.</summary>
    public static partial class FarmBuilder
    {
        const string KitFolder = "Assets/Strigal/Art/M11/";
        sealed class KitModel { public Mesh Mesh; public Material[] Materials; }
        static readonly Dictionary<string, KitModel> kits = new Dictionary<string, KitModel>();
        static FarmLook look;

        /// <summary>Модель одной сеткой, подмеши по материалам: меньше объектов и вызовов отрисовки. Лицо смотрит в −Z.</summary>
        static KitModel Kit(string file, string part = null)
        {
            var key = part == null ? file : file + "_" + part;
            if (kits.TryGetValue(key, out var done) && done.Mesh != null) return done;
            var model = SheepMeshes.Import(KitFolder + file + ".fbx");
            var groups = new SortedDictionary<string, List<CombineInstance>>(System.StringComparer.Ordinal);
            foreach (var f in model.GetComponentsInChildren<MeshFilter>().Where(f => part == null || f.name == part))
            {
                var mats = f.GetComponent<MeshRenderer>().sharedMaterials;
                for (var i = 0; i < f.sharedMesh.subMeshCount; i++)
                {
                    if (!groups.TryGetValue(mats[i].name, out var list)) groups.Add(mats[i].name, list = new List<CombineInstance>());
                    list.Add(new CombineInstance { mesh = f.sharedMesh, subMeshIndex = i, transform = f.transform.localToWorldMatrix });
                }
            }
            var subs = groups.Values.Select(g => { var m = new Mesh(); m.CombineMeshes(g.ToArray(), true, true); return new CombineInstance { mesh = m, transform = Matrix4x4.identity }; }).ToArray();
            var mesh = new Mesh { name = key };
            mesh.CombineMeshes(subs, false, false);
            mesh.RecalculateBounds();
            return kits[key] = new KitModel { Mesh = Save(mesh, "Kit_" + key + ".asset"), Materials = groups.Keys.Select(KitMaterial).ToArray() };
        }

        static Material KitMaterial(string name)
        {
            var path = KitFolder + name + ".png";
            var import = (TextureImporter)AssetImporter.GetAtPath(path);
            var palette = name == "palette";
            import.maxTextureSize = 512;
            import.mipmapEnabled = !palette;
            import.filterMode = palette ? FilterMode.Point : FilterMode.Bilinear;
            import.textureCompression = palette ? TextureImporterCompression.Uncompressed : TextureImporterCompression.Compressed;
            import.SaveAndReimport();
            var m = Mat("Kit_" + name, 0xFFFFFF);
            m.mainTexture = AssetDatabase.LoadAssetAtPath<Texture2D>(path);
            EditorUtility.SetDirty(m);
            return m;
        }

        static Transform Put(KitModel kit, string name, Transform parent, Vector3 pos, float yaw, Vector3 scale)
        {
            var t = Shape(name, kit.Mesh, parent, pos, scale, kit.Materials[0]);
            t.localRotation = Quaternion.Euler(0, yaw, 0);
            t.GetComponent<Renderer>().sharedMaterials = kit.Materials;
            return t;
        }

        /// <summary>Короткая надпись, одинаковая на всех языках.</summary>
        static void Letters(Transform parent, string words, Vector3 pos, float yaw, Vector2 size, Color colour)
        {
            var canvas = new GameObject("Letters", typeof(Canvas)).GetComponent<Canvas>();
            canvas.renderMode = RenderMode.WorldSpace;
            var rect = canvas.GetComponent<RectTransform>();
            rect.SetParent(parent, false);
            rect.localPosition = pos;
            rect.localRotation = Quaternion.Euler(0, yaw, 0);
            rect.localScale = Vector3.one * (size.y / 100);
            rect.sizeDelta = size / (size.y / 100);
            var text = new GameObject("Text", typeof(Text)).GetComponent<Text>();
            text.rectTransform.SetParent(rect, false);
            text.rectTransform.anchorMin = Vector2.zero; text.rectTransform.anchorMax = Vector2.one; text.rectTransform.sizeDelta = Vector2.zero;
            text.font = font; text.fontSize = 80; text.fontStyle = FontStyle.Bold; text.alignment = TextAnchor.MiddleCenter; text.color = colour; text.text = words;
            text.horizontalOverflow = HorizontalWrapMode.Overflow; text.verticalOverflow = VerticalWrapMode.Overflow;
        }

        // ---------- виды фермы ----------

        static Transform Stage(string name, int from, int to = FarmLook.Stages - 1, string upgrade = "", int level = 0)
        {
            var t = Group(name, look.transform, Vector3.zero);
            look.pieces.Add(new FarmLook.Piece { thing = t.gameObject, from = from, to = to, upgrade = upgrade, level = level });
            return t;
        }

        static void Pole(Transform t, float radius, float height)
        {
            var c = t.gameObject.AddComponent<CapsuleCollider>();
            c.radius = radius; c.height = height; c.center = new Vector3(0, height / 2, 0);
        }

        static void Arrow(Transform parent, string station, Vector3 pos)
        {
            var t = Group("Arrow_" + station, parent, pos);
            Put(Kit("SIGN-arrow"), "Board", t, Vector3.zero, 0, Vector3.one * 0.85f);
            Sign(t, station, new Vector3(-0.02f, 1.33f, -0.24f), 0, new Vector2(1.05f, 0.24f), false);
            Pole(t, 0.1f, 1.7f);
        }

        static void Bush(Transform t, float x, float z, float size, Material m) => Shape("Bush", blob, t, new Vector3(x, 0.3f * size, z), new Vector3(1.5f, 1f, 1.3f) * size, m);

        static void Looks(Transform farm)
        {
            look = Group("Look", farm, Vector3.zero).gameObject.AddComponent<FarmLook>();
            look.root = root;
            look.routes = root.GetComponent<Routes>();
            look.ground = yard.GetComponent<Renderer>();
            look.grounds = new[] { 0xBDAA62, 0xA3B058, 0x8DB255, 0x86B052, 0x7DA750, 0x6CA446 }.Select((c, i) => Mat("Yard" + i, c)).ToArray();
            Material flowerA = Mat("FlowerRed", 0xD9573F), flowerB = Mat("FlowerYellow", 0xF2C94C), flowerC = Mat("FlowerWhite", 0xFBF4E6), dry = Mat("DryGrass", 0x9C8748),
                hay = Mat("Hay", 0xD9B45B), steel = Mat("Steel", 0xB9C4C6), concrete = Mat("Concrete", 0xB8B5A8), stripe = Mat("Stripe", 0xE8B93A), glass = Mat("Window", 0xF6DC8E), statue = Mat("Statue", 0xD9A938);

            // тропинки: до четвёртого вида земляные, дальше мощёные
            look.pieces.Add(new FarmLook.Piece { thing = dirtPaths.gameObject, from = 0, to = 2 });
            look.pieces.Add(new FarmLook.Piece { thing = stonePaths.gameObject, from = 3 });

            // 1. Испытательный срок: сухая заброшенная земля
            var old = Stage("Look1_Old", 0, 0);
            for (var i = 0; i < 26; i++)
            {
                float x = -26 + i * 7.3f % 41, z = -11.6f + i * 4.9f % 26;
                if (x < -4.2f && z > -7.6f || Mathf.Abs(x) < 1.6f || z > 11 || x > 6 && z > 6 || x > 6.5f && z < 0.4f && z > -11 || Mathf.Abs(z - 4) < 1.3f) { z = -12.1f; x = -27 + i * 1.5f; if (Mathf.Abs(x) < 2.6f) x += 5; }
                Shape("Weeds", cone, old, new Vector3(x, 0, z), new Vector3(0.35f, 0.5f + 0.25f * Mathf.Abs(Mathf.Sin(i * 3.1f)), 0.35f), dry);
            }
            foreach (var p in new[] { new Vector3(-7.5f, 0, -10.4f), new Vector3(3.4f, 0, 0.9f), new Vector3(13.6f, 0, 1.6f) }) Box("Bald", old, p + Vector3.up * 0.005f, new Vector3(2.6f, 0.01f, 1.7f), dirt, false).localRotation = Quaternion.Euler(0, p.x * 9, 0);
            var junk = Group("Junk", old, new Vector3(-9.6f, 0, -11.2f), 12);
            Box("Crate", junk, new Vector3(0, 0.35f, 0), new Vector3(0.7f, 0.7f, 0.7f), darkWood);
            Box("Crate", junk, new Vector3(0.85f, 0.25f, 0.1f), new Vector3(0.5f, 0.5f, 0.5f), wood).localRotation = Quaternion.Euler(0, 25, 0);
            for (var i = 0; i < 4; i++) Box("Plank", junk, new Vector3(-1.1f, 0.05f + i * 0.07f, 0), new Vector3(0.22f, 0.05f, 1.9f), i % 2 == 0 ? wood : darkWood, false).localRotation = Quaternion.Euler(0, i * 23, 0);

            // указатели нужны новичку, поэтому стоят всегда
            var always = Stage("LookAll", 0);
            Arrow(always, StationIds.Intake, new Vector3(2.5f, 0, 2.9f));
            // с места появления должны быть видны стол, приёмка и магазин: стрелка стоит в просвете между столом и приёмкой, правее дорожки
            Arrow(always, StationIds.Shop, new Vector3(1.45f, 0, -4f));

            // 2. Штатный сотрудник: зелень и цветы
            var tidy = Stage("Look2_Tidy", 1);
            foreach (var (x, z) in new[] { (-3.6f, -11.4f), (4.5f, 10.5f), (-10f, -10.9f), (6.1f, 9.9f), (13.9f, -5.8f), (14.2f, 0.4f), (-16.5f, -11.4f), (15.6f, 8.2f) }) Bush(tidy, x, z, 0.9f, leaves);
            void Bed(Transform parent, float x, float z, float w, float l)
            {
                var bed = Group("FlowerBed", parent, new Vector3(x, 0, z));
                Box("Soil", bed, new Vector3(0, 0.05f, 0), new Vector3(w, 0.1f, l), darkWood, false);
                var n = Mathf.RoundToInt(Mathf.Max(w, l) / 0.3f);
                for (var i = 0; i < n; i++)
                {
                    var at = -0.5f + (i + 0.5f) / n;
                    Shape("Flower", blob, bed, new Vector3(w > l ? at * w : 0, 0.24f, w > l ? 0 : at * l), Vector3.one * 0.24f, i % 3 == 0 ? flowerA : i % 3 == 1 ? flowerB : flowerC);
                }
            }
            Bed(tidy, 6.35f, 8.6f, 0.4f, 2.4f); Bed(tidy, 11.65f, 8.6f, 0.4f, 2.4f); Bed(tidy, -2.6f, 8.6f, 0.4f, 2.2f); Bed(tidy, 5.2f, -12.4f, 5, 0.4f); Bed(tidy, -5.6f, -12.4f, 3, 0.4f);
            var post = Group("Crossroads", tidy, new Vector3(2.2f, 0, -11.3f), 20);
            Put(Kit("SIGN-post"), "Post", post, Vector3.zero, 0, Vector3.one * 3.6f); Pole(post, 0.1f, 1.7f);
            var plate = Group("Plate", tidy, new Vector3(7.1f, 0, -0.35f), 70);
            Put(Kit("SIGN-plate"), "Board", plate, Vector3.zero, 0, Vector3.one * 0.8f); Pole(plate, 0.25f, 0.9f);

            // 3. Бригадир: место для людей
            var brigade = Stage("Look3_Brigade", 2);
            foreach (var (x, z) in new[] { (-1.2f, -1.2f), (1.9f, -0.6f), (7.9f, 1.6f), (6.7f, -7.3f), (-7.2f, -9.6f) })
            {
                var l = Group("Lantern", brigade, new Vector3(x, 0, z));
                Box("Post", l, new Vector3(0, 1.2f, 0), new Vector3(0.1f, 2.4f, 0.1f), darkWood, false);
                Box("Head", l, new Vector3(0, 2.5f, 0), new Vector3(0.24f, 0.3f, 0.24f), Lamp("LampWarm", 0xFFD98A), false);
                Shape("Cap", cone, l, new Vector3(0, 2.65f, 0), new Vector3(0.24f, 0.2f, 0.24f), dark);
                Pole(l, 0.08f, 2.4f);
            }
            var hut = Group("Hut", brigade, new Vector3(-15, 0, -11));
            Box("Walls", hut, new Vector3(0, 1.15f, 0), new Vector3(4, 2.3f, 2.6f), wood);
            foreach (var s in new[] { -1, 1 }) Box("Roof", hut, new Vector3(0, 2.62f, 0.75f * s), new Vector3(4.5f, 0.12f, 1.85f), roof, false).localRotation = Quaternion.Euler(28 * s, 0, 0);
            Box("Gable", hut, new Vector3(0, 2.45f, 0), new Vector3(3.9f, 0.5f, 1.3f), wood, false);
            Box("Door", hut, new Vector3(-0.9f, 0.95f, 1.32f), new Vector3(0.85f, 1.9f, 0.06f), darkWood, false);
            Box("Window", hut, new Vector3(0.8f, 1.3f, 1.32f), new Vector3(0.9f, 0.7f, 0.06f), glass, false);
            // сено прибавляется с пастбищем
            for (var level = 1; level <= 3; level++)
            {
                var bales = Stage("Hay" + level, 0, FarmLook.Stages - 1, UpgradeIds.Pasture, level * 2 - 1);
                for (var i = 0; i < 3; i++) Hay(bales, new Vector3(-20.2f - level * 1.9f + (i == 2 ? 0.8f : i * 1.6f) * 0.55f, i == 2 ? 1.02f : 0, -11.6f + (level % 2) * 0.3f), hay);
            }

            // 4. Начальник участка: камень и запасы
            var section = Stage("Look4_Section", 3);
            foreach (var x in new[] { -13.2f, -17f })
            {
                var silo = Group("Silo", section, new Vector3(x, 0, 22.5f));
                Cylinder("Tank", silo, new Vector3(0, 3.1f, 0), new Vector3(3.2f, 3.1f, 3.2f), steel);
                foreach (var y in new[] { 1.2f, 2.8f, 4.4f, 6f }) Cylinder("Ring", silo, new Vector3(0, y, 0), new Vector3(3.28f, 0.06f, 3.28f), teal);
                Shape("Cap", cone, silo, new Vector3(0, 6.2f, 0), new Vector3(1.75f, 1.2f, 1.75f), roof);
            }
            void Flag(Transform parent, float x, float z, Material cloth)
            {
                var f = Group("Flag", parent, new Vector3(x, 0, z));
                Box("Pole", f, new Vector3(0, 2.6f, 0), new Vector3(0.08f, 5.2f, 0.08f), cream, false);
                Box("Cloth", f, new Vector3(0.55f, 4.7f, 0), new Vector3(1.05f, 0.65f, 0.03f), cloth, false);
                Pole(f, 0.08f, 3);
            }
            Flag(section, 6.1f, 11, teal);
            for (var i = 0; i < 9; i++) Shape("Stone", blob, section, new Vector3(-1.15f, 0.06f, -8.6f + i * 1.2f), new Vector3(0.3f, 0.2f, 0.3f), cream);
            for (var i = 0; i < 9; i++) Shape("Stone", blob, section, new Vector3(1.15f, 0.06f, -8.6f + i * 1.2f), new Vector3(0.3f, 0.2f, 0.3f), cream);

            // 5. Управляющий производством: бетон, провода, склад
            var plant = Stage("Look5_Plant", 4);
            Box("Apron", plant, new Vector3(9, 0.012f, 5.2f), new Vector3(8.4f, 0.024f, 4.2f), concrete, false);
            foreach (var x in new[] { 5.6f, 12.4f }) Box("Line", plant, new Vector3(x, 0.03f, 5.2f), new Vector3(0.14f, 0.02f, 4), stripe, false);
            for (var i = 0; i < 5; i++)
            {
                var pole = Group("PowerPole", plant, new Vector3(-30 + i * 13, 0, 32));
                Box("Post", pole, new Vector3(0, 3.6f, 0), new Vector3(0.22f, 7.2f, 0.22f), darkWood, false);
                Box("Bar", pole, new Vector3(0, 6.7f, 0), new Vector3(0.14f, 0.14f, 1.8f), darkWood, false);
                if (i < 4) foreach (var s in new[] { -0.8f, 0.8f }) Box("Wire", pole, new Vector3(6.5f, 6.75f, s), new Vector3(13, 0.03f, 0.03f), dark, false);
            }
            var tower = Group("WaterTower", plant, new Vector3(-23, 0, 23));
            foreach (var x in new[] { -1f, 1f }) foreach (var z in new[] { -1f, 1f }) Box("Leg", tower, new Vector3(x, 2.4f, z), new Vector3(0.18f, 4.8f, 0.18f), metal, false);
            Cylinder("Tank", tower, new Vector3(0, 6, 0), new Vector3(3.4f, 1.3f, 3.4f), teal);
            Shape("Cap", cone, tower, new Vector3(0, 7.3f, 0), new Vector3(1.85f, 1, 1.85f), roof);
            var store = Group("Store", plant, new Vector3(22, 0, 4));
            for (var i = 0; i < 3; i++) Box("Container", store, new Vector3(i == 2 ? 0.4f : 0, i == 2 ? 3.9f : 1.3f, i == 1 ? 6.6f : i == 2 ? 3 : 0), new Vector3(2.6f, 2.6f, 6), i == 0 ? teal : i == 1 ? roof : cream, false);

            // 6. Директор объекта: завод за полем, флаги и золотая овца
            var director = Stage("Look6_Director", 5);
            var works = Group("Works", director, new Vector3(4, 0, 39));
            Box("Hall", works, new Vector3(0, 4, 0), new Vector3(30, 8, 9), teal, false);
            Box("Band", works, new Vector3(0, 7.6f, -4.55f), new Vector3(30.2f, 0.5f, 0.1f), cream, false);
            for (var i = 0; i < 6; i++) Box("Tooth", works, new Vector3(-12.5f + i * 5, 8.6f, 0), new Vector3(4.2f, 1.6f, 9), roof, false).localRotation = Quaternion.Euler(0, 0, 18);
            for (var i = 0; i < 9; i++) Box("Window", works, new Vector3(-12 + i * 3, 4.3f, -4.54f), new Vector3(1.8f, 1.9f, 0.08f), Lamp("WindowLit", 0xF6DC8E), false);
            foreach (var x in new[] { -18f, 17.5f, 20.5f })
            {
                Cylinder("Chimney", works, new Vector3(x, 7, 1), new Vector3(1.6f, 7, 1.6f), cream);
                Cylinder("Band", works, new Vector3(x, 12.6f, 1), new Vector3(1.66f, 0.5f, 1.66f), roof);
            }
            Letters(works, "AK45", new Vector3(0, 6.5f, -4.65f), 0, new Vector2(8, 2), new Color(0.98f, 0.94f, 0.85f));
            foreach (var (x, z) in new[] { (-3.2f, -12.2f), (3.2f, -12.2f), (14.9f, 2f), (14.9f, 5f) }) Flag(director, x, z, x > 10 ? roof : teal);
            var plinth = Group("Statue", director, new Vector3(5.2f, 0, 6.4f), 200);
            Box("Plinth", plinth, new Vector3(0, 0.35f, 0), new Vector3(0.9f, 0.7f, 1.3f), cream);
            Mesh far = AssetDatabase.LoadAssetAtPath<Mesh>(Generated + "FarSheep.asset"), fleece = AssetDatabase.LoadAssetAtPath<Mesh>(Generated + "FarFleece.asset");
            Shape("Body", far, plinth, new Vector3(0, 0.7f, 0), Vector3.one, statue).GetComponent<Renderer>().sharedMaterials = new[] { statue, statue };
            Shape("Fleece", fleece, plinth, new Vector3(0, 0.7f + SheepMeshes.CentreHeight, 0), Vector3.one, statue);
            Box("Apron", director, new Vector3(0, 0.012f, 4), new Vector3(4.4f, 0.024f, 2.6f), concrete, false);

            foreach (var p in look.pieces) p.thing.SetActive(p.from == 0 && p.upgrade == "");
        }

        /// <summary>Прямоугольник на земле с повтором рисунка каждые два метра.</summary>
        static Mesh Tile(float w, float l)
        {
            var m = new Mesh { name = "Tile" };
            m.vertices = new[] { new Vector3(-w / 2, 0, -l / 2), new Vector3(-w / 2, 0, l / 2), new Vector3(w / 2, 0, l / 2), new Vector3(w / 2, 0, -l / 2) };
            m.uv = new[] { Vector2.zero, new Vector2(0, l / 2), new Vector2(w / 2, l / 2), new Vector2(w / 2, 0) };
            m.triangles = new[] { 0, 1, 2, 0, 2, 3 };
            m.RecalculateNormals();
            m.RecalculateBounds();
            return m;
        }

        static void Hay(Transform parent, Vector3 pos, Material m)
        {
            var t = Group("Bale", parent, pos);
            var c = Cylinder("Roll", t, new Vector3(0, 0.55f, 0), new Vector3(1.1f, 0.5f, 1.1f), m);
            c.localRotation = Quaternion.Euler(90, 0, 0);
            if (pos.y == 0) Solid(t, new Vector3(0, 0.55f, 0), new Vector3(1.05f, 1.1f, 1));
        }

        static Transform Cylinder(string name, Transform parent, Vector3 pos, Vector3 size, Material mat)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            go.name = name;
            Object.DestroyImmediate(go.GetComponent<Collider>());
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localScale = size;
            go.GetComponent<Renderer>().sharedMaterial = mat;
            return go.transform;
        }

        // ---------- собака ----------

        /// <summary>DOG-01: в модели есть скелет и настоящие движения; виляние хвостом добавляет код.</summary>
        static void DogModel(Transform parent)
        {
            const string path = KitFolder + "DOG-01.fbx";
            var importer = (ModelImporter)AssetImporter.GetAtPath(path);
            importer.bakeAxisConversion = true;
            importer.importCameras = importer.importLights = false;
            importer.importAnimation = true;
            importer.animationType = ModelImporterAnimationType.Legacy;
            importer.SaveAndReimport();
            Debug.Log("DOG takes=" + string.Join(",", importer.defaultClipAnimations.Select(c => c.takeName)));
            var clips = importer.defaultClipAnimations.GroupBy(c => c.takeName.Substring(c.takeName.LastIndexOf('|') + 1)).Select(g => g.FirstOrDefault(c => c.takeName.Contains("Armature")) ?? g.First()).ToArray();
            foreach (var c in clips) { c.name = c.takeName.Substring(c.takeName.LastIndexOf('|') + 1); c.loopTime = true; c.wrapMode = WrapMode.Loop; }
            importer.clipAnimations = clips;
            importer.SaveAndReimport();
            var go = (GameObject)PrefabUtility.InstantiatePrefab(AssetDatabase.LoadAssetAtPath<GameObject>(path));
            go.transform.SetParent(parent, false);
            go.transform.localRotation = Quaternion.Euler(0, 180, 0);
            go.transform.localScale = Vector3.one * 0.25f;
            foreach (var r in go.GetComponentsInChildren<Renderer>()) r.sharedMaterials = r.sharedMaterials.Select(m => KitMaterial("palette")).ToArray();
            dog.body = go.GetComponent<Animation>();
            dog.body.playAutomatically = false;
            dog.body.cullingType = AnimationCullingType.BasedOnRenderers;
            dog.tail = go.GetComponentsInChildren<Transform>().First(x => x.name.ToLowerInvariant().Contains("tail"));
            Debug.Log("DOG clips=" + string.Join(",", clips.Select(c => c.name)) + " tail=" + dog.tail.name + " bones=" + go.GetComponentInChildren<SkinnedMeshRenderer>().bones.Length);
        }
    }
}
