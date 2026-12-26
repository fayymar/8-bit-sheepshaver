using System.Collections.Generic;
using System.IO;
using System.Linq;
using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using Strigal.UI;
using Strigal.World;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.UI;

namespace Strigal.EditorTools
{
    /// <summary>Собирает сцену Farm.unity с нуля: graybox, свет, игрок, интерфейс. Метры, Y вверх.</summary>
    public static partial class FarmBuilder
    {
        public const string ScenePath = "Assets/Strigal/World/Farm.unity";
        const string Generated = "Assets/Strigal/Art/Generated/";
        const string TableModel = "Assets/Strigal/Art/TABLE-01/TABLE-01.fbx";

        static Material grass, meadow, dirt, wood, darkWood, plaster, roof, teal, cream, wool, dark, metal, leaves, skin, sleeve, shorn, goldWool;
        static Mesh cone, blob;
        static GameRoot root;
        static Font font;
        static Herd herd;
        static ShopCounter shop;
        static Transform motorPost;
        static ShearingTable shearingTable;

        [MenuItem("Strigal/Build Farm Scene")]
        public static void Build()
        {
            Directory.CreateDirectory(Generated);
            Directory.CreateDirectory("Assets/Strigal/Data");
            AssetDatabase.Refresh();
            SetupPipeline();
            ProjectSettings();

            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            Palette();
            font = AssetDatabase.LoadAssetAtPath<Font>("Assets/Strigal/UI/Fonts/LiberationSans.ttf");
            cone = Save(LowPolyMeshes.Cone(7), "Cone.asset");
            blob = Save(LowPolyMeshes.Blob(0.035f), "Blob.asset");
            Lighting();
            Sky();
            root = new GameObject("Game").AddComponent<GameRoot>();
            herd = root.gameObject.AddComponent<Herd>();
            herd.root = root;
            var farm = new GameObject("Farm").transform;
            Ground(farm);
            Pen(farm);
            // со стола вбок, к калитке и в загон; дальше на своё место
            herd.table = Table(farm, StationIds.Table, new Vector3(0, 0, 7), 0, new Vector3(-1.3f, 0, 6.2f), new Vector3(-2.6f, 0, 4.2f), new Vector3(-5, 0, 4), new Vector3(-7, 0, 4));
            herd.goldTable = Table(farm, StationIds.GoldTable, new Vector3(-2.9f, 0, -5.4f), 180, new Vector3(-3.4f, 0, -3.2f), new Vector3(-3.4f, 0, 4), new Vector3(-5, 0, 4), new Vector3(-7, 0, 4));
            Gold();
            Crew();
            Intake(farm);
            Shop(farm);
            RoomSeven(farm);
            Scenery(farm);
            Looks(farm);
            StoryRoom(farm, farm.Find("RoomSeven"));
            Player();

            foreach (var r in farm.GetComponentsInChildren<Renderer>())
                if (r.GetComponentInParent<PenGate>() == null && r.GetComponentInParent<DoorSeven>() == null && r.GetComponentInParent<SheepActor>() == null && r.GetComponentInParent<ShearingTable>() == null && !r.transform.IsChildOf(herd.goldTable.transform.parent) && !r.transform.IsChildOf(motorPost)) GameObjectUtility.SetStaticEditorFlags(r.gameObject, StaticEditorFlags.BatchingStatic);
            EditorSceneManager.SaveScene(scene, ScenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            AssetDatabase.SaveAssets();
            Debug.Log("FARM_OK table=" + (File.Exists(TableModel) ? "TABLE-01" : "placeholder") + " pipeline=" + GraphicsSettings.currentRenderPipeline.GetType().Name);
        }

        // ---------- проект ----------

        static void ProjectSettings()
        {
            PlayerSettings.companyName = "Strigal";
            PlayerSettings.productName = "Strigal";
            PlayerSettings.bundleVersion = "0.15.0-m15";
            PlayerSettings.colorSpace = ColorSpace.Linear;
            PlayerSettings.runInBackground = true;
            PlayerSettings.fullScreenMode = FullScreenMode.FullScreenWindow;
            PlayerSettings.resizableWindow = true;
            PlayerSettings.WebGL.template = "PROJECT:Strigal";
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Disabled; // релизный формат решается в M17
            PlayerSettings.WebGL.decompressionFallback = false;
            QualitySettings.vSyncCount = 1;
        }

        static void SetupPipeline()
        {
            const string rendererPath = Generated + "Renderer.asset", assetPath = Generated + "URP.asset";
            var renderer = AssetDatabase.LoadAssetAtPath<UniversalRendererData>(rendererPath);
            if (renderer == null) AssetDatabase.CreateAsset(renderer = ScriptableObject.CreateInstance<UniversalRendererData>(), rendererPath);
            var urp = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(assetPath);
            if (urp == null) AssetDatabase.CreateAsset(urp = UniversalRenderPipelineAsset.Create(renderer), assetPath);
            urp.shadowDistance = 45;
            urp.shadowCascadeCount = 2;
            urp.msaaSampleCount = 4;
            var so = new SerializedObject(urp);
            so.FindProperty("m_SoftShadowsSupported").boolValue = true;
            so.FindProperty("m_MainLightShadowmapResolution").intValue = 2048;
            so.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(urp);
            GraphicsSettings.defaultRenderPipeline = urp;
            var level = QualitySettings.GetQualityLevel();
            for (var i = 0; i < QualitySettings.names.Length; i++) { QualitySettings.SetQualityLevel(i, false); QualitySettings.renderPipeline = urp; }
            QualitySettings.SetQualityLevel(level, false);
        }

        static void Palette()
        {
            grass = Mat("Grass", 0x8DB255); meadow = Mat("Meadow", 0x7AA24A); dirt = Mat("Dirt", 0xC9A66B);
            wood = Mat("Wood", 0xB07A45); darkWood = Mat("DarkWood", 0x7A5230); plaster = Mat("Plaster", 0xE9DDC0);
            roof = Mat("Roof", 0xB5532F); teal = Mat("Teal", 0x4F7F7A); cream = Mat("Cream", 0xF8F0DB);
            wool = Mat("Wool", 0xF2EBDA); dark = Mat("Dark", 0x40352D); metal = Mat("Metal", 0x9AA3A6);
            leaves = Mat("Leaves", 0x5E8C4A); skin = Mat("Glove", 0x9A7350); sleeve = Mat("Sleeve", 0x4B6B8A); shorn = Mat("Shorn", 0xE2BFA4);
            goldWool = Mat("GoldWool", 0xF5B921);
            goldWool.EnableKeyword("_EMISSION");
            goldWool.SetColor("_EmissionColor", new Color(0.32f, 0.19f, 0.01f));
            goldWool.globalIlluminationFlags = MaterialGlobalIlluminationFlags.RealtimeEmissive;
        }

        static Material Mat(string name, int rgb)
        {
            var path = Generated + name + ".mat";
            var m = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (m == null) AssetDatabase.CreateAsset(m = new Material(Shader.Find("Universal Render Pipeline/Lit")), path);
            m.color = new Color32((byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb, 255);
            m.SetFloat("_Smoothness", 0f);
            return m;
        }

        static T Save<T>(T asset, string file) where T : Object
        {
            var existing = AssetDatabase.LoadAssetAtPath<T>(Generated + file);
            if (existing == null) { AssetDatabase.CreateAsset(asset, Generated + file); return asset; }
            asset.name = existing.name;
            EditorUtility.CopySerialized(asset, existing);
            return existing;
        }

        // ---------- кирпичики ----------

        static Transform Group(string name, Transform parent, Vector3 pos, float yaw = 0)
        {
            var t = new GameObject(name).transform;
            t.SetParent(parent, false);
            t.localPosition = pos;
            t.localRotation = Quaternion.Euler(0, yaw, 0);
            return t;
        }

        static Transform Box(string name, Transform parent, Vector3 pos, Vector3 size, Material mat, bool solid = true)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
            go.name = name;
            if (!solid) Object.DestroyImmediate(go.GetComponent<Collider>());
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localScale = size;
            go.GetComponent<Renderer>().sharedMaterial = mat;
            return go.transform;
        }

        static Transform Shape(string name, Mesh mesh, Transform parent, Vector3 pos, Vector3 size, Material mat)
        {
            var go = new GameObject(name, typeof(MeshFilter), typeof(MeshRenderer));
            go.GetComponent<MeshFilter>().sharedMesh = mesh;
            go.GetComponent<Renderer>().sharedMaterial = mat;
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localScale = size;
            return go.transform;
        }

        static void Solid(Transform parent, Vector3 center, Vector3 size)
        {
            var c = parent.gameObject.AddComponent<BoxCollider>();
            c.center = center;
            c.size = size;
        }

        /// <summary>Забор из столбов и двух жердей; коллайдер сплошной, чтобы не пролезть между жердями.</summary>
        static void Fence(Transform parent, Vector3 a, Vector3 b, float colliderHeight, Material posts = null, Material rails = null, bool sections = false, bool modules = false)
        {
            posts = posts != null ? posts : darkWood; rails = rails != null ? rails : wood;
            var length = Vector3.Distance(a, b);
            var t = Group("Fence", parent, a);
            t.localRotation = Quaternion.LookRotation(b - a);
            if (sections) Sections(t, length);
            if (modules)
            {
                var n = Mathf.Max(1, Mathf.RoundToInt(length / 3f));
                for (var i = 0; i < n; i++) Put(Kit("PEN-C-fence"), "Module", t, new Vector3(0, 0, length / n * (i + 0.5f)), 90, new Vector3(length / n / 3f, 1, 1));
                sections = true;
            }
            var spans = Mathf.Max(1, Mathf.RoundToInt(length / 2f));
            for (var i = 0; i <= spans && !sections; i++) Box("Post", t, new Vector3(0, 0.6f, length * i / spans), new Vector3(0.14f, 1.2f, 0.14f), posts, false);
            foreach (var y in sections ? new float[0] : new[] { 0.45f, 0.9f }) Box("Rail", t, new Vector3(0, y, length / 2), new Vector3(0.06f, 0.13f, length), rails, false);
            Solid(t, new Vector3(0, colliderHeight / 2, length / 2), new Vector3(0.14f, colliderHeight, length));
        }

        static Mesh fencePost, fenceRails;
        static Material fenceWood;
        const float SectionSpan = 1.417f; // convert.py, строка SPAN

        /// <summary>PEN-01 B: столбы и жерди набора. Столбы не растягиваются, жерди подгоняются под шаг на несколько процентов.</summary>
        static void Sections(Transform fence, float length)
        {
            if (fencePost == null)
            {
                const string folder = "Assets/Strigal/Art/PEN-01-B/";
                var model = SheepMeshes.Import(folder + "PEN-01-B.fbx");
                // секция вдоль X, забор строится вдоль Z
                Mesh Piece(string name, params string[] parts)
                {
                    var m = new Mesh();
                    m.CombineMeshes(parts.Select(p => model.GetComponentsInChildren<MeshFilter>().Single(f => f.name == p))
                        .Select(f => new CombineInstance { mesh = f.sharedMesh, transform = Matrix4x4.Rotate(Quaternion.Euler(0, 90, 0)) * f.transform.localToWorldMatrix }).ToArray(), true, true);
                    return Save(m, name + ".asset");
                }
                fencePost = Piece("FencePost", "post");
                fenceRails = Piece("FenceRails", "rail_low", "rail_high");
                fenceWood = Mat("FenceWood", 0xFFFFFF);
                fenceWood.mainTexture = AssetDatabase.LoadAssetAtPath<Texture2D>(folder + "Trim_Sheet_diffuse.png");
            }
            var spans = Mathf.Max(1, Mathf.RoundToInt(length / SectionSpan));
            var step = length / spans;
            for (var i = 0; i <= spans; i++) Shape("Post", fencePost, fence, new Vector3(0, 0, step * i), Vector3.one, fenceWood);
            for (var i = 0; i < spans; i++) Shape("Rails", fenceRails, fence, new Vector3(0, 0, step * (i + 0.5f)), new Vector3(1, 1, step / SectionSpan), fenceWood);
        }

        static void Sign(Transform parent, string stationId, Vector3 pos, float yaw, Vector2 size, bool board = true)
        {
            var t = Group("Sign", parent, pos, yaw);
            if (board) Box("Board", t, Vector3.zero, new Vector3(size.x, size.y, 0.06f), darkWood, false);
            var canvas = new GameObject("Label", typeof(Canvas)).GetComponent<Canvas>();
            canvas.renderMode = RenderMode.WorldSpace;
            var rect = canvas.GetComponent<RectTransform>();
            rect.SetParent(t, false);
            rect.localPosition = new Vector3(0, 0, -0.04f);
            rect.localScale = Vector3.one * 0.004f;
            rect.sizeDelta = size / 0.004f;
            var text = new GameObject("Text", typeof(Text)).GetComponent<Text>();
            text.rectTransform.SetParent(rect, false);
            text.rectTransform.anchorMin = Vector2.zero;
            text.rectTransform.anchorMax = Vector2.one;
            text.rectTransform.sizeDelta = Vector2.zero;
            text.font = font;
            text.fontSize = Mathf.RoundToInt(size.y / 0.004f * 0.55f);
            text.alignment = TextAnchor.MiddleCenter;
            text.color = new Color(0.98f, 0.94f, 0.85f);
            var label = t.gameObject.AddComponent<LocalizedLabel>();
            label.root = root;
            label.key = "station." + stationId + ".name";
            label.label = text;
        }

        static T StationOn<T>(Transform t, string id) where T : Station
        {
            var s = t.gameObject.AddComponent<T>();
            s.stationId = id;
            return s;
        }

        // ---------- ферма ----------

        static void Lighting()
        {
            var sun = new GameObject("Sun").AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.transform.rotation = Quaternion.Euler(42, 35, 0);
            sun.color = new Color(1f, 0.93f, 0.80f);
            sun.intensity = 1.25f;
            sun.shadows = LightShadows.Soft;
            sun.shadowStrength = 0.75f;
            RenderSettings.sun = sun;
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.62f, 0.70f, 0.78f);
            RenderSettings.ambientEquatorColor = new Color(0.60f, 0.58f, 0.50f);
            RenderSettings.ambientGroundColor = new Color(0.36f, 0.36f, 0.26f);
            RenderSettings.defaultReflectionMode = DefaultReflectionMode.Custom;
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.fogColor = new Color(0.81f, 0.89f, 0.92f);
            RenderSettings.fogStartDistance = 30;
            RenderSettings.fogEndDistance = 90;
        }

        const float HallWest = -7.6f;
        static Transform narrow, wide, yard, dirtPaths, stonePaths;

        static void Ground(Transform farm)
        {
            var t = Group("Ground", farm, Vector3.zero);
            Box("Meadow", t, new Vector3(0, -0.55f, 0), new Vector3(160, 1, 160), meadow, false);
            yard = Box("Yard", t, new Vector3(-7, -0.5f, 2), new Vector3(54, 1, 34), grass);
            dirtPaths = Group("DirtPaths", t, Vector3.zero);
            stonePaths = Group("StonePaths", t, Vector3.zero);
            var stone = Mat("Cobble", 0xF4EAD8);
            stone.mainTexture = AssetDatabase.LoadAssetAtPath<Texture2D>("Assets/Strigal/Art/M11/cobblestone.png");
            void Path(string name, float x, float z, float w, float l)
            {
                Box(name, dirtPaths, new Vector3(x, 0.01f, z), new Vector3(w, 0.02f, l), dirt, false);
                Shape(name, Save(Tile(w, l), "Path_" + name + ".asset"), stonePaths, new Vector3(x, 0.02f, z), Vector3.one, stone);
            }
            Path("PathMain", 0, -3.4f, 1.8f, 15);
            Path("PathPen", -2.5f, 4, 5, 1.6f);
            Path("PathIntake", 4.6f, 4, 9.2f, 1.6f);
            Path("PathIntakeDoor", 9, 5, 1.8f, 3.6f);
            Path("PathShop", 3.8f, -3, 6, 1.6f);
            Path("PathDoor", 5.6f, -9.5f, 11.2f, 1.4f);
            // граница участка
            Vector3 sw = new Vector3(-29, 0, -13), se = new Vector3(17, 0, -13), ne = new Vector3(17, 0, 17), nw = new Vector3(-29, 0, 17);
            // южная сторона с воротами: через них приехал новый работник, открыть их нельзя
            const float GateHalf = 2.05f;
            Fence(t, sw, new Vector3(-GateHalf, 0, -13), 3); Fence(t, new Vector3(GateHalf, 0, -13), se, 3); Fence(t, se, ne, 3);
            Put(Kit("PEN-C-gate"), "FarmGate", t, new Vector3(0, 0, -13), 0, Vector3.one * 0.95f);
            Solid(Group("GateWall", t, new Vector3(0, 0, -13)), new Vector3(0, 1.5f, 0), new Vector3(GateHalf * 2, 3, 0.14f)); Fence(t, nw, sw, 3);
            // северная сторона раздвигается, когда появляется автоцех
            narrow = Group("NorthFence", t, Vector3.zero);
            Fence(narrow, ne, nw, 3);
            wide = Group("HallFence", t, Vector3.zero);
            Vector3 w1 = new Vector3(HallWest, 0, 17), w2 = new Vector3(HallWest, 0, 30), w3 = new Vector3(17, 0, 30);
            Fence(wide, ne, w3, 3); Fence(wide, w3, w2, 3); Fence(wide, w2, w1, 3); Fence(wide, w1, nw, 3);
            // двор кончается на z = 19, под цехом нужна своя земля
            Box("HallYard", wide, new Vector3((HallWest + 17) / 2, -0.5f, 24.75f), new Vector3(17 - HallWest + 1, 1, 11.5f), grass);
            wide.gameObject.SetActive(false);
        }

        static void Pen(Transform farm)
        {
            var t = Group("Pen", farm, Vector3.zero);
            herd.pens = PenLayout.Sizes.Select(s => PenSize(t, s)).ToArray();

            var gate = Group("Gate", t, new Vector3(-5, 0, 3.27f));
            var station = StationOn<PenGate>(gate, StationIds.Pen);
            station.hinge = Group("Hinge", gate, Vector3.zero);
            // GATE-01: створка подогнана под проём, столбы стоят на месте
            var leafKit = Kit("GATE-01", "leaf");
            var fit = 1.44f / leafKit.Mesh.bounds.size.x;
            Put(leafKit, "Leaf", station.hinge, new Vector3(0, 0, -leafKit.Mesh.bounds.min.x * fit), -90, new Vector3(fit, 0.92f, 1));
            Put(Kit("GATE-01", "posts"), "Posts", gate, new Vector3(0, 0, 0.73f), -90, new Vector3(0.93f, 1, 1));
            station.leaf = station.hinge.gameObject.AddComponent<BoxCollider>();
            station.leaf.center = new Vector3(0, 0.8f, 0.73f);
            station.leaf.size = new Vector3(0.1f, 1.6f, 1.46f);
            station.doorway = new Bounds(new Vector3(-5.7f, 1, 4), new Vector3(2.3f, 2, 2.2f));
            station.herd = herd;
            Box("SignPost", t, new Vector3(-4.95f, 1.1f, 5.6f), new Vector3(0.12f, 2.2f, 0.12f), darkWood, false);
            Sign(t, StationIds.Pen, new Vector3(-4.85f, 1.95f, 5.6f), -90, new Vector2(1.3f, 0.42f));

            Sheep(t);
        }

        /// <summary>
        /// Ограда одного размера; включается та, что куплена. До 40 овец — секции PEN-01 B, от 70 — длинные секции PEN-01 C:
        /// порог временный, где менять вид, решает владелец.
        /// </summary>
        static GameObject PenSize(Transform pen, PenLayout.Size s)
        {
            var t = Group("Pen_" + s.Capacity, pen, Vector3.zero);
            float w = s.West, e = PenLayout.GateX, lo = PenLayout.AisleZ - s.Half, hi = PenLayout.AisleZ + s.Half;
            var big = s.Capacity >= 70;
            void Side(float ax, float az, float bx, float bz) => Fence(t, new Vector3(ax, 0, az), new Vector3(bx, 0, bz), 1.6f, darkWood, wood, !big, big);
            Side(w, lo, e, lo); Side(e, hi, w, hi); Side(w, hi, w, lo); Side(e, lo, e, 3.2f); Side(e, 4.8f, e, hi);
            Box("Straw", t, new Vector3((w + e) / 2, 0.01f, PenLayout.AisleZ), new Vector3(s.Width - 0.4f, 0.02f, s.Half * 2 - 0.4f), dirt, false);
            Box("Trough", t, new Vector3(w + 0.45f, 0.25f, PenLayout.AisleZ), new Vector3(0.5f, 0.5f, 1.6f), darkWood);
            t.gameObject.SetActive(s.Capacity == PenLayout.Sizes[0].Capacity);
            return t.gameObject;
        }

        /// <summary>SHEEP-01: шуба по сегментам, тело под ней, морда и ноги модели. Начало Fleece — центр туловища.</summary>
        static void Sheep(Transform parent)
        {
            var actor = Group("Sheep", parent, Vector3.zero).gameObject.AddComponent<SheepActor>();
            var t = Group("Model", actor.transform, Vector3.zero);
            actor.herd = herd;
            actor.model = t;
            herd.template = actor;
            var source = SheepMeshes.Import(SheepMeshes.Model);
            var colours = new Dictionary<string, Material> { ["dark"] = Mat("SheepFace", 0x353535), ["white"] = cream, ["nose"] = Mat("SheepNose", 0x141414), ["hoof"] = Mat("SheepHoof", 0x4B413C) };
            var centre = new Vector3(0, SheepMeshes.CentreHeight, 0);
            Transform Piece(string name)
            {
                var part = SheepMeshes.Take(source, name);
                var p = Shape(name, Save(part.Mesh, "Sheep_" + name + ".asset"), t, centre + part.Pivot, Vector3.one, dark);
                p.GetComponent<Renderer>().sharedMaterials = part.Materials.Select(m => colours[m]).ToArray();
                return p;
            }
            var coat = Save(SheepMeshes.Split(SheepMeshes.Take(source, "coat").Mesh), "Sheep_coat.asset");
            var skinMesh = Save(SheepMeshes.Skin(coat, "Sheep_skin"), "Sheep_skin.asset");
            Shape("Body", skinMesh, t, centre, Vector3.one, shorn);
            var fleece = Group("Fleece", t, centre).gameObject.AddComponent<FleeceView>();
            fleece.coat = coat;
            fleece.skin = skinMesh;
            var curls = SheepMeshes.Curly(coat, skinMesh, "Sheep_curly", 0.075f, 0.052f, false);
            fleece.curly = Save(curls.Outer, "Sheep_curly.asset");
            fleece.curlySkin = Save(curls.Inner, "Sheep_curly_skin.asset");
            fleece.rules = Group("Rules", fleece.transform, Vector3.zero);
            fleece.rules.localScale = new Vector3(SheepMeshes.Trunk.x / Fleece.Radii.X, SheepMeshes.Trunk.y / Fleece.Radii.Y, SheepMeshes.Trunk.z / Fleece.Radii.Z);
            fleece.GetComponent<MeshRenderer>().sharedMaterial = wool;
            actor.fleece = fleece;
            Piece("head");
            actor.legs = SheepMeshes.Legs.Select(Piece).ToArray();
            Solid(actor.transform, new Vector3(0, 0.6f, 0.08f), new Vector3(0.7f, 1.2f, 1.2f));
            actor.solid = actor.GetComponent<BoxCollider>();
            actor.wool = wool; actor.goldWool = goldWool;
            actor.woolParts = new Renderer[] { fleece.GetComponent<MeshRenderer>() };
            Flock(source, centre);
            actor.gameObject.SetActive(false);
        }

        static Dog dog;

        /// <summary>Метки, отдельный стол, собака DOG-01 и дороги.</summary>
        static void Gold()
        {
            var signal = root.gameObject.AddComponent<GoldSignal>();
            signal.root = root; signal.herd = herd; signal.material = goldWool; signal.mark = Save(LowPolyMeshes.Octahedron(), "Mark.asset");
            signal.place = herd.goldTable.transform.parent.gameObject;
            goldWool.enableInstancing = true;
            EditorUtility.SetDirty(goldWool);

            var routes = root.gameObject.AddComponent<Routes>();
            routes.herd = herd;
            routes.nodes = new[]
            {
                new Vector3(-3.4f, 0, 4), new Vector3(-3.4f, 0, 0), new Vector3(-3, 0, -2.8f), new Vector3(0, 0, 3.8f), new Vector3(0, 0, -2.5f), new Vector3(0, 0, -9),
                new Vector3(3.6f, 0, 3.8f), new Vector3(3.6f, 0, -3), new Vector3(5.2f, 0, -7.5f), new Vector3(8, 0, 3.4f), new Vector3(11.5f, 0, 1), new Vector3(3.6f, 0, 9.5f),
                new Vector3(0, 0, 11), new Vector3(-3.6f, 0, 9), new Vector3(12, 0, -7), new Vector3(-3.5f, 0, -9.5f), new Vector3(6.2f, 0, 1),
                new Vector3(-3.4f, 0, 12.4f), new Vector3(3, 0, 12.4f), new Vector3(6, 0, 12.4f), new Vector3(9, 0, 12.4f), new Vector3(12.6f, 0, 12.4f), new Vector3(12.9f, 0, 6),
            }.Concat(HallNodes).Concat(PostX.SelectMany(x => new[] { new Vector3(x - 1.25f, 0, 12.7f), new Vector3(x - 1.25f, 0, 15.6f) })).ToArray();

            var t = new GameObject("Dog").transform;
            t.position = new Vector3(1.5f, 0, -9);
            dog = StationOn<Dog>(t, StationIds.Dog);
            dog.root = root; dog.herd = herd; dog.routes = routes; dog.goldTable = herd.goldTable;
            herd.dog = dog;
            var m = dog.model = Group("Model", t, Vector3.zero);
            DogModel(m);
            var touch = t.gameObject.AddComponent<BoxCollider>();
            touch.isTrigger = true; touch.enabled = false; touch.center = new Vector3(0, 0.4f, 0.1f); touch.size = new Vector3(0.5f, 0.75f, 0.95f);
            dog.touch = touch;
            m.gameObject.SetActive(false);
        }

        /// <summary>Станции подмастерьев вдоль северного забора, первыми ближние к задней двери приёмки.</summary>
        static readonly float[] PostX = { 9, 6, 12, 3, 0, -3 };

        /// <summary>Временные станции и работники из примитивов.</summary>
        static void Crew()
        {
            var t = Group("Crew", null, Vector3.zero);
            var crew = herd.crew = t.gameObject.AddComponent<CrewManager>();
            crew.root = root; crew.herd = herd; crew.routes = dog.routes;
            crew.dock = new Vector3(9, 0, 11.3f);
            crew.rest = new Vector3(-3.9f, 0, 6.4f);
            Box("BackDoor", t, new Vector3(9, 1.05f, 10.63f), new Vector3(1.3f, 2.1f, 0.08f), dark, false);
            Box("BackFrame", t, new Vector3(9, 2.2f, 10.65f), new Vector3(1.6f, 0.14f, 0.12f), cream, false);
            crew.posts = PostX.Select((x, i) =>
            {
                var p = Group("Post" + (i + 1), t, new Vector3(x, 0, 14.4f));
                var post = StationOn<CrewPost>(p, CrewIds.Station(i));
                post.root = root;
                post.seat = Group("Seat", p, new Vector3(0, 0.35f, 0), 90);
                post.work = new Vector3(x, 0, 15.45f);
                post.standing = new Vector3(x - 0.3f, 0, 12.9f);
                post.loading = new Vector3(x + 1, 0, 13.3f);
                post.wayOut = new[] { new Vector3(x - 0.9f, 0, 12.6f), new Vector3(-3.4f, 0, 12), new Vector3(-3.4f, 0, 4.4f), new Vector3(-5, 0, 4), new Vector3(-7, 0, 4) };
                Box("Top", p, new Vector3(0, 0.3f, 0), new Vector3(1.3f, 0.1f, 0.7f), wood, false);
                foreach (var s in new[] { -0.55f, 0.55f }) Box("Leg", p, new Vector3(s, 0.13f, 0), new Vector3(0.1f, 0.26f, 0.6f), darkWood, false);
                foreach (var s in new[] { -1, 1 }) Box("Side", p, new Vector3(1 + 0.32f * s, 0.38f, 0), new Vector3(0.05f, 0.7f, 0.7f), metal, false);
                foreach (var s in new[] { -1, 1 }) Box("End", p, new Vector3(1, 0.38f, 0.33f * s), new Vector3(0.64f, 0.7f, 0.05f), metal, false);
                post.fill = Box("Wool", p, new Vector3(1, 0.1f, 0), new Vector3(0.58f, 0.1f, 0.6f), wool, false);
                Solid(p, new Vector3(0.35f, 0.7f, 0), new Vector3(2f, 1.4f, 0.8f));
                p.gameObject.SetActive(false);
                return post;
            }).Concat(Hall(t, crew)).ToArray();
            crew.droverTemplate = Worker(t, "Drover", teal);
            crew.apprenticeTemplate = Worker(t, "Apprentice", roof);
            crew.loaderTemplate = Worker(t, "Loader", darkWood);
        }

        static readonly Vector3[] HallNodes = new[]
        {
            new Vector3(-4.3f, 0, 12.6f), new Vector3(-4.3f, 0, 16.4f), new Vector3(-4.3f, 0, 23.75f), new Vector3(15.3f, 0, 12.4f), new Vector3(15.3f, 0, 16.4f), new Vector3(15.3f, 0, 23.75f),
        }.Concat(Enumerable.Range(0, 5).Select(i => new Vector3(-1.5f + i * 3.7f, 0, 23.75f))).ToArray();

        /// <summary>Временный автоцех из примитивов: 16 станций в два ряда, лента с овцами над проходом, жёлоб с шерстью в приёмку.</summary>
        static CrewPost[] Hall(Transform parent, CrewManager crew)
        {
            const float Center = 23.75f, BeltX = -5.75f, BeltY = 2.3f, East = 14.6f;
            var t = Group("AutoHall", parent, Vector3.zero);
            var hall = crew.hall = t.gameObject.AddComponent<AutoHall>();
            hall.fence = narrow.gameObject; hall.wideFence = wide.gameObject;
            hall.puff = blob; hall.woolMaterial = wool;
            wool.enableInstancing = true;
            hall.beltStart = new Vector3(BeltX, 0, 5); hall.beltTop = new Vector3(BeltX, BeltY, 9.4f); hall.beltCorner = new Vector3(BeltX, BeltY, Center);
            hall.pipeline = new[] { new Vector3(-2, 4.1f, Center), new Vector3(9, 4.1f, Center), new Vector3(9, 4.1f, 9.8f), new Vector3(9, 3.1f, 9.8f) };

            var b = Group("Building", t, Vector3.zero);
            hall.building = b.gameObject;
            Box("Floor", b, new Vector3(6, 0.01f, Center), new Vector3(19.4f, 0.02f, 8.6f), plaster, false);
            Box("Path", b, new Vector3(-4.3f, 0.01f, 16.5f), new Vector3(1.2f, 0.02f, 14), dirt, false);
            foreach (var side in new[] { -1, 1 })
            {
                foreach (var x in new[] { -3.4f, 3f, 9.4f, 15.4f }) Box("Column", b, new Vector3(x, 1.8f, Center + side * 4.1f), new Vector3(0.18f, 3.6f, 0.18f), teal);
                Box("Roof", b, new Vector3(6, 3.75f, Center + side * 3f), new Vector3(19.6f, 0.12f, 3f), roof, false).localRotation = Quaternion.Euler(side * 9, 0, 0);
                Box("Beam", b, new Vector3(6, 3.5f, Center + side * 1.6f), new Vector3(19.4f, 0.14f, 0.14f), teal, false);
            }
            foreach (var x in new[] { -3.4f, 3f, 9.4f, 15.4f }) Box("Cross", b, new Vector3(x, 3.5f, Center), new Vector3(0.12f, 0.12f, 8.2f), teal, false);
            Sign(b, "auto_hall", new Vector3(-3.5f, 3f, Center - 3f), 90, new Vector2(2.2f, 0.5f));

            var feed = Group("FeedBelt", t, Vector3.zero);
            hall.belt = feed.gameObject;
            var ramp = Box("Ramp", feed, (hall.beltStart + hall.beltTop) / 2 + Vector3.down * 0.06f, new Vector3(0.9f, 0.1f, Vector3.Distance(hall.beltStart, hall.beltTop)), darkWood);
            ramp.localRotation = Quaternion.LookRotation(hall.beltTop - hall.beltStart);
            Box("Belt", feed, new Vector3(BeltX, BeltY - 0.08f, (9.4f + Center + 0.9f) / 2), new Vector3(0.9f, 0.12f, Center + 0.9f - 9.4f), dark, false);
            Box("Belt", feed, new Vector3((BeltX + East) / 2, BeltY - 0.08f, Center), new Vector3(East - BeltX, 0.12f, 1.8f), dark, false);
            foreach (var s in new[] { -1, 1 })
            {
                Box("Rail", feed, new Vector3(BeltX + s * 0.48f, BeltY, (9.4f + Center) / 2), new Vector3(0.05f, 0.18f, Center - 9.4f - (s > 0 ? 1.8f : -1.8f)), metal, false);
                Box("Rail", feed, new Vector3((BeltX + East) / 2, BeltY, Center + s * 0.92f), new Vector3(East - BeltX, 0.18f, 0.05f), metal, false);
            }
            foreach (var z in new[] { 9.6f, 13.5f, 16.5f, 20f }) Box("Leg", feed, new Vector3(BeltX, 1.1f, z), new Vector3(0.12f, 2.2f, 0.12f), metal, false);
            foreach (var x in new[] { -5.7f, 15.2f }) Box("Leg", feed, new Vector3(Mathf.Min(x, East - 0.1f), 1.1f, Center + (x < 0 ? 0 : 1f)), new Vector3(0.12f, 2.2f, 0.12f), metal);

            var pipe = Group("WoolPipe", t, Vector3.zero);
            hall.pipe = pipe.gameObject;
            void Trough(Vector3 at, Vector3 size) => Box("Trough", pipe, at, size, metal, false);
            Trough(new Vector3(6, 3.85f, Center), new Vector3(17, 0.06f, 0.62f));
            Trough(new Vector3(9, 3.85f, (Center + 9.8f) / 2), new Vector3(0.62f, 0.06f, Center - 9.8f));
            foreach (var s in new[] { -0.31f, 0.31f })
            {
                Trough(new Vector3(6, 4f, Center + s), new Vector3(17, 0.3f, 0.04f));
                Trough(new Vector3(9 + s, 4f, (Center + 9.8f) / 2 - 0.3f), new Vector3(0.04f, 0.3f, Center - 9.8f - 0.6f));
            }
            Box("Mouth", pipe, new Vector3(9, 3.5f, 9.8f), new Vector3(0.9f, 0.8f, 0.9f), teal, false);
            foreach (var x in new[] { 8.4f, 9.6f }) Box("Leg", pipe, new Vector3(x, 1.95f, 17.5f), new Vector3(0.12f, 3.9f, 0.12f), metal);

            var lamps = new[] { Lamp("LampWork", 0x6FCF5B), Lamp("LampWait", 0xF2C94C), Lamp("LampFull", 0xE0523B) };
            var posts = Enumerable.Range(0, CrewIds.MaxAuto).Select(i =>
            {
                var side = i % 2 == 0 ? -1 : 1;
                float x = -1.5f + i / 2 * 2.1f, z = Center + side * 2.45f;
                var p = Group("Auto" + (i + 1), t, new Vector3(x, 0, z));
                var post = StationOn<CrewPost>(p, CrewIds.Station(CrewIds.MaxHelpers + i));
                post.root = root;
                post.seat = Group("Seat", p, new Vector3(-0.25f, 0.35f, 0), 90);
                post.work = post.standing = new Vector3(x - 0.3f, 0, Center + side * 0.95f);
                post.loading = new Vector3(x + 0.6f, 0, Center + side * 0.95f);
                post.wayOut = new[] { new Vector3(x - 0.3f, 0, Center + side * 0.8f), new Vector3(-4.3f, 0, Center + side * 0.4f), new Vector3(-4.3f, 0, 12.6f), new Vector3(-3.4f, 0, 11), new Vector3(-3.4f, 0, 4.4f), new Vector3(-5, 0, 4), new Vector3(-7, 0, 4) };
                Box("Bed", p, new Vector3(-0.2f, 0.17f, 0), new Vector3(1.35f, 0.34f, 0.8f), metal, false);
                Box("Stripe", p, new Vector3(-0.2f, 0.25f, -side * 0.41f), new Vector3(1.35f, 0.08f, 0.02f), goldWool, false);
                foreach (var s in new[] { -1, 1 }) Box("Upright", p, new Vector3(-0.2f, 0.95f, 0.5f * s), new Vector3(1.3f, 0.07f, 0.07f), teal, false);
                foreach (var sx in new[] { -0.82f, 0.42f }) foreach (var s in new[] { -1, 1 }) Box("Post", p, new Vector3(sx, 0.8f, 0.5f * s), new Vector3(0.08f, 1.6f, 0.08f), teal, false);
                post.arms = Group("Arms", p, new Vector3(-0.2f, 0, 0));
                Box("Arch", post.arms, new Vector3(0, 1.45f, 0), new Vector3(0.14f, 0.1f, 1.1f), dark, false);
                foreach (var s in new[] { -1, 1 }) Box("Comb", post.arms, new Vector3(0, 1.0f, 0.42f * s), new Vector3(0.1f, 0.8f, 0.05f), dark, false);
                foreach (var s in new[] { -1, 1 }) Box("Side", p, new Vector3(0.78f + 0.24f * s, 0.38f, 0), new Vector3(0.05f, 0.7f, 0.7f), metal, false);
                foreach (var s in new[] { -1, 1 }) Box("End", p, new Vector3(0.78f, 0.38f, 0.33f * s), new Vector3(0.48f, 0.7f, 0.05f), metal, false);
                post.fill = Box("Wool", p, new Vector3(0.78f, 0.1f, 0), new Vector3(0.43f, 0.1f, 0.6f), wool, false);
                post.lamp = Shape("Lamp", blob, p, new Vector3(0.42f, 1.7f, -side * 0.5f), Vector3.one * 0.18f, lamps[1]).GetComponent<Renderer>();
                post.lampColors = lamps;
                Solid(p, new Vector3(0.1f, 0.8f, 0), new Vector3(1.95f, 1.6f, 1.05f));
                p.gameObject.SetActive(false);
                return post;
            }).ToArray();
            foreach (var x in new[] { hall.building, hall.belt, hall.pipe }) x.SetActive(false);
            return posts;
        }

        static Material Lamp(string name, int rgb)
        {
            var m = Mat(name, rgb);
            m.EnableKeyword("_EMISSION");
            m.SetColor("_EmissionColor", m.color * 0.7f);
            m.globalIlluminationFlags = MaterialGlobalIlluminationFlags.RealtimeEmissive;
            return m;
        }

        static CrewWorker Worker(Transform parent, string name, Material clothes)
        {
            var t = Group(name, parent, Vector3.zero);
            var w = t.gameObject.AddComponent<CrewWorker>();
            var m = w.model = Group("Model", t, Vector3.zero);
            foreach (var x in new[] { -0.1f, 0.1f }) Box("Leg", m, new Vector3(x, 0.38f, 0), new Vector3(0.15f, 0.76f, 0.17f), dark, false);
            Box("Body", m, new Vector3(0, 1.05f, 0), new Vector3(0.42f, 0.6f, 0.26f), clothes, false);
            Shape("Head", blob, m, new Vector3(0, 1.53f, 0), new Vector3(0.27f, 0.32f, 0.29f), skin);
            Box("Cap", m, new Vector3(0, 1.69f, 0.02f), new Vector3(0.3f, 0.09f, 0.34f), clothes, false);
            Transform Arm(float x)
            {
                var a = Group("Arm", m, new Vector3(x, 1.3f, 0));
                Box("Sleeve", a, new Vector3(0, -0.22f, 0), new Vector3(0.12f, 0.45f, 0.14f), clothes, false);
                Box("Hand", a, new Vector3(0, -0.5f, 0), new Vector3(0.1f, 0.12f, 0.11f), skin, false);
                return a;
            }
            w.armLeft = Arm(-0.28f);
            w.armRight = Arm(0.28f);
            w.sack = Group("Sack", m, new Vector3(0, 0.95f, -0.3f)).gameObject;
            Put(Kit("WOOL-01"), "Bag", w.sack.transform, new Vector3(0, 0, 0.1f), 0, new Vector3(3.4f, 3.6f, 3.4f)).localRotation = Quaternion.Euler(-90, 0, 0);
            t.gameObject.SetActive(false);
            return w;
        }

        /// <summary>Дальняя овца: та же модель с меньшим числом треугольников, тело и шуба отдельно.</summary>
        static void Flock(GameObject source, Vector3 centre)
        {
            var far = herd.far = herd.gameObject.AddComponent<FlockRenderer>();
            far.herd = herd;
            var coat = SheepMeshes.Take(source, "far_coat").Mesh;
            List<Vector3> Raised(Mesh m) => m.vertices.Select(v => v + centre).ToList();
            far.body = Save(SheepMeshes.Flat("FarSheep", Raised(SheepMeshes.Skin(coat, "FarSkin")), Raised(SheepMeshes.Take(source, "far_rest").Mesh)), "FarSheep.asset");
            far.bodyMaterials = new[] { shorn, Mat("SheepFace", 0x353535) };
            far.wool = Save(coat, "FarFleece.asset");
            far.curly = Save(SheepMeshes.Curly(coat, SheepMeshes.Skin(coat, "FarSkin"), "FarCurly", 0.13f, 0.085f, true).Outer, "FarCurly.asset");
            far.woolHeight = centre.y;
            far.woolMaterial = wool; far.goldMaterial = goldWool;
            foreach (var m in new[] { shorn, wool, goldWool, far.bodyMaterials[1] }) { m.enableInstancing = true; EditorUtility.SetDirty(m); }
        }

        /// <summary>Навес со столом. Золотой стол отличается цветом столбов и крыши.</summary>
        static ShearingTable Table(Transform farm, string id, Vector3 at, float yaw, params Vector3[] wayOut)
        {
            var gold = id == StationIds.GoldTable;
            var t = Group(gold ? "GoldPlace" : "ShearingPlace", farm, at, yaw);
            Box("Deck", t, new Vector3(0, 0.03f, 0), new Vector3(4.4f, 0.06f, 3.4f), wood);
            foreach (var x in new[] { -2f, 2f }) foreach (var z in new[] { -1.5f, 1.5f }) Box("Post", t, new Vector3(x, 1.35f, z), new Vector3(0.16f, 2.7f, 0.16f), gold ? goldWool : darkWood);
            if (!gold) motorPost = Group("MotorPlace", t, new Vector3(1.92f, 2.02f, -1.5f), -90); // на переднем правом столбе
            Box("Roof", t, new Vector3(0, 2.8f, 0), new Vector3(4.9f, 0.12f, 4.0f), roof, false).localRotation = Quaternion.Euler(-6, 0, 0);
            Sign(t, id, new Vector3(0, 2.35f, -1.62f), 0, new Vector2(2.2f, 0.42f));

            var table = Group("Table", t, new Vector3(0, 0.06f, 0.1f));
            shearingTable = StationOn<ShearingTable>(table, id);
            shearingTable.wayOut = wayOut;
            shearingTable.standing = t.TransformPoint(new Vector3(0.9f, 0, -1.6f));
            shearingTable.root = root;
            var top = shearingTable.turntable = Group("Turntable", table, Vector3.zero);
            // голова в стойке у правого торца стола
            shearingTable.seat = Group("Seat", top, new Vector3(-0.05f, 0.55f, 0), 90);
            Shape("Pivot", cone, table, Vector3.zero, new Vector3(0.3f, 0.5f, 0.3f), metal);
            var model = ImportTable();
            if (model != null) ((GameObject)PrefabUtility.InstantiatePrefab(model)).transform.SetParent(top, false);
            else
            {
                // заглушка по размерам TABLE-01 (1,2 × 1,23 × 0,6 м)
                Box("Top", top, new Vector3(0, 0.51f, 0), new Vector3(1.2f, 0.08f, 0.6f), wood, false);
                foreach (var x in new[] { -0.52f, 0.52f }) Box("Leg", top, new Vector3(x, 0.235f, 0), new Vector3(0.08f, 0.47f, 0.5f), darkWood, false);
            }
            // лампа под навесом, включается покупкой
            var lamp = Group("Lamp", t, new Vector3(0, 2.6f, 0));
            Shape("Shade", cone, lamp, new Vector3(0, -0.12f, 0), new Vector3(0.45f, 0.25f, 0.45f), metal);
            var bulb = Group("Light", lamp, new Vector3(0, -0.15f, 0)).gameObject.AddComponent<Light>();
            bulb.type = LightType.Point; bulb.range = 4.5f; bulb.intensity = 3.5f; bulb.color = new Color(1f, 0.92f, 0.74f); bulb.shadows = LightShadows.None;
            lamp.gameObject.SetActive(false);
            shearingTable.lamp = lamp.gameObject;
            // круглый: стол крутится, а опора под ногами игрока не должна толкать его углом
            var round = table.gameObject.AddComponent<CapsuleCollider>();
            round.radius = 0.68f; round.height = 3.6f; round.center = new Vector3(0, 0.9f, 0);
            return shearingTable;
        }

        /// <summary>Цвет из FBX в URP ненадёжен (в M0 терялся), поэтому материалы модели явно связаны с нашими.</summary>
        static GameObject ImportTable()
        {
            if (!File.Exists(TableModel)) return null;
            var importer = (ModelImporter)AssetImporter.GetAtPath(TableModel);
            importer.bakeAxisConversion = true;
            importer.importAnimation = false;
            importer.importCameras = importer.importLights = false;
            importer.AddRemap(new AssetImporter.SourceAssetIdentifier(typeof(Material), "wood"), Mat("TableWood", 0xC8A476));
            importer.AddRemap(new AssetImporter.SourceAssetIdentifier(typeof(Material), "iron"), Mat("TableIron", 0x73817E));
            importer.SaveAndReimport();
            return AssetDatabase.LoadAssetAtPath<GameObject>(TableModel);
        }

        static void Intake(Transform farm)
        {
            var t = Group("Intake", farm, new Vector3(9, 0, 9));
            // INTAKE-01: красный открытый амбар, цвета автора модели
            Solid(t, new Vector3(0, 1.5f, 0), new Vector3(4.6f, 3f, 3.2f));
            Put(Kit("INTAKE-01"), "Barn", t, Vector3.zero, 0, new Vector3(0.82f, 0.74f, 0.53f));
            Box("Back", t, new Vector3(0, 1.1f, 0.6f), new Vector3(4.2f, 2.2f, 0.06f), dark, false);
            var bag = Kit("WOOL-01");
            for (var i = 0; i < 7; i++) Put(bag, "Bag", t, new Vector3(-1.5f + i % 4 * 0.95f + (i > 3 ? 0.45f : 0), i > 3 ? 0.42f : 0.04f, -0.35f), i * 11 - 30, Vector3.one * 6.4f);
            Box("Pipe", t, new Vector3(1.6f, 3.4f, 0.8f), new Vector3(0.4f, 1.6f, 0.4f), metal, false);
            var counter = Group("Counter", t, new Vector3(0, 0, -1.95f));
            var intake = StationOn<IntakeCounter>(counter, StationIds.Intake);
            intake.root = root;
            // место сдачи: жёлтая рамка на земле всегда, стрелка над прилавком — когда в мешке есть шерсть
            var yellow = Mat("Stripe", 0xE8B93A);
            foreach (var z in new[] { -0.6f, -1.9f }) Box("Frame", counter, new Vector3(0, 0.03f, z), new Vector3(2.6f, 0.02f, 0.12f), yellow, false);
            foreach (var x in new[] { -1.24f, 1.24f }) Box("Frame", counter, new Vector3(x, 0.03f, -1.25f), new Vector3(0.12f, 0.02f, 1.3f), yellow, false);
            intake.marker = Group("Marker", counter, new Vector3(0, 1.75f, -0.1f));
            Shape("Arrow", cone, intake.marker, Vector3.zero, new Vector3(0.24f, 0.36f, 0.24f), Lamp("LampWait", 0xF2C94C)).localRotation = Quaternion.Euler(180, 0, 0);
            Put(bag, "Bag", counter, new Vector3(-0.8f, 1.02f, 0), 15, Vector3.one * 4);
            Box("Body", counter, new Vector3(0, 0.45f, 0), new Vector3(2.4f, 0.9f, 0.6f), metal, false);
            Box("Top", counter, new Vector3(0, 0.95f, 0), new Vector3(2.6f, 0.1f, 0.75f), cream, false);
            Solid(counter, new Vector3(0, 1.05f, 0.05f), new Vector3(2.6f, 2.1f, 0.7f));
            Sign(t, StationIds.Intake, new Vector3(0, 2.6f, -1.68f), 0, new Vector2(3.2f, 0.55f));
        }

        static void Shop(Transform farm)
        {
            var t = Group("Shop", farm, new Vector3(9.4f, 0, -3), 90); // фасад смотрит на дорожку (−X)
            // SHOP-01: крыльцо начинается сразу за прилавком
            Solid(t, new Vector3(0, 1.35f, 1.2f), new Vector3(4.8f, 2.7f, 5.2f));
            Put(Kit("SHOP-01"), "Store", t, new Vector3(0, 0, 1.2f), 0, Vector3.one * 0.5f);
            var counter = Group("Counter", t, new Vector3(0, 0, -1.85f));
            shop = StationOn<ShopCounter>(counter, StationIds.Shop);
            Box("Body", counter, new Vector3(0, 0.45f, 0), new Vector3(2.8f, 0.9f, 0.5f), wood, false);
            Box("Top", counter, new Vector3(0, 0.95f, 0), new Vector3(3f, 0.1f, 0.7f), darkWood, false);
            Solid(counter, new Vector3(0, 1f, 0.05f), new Vector3(3f, 2f, 0.7f));
            Sign(t, StationIds.Shop, new Vector3(0, 2.75f, -0.5f), 0, new Vector2(2f, 0.5f));
        }

        /// <summary>Временное помещение №7 из примитивов: глухая постройка с дверью на дорожку. Внутри пусто до сюжета.</summary>
        static void RoomSeven(Transform farm)
        {
            var t = Group("RoomSeven", farm, new Vector3(13.2f, 0, -9.5f), 90); // фасад смотрит на дорожку (−X)
            const float Front = -1.7f, Half = 0.6f, High = 2.1f;
            Box("Floor", t, new Vector3(0, 0.02f, 0), new Vector3(4, 0.04f, 3.4f), metal, false);
            Box("Back", t, new Vector3(0, 1.4f, 1.62f), new Vector3(4, 2.8f, 0.16f), metal);
            foreach (var s in new[] { -1, 1 })
            {
                Box("Side", t, new Vector3(1.92f * s, 1.4f, 0), new Vector3(0.16f, 2.8f, 3.4f), metal);
                Box("Front", t, new Vector3((2 + Half) / 2 * s, 1.4f, Front + 0.08f), new Vector3(2 - Half, 2.8f, 0.16f), metal);
                Box("Jamb", t, new Vector3((Half + 0.05f) * s, High / 2, Front - 0.02f), new Vector3(0.1f, High, 0.1f), cream, false);
            }
            Box("Lintel", t, new Vector3(0, (2.8f + High) / 2, Front + 0.08f), new Vector3(Half * 2, 2.8f - High, 0.16f), metal);
            Box("Roof", t, new Vector3(0, 2.88f, 0), new Vector3(4.4f, 0.16f, 3.8f), dark);
            Sign(t, StationIds.Door, new Vector3(0, 2.42f, Front - 0.03f), 0, new Vector2(2.2f, 0.42f));
            var door = StationOn<DoorSeven>(Group("Door", t, Vector3.zero), StationIds.Door);
            door.root = root;
            door.hinge = Group("Hinge", door.transform, new Vector3(-Half, 0, Front + 0.08f));
            Box("Leaf", door.hinge, new Vector3(Half, High / 2, 0), new Vector3(Half * 2 - 0.02f, High - 0.02f, 0.09f), teal);
            foreach (var y in new[] { 0.5f, 1.6f }) Box("Band", door.hinge, new Vector3(Half, y, -0.05f), new Vector3(Half * 2 - 0.06f, 0.1f, 0.03f), dark, false);
            Box("Handle", door.hinge, new Vector3(Half * 2 - 0.16f, 1.05f, -0.09f), new Vector3(0.06f, 0.26f, 0.08f), cream, false);
            door.locked = Lamp("LampFull", 0xE0523B); door.open = Lamp("LampWork", 0x6FCF5B);
            door.lamp = Shape("Lamp", blob, door.transform, new Vector3(1.28f, 2.42f, Front - 0.08f), Vector3.one * 0.2f, door.locked).GetComponent<Renderer>();
        }

        static void Scenery(Transform farm)
        {
            var t = Group("Scenery", farm, Vector3.zero);
            // деревья за забором: не мешают ходить
            var spots = new List<Vector3>();
            for (var i = 0; i < 26; i++)
            {
                var a = i * Mathf.PI * 2 / 26 + Mathf.Sin(i * 5.3f) * 0.08f;
                var r = 1.25f + 0.22f * Mathf.Abs(Mathf.Sin(i * 2.7f));
                spots.Add(new Vector3(-6 + Mathf.Cos(a) * 25 * r, -0.05f, 2 + Mathf.Sin(a) * 17.5f * r));
            }
            for (var i = 0; i < spots.Count; i++)
            {
                // деревья на месте будущего цеха исчезают вместе со старым забором
                var inHall = spots[i].x > HallWest - 1.5f && spots[i].x < 18.5f && spots[i].z > 15;
                var tree = Group("Tree", inHall ? narrow : t, spots[i], i * 47);
                var h = 0.72f + 0.3f * Mathf.Abs(Mathf.Sin(i * 1.9f));
                Put(i % 3 == 1 ? Kit("TREE-birch") : Kit("TREE-oak"), "Model", tree, Vector3.zero, 0, Vector3.one * h);
            }
        }

        // ---------- игрок ----------

        static void Player()
        {
            const string tuningPath = "Assets/Strigal/Data/PlayerTuning.asset";
            var tuning = AssetDatabase.LoadAssetAtPath<PlayerTuning>(tuningPath);
            if (tuning == null) AssetDatabase.CreateAsset(tuning = ScriptableObject.CreateInstance<PlayerTuning>(), tuningPath);

            var session = root.gameObject.AddComponent<PlaySession>();
            var go = new GameObject("Player") { tag = "Player", layer = 2 };
            go.transform.position = new Vector3(0, 0.05f, -10);
            var body = go.AddComponent<CharacterController>();
            body.height = 1.75f; body.center = new Vector3(0, 0.9f, 0); body.radius = 0.3f; body.stepOffset = 0.3f; body.skinWidth = 0.03f; body.minMoveDistance = 0;
            var player = go.AddComponent<PlayerController>();
            player.root = root; player.session = session; player.tuning = tuning;

            var cam = new GameObject("Head", typeof(Camera), typeof(AudioListener)) { tag = "MainCamera" };
            cam.transform.SetParent(go.transform, false);
            cam.transform.localPosition = new Vector3(0, 1.65f, 0);
            var camera = cam.GetComponent<Camera>();
            camera.fieldOfView = 65; camera.nearClipPlane = 0.05f; camera.farClipPlane = 120;
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = RenderSettings.fogColor;
            player.head = cam.transform;
            var tools = Tools(cam.transform);
            herd.session = session; herd.player = player;
            dog.session = session; dog.player = player;
            root.GetComponent<GoldSignal>().session = session;
            herd.crew.session = session;
            var feed = root.gameObject.AddComponent<MilestoneFeed>();
            feed.root = root; feed.session = session;
            foreach (var gate in Object.FindObjectsByType<PenGate>(FindObjectsSortMode.None)) gate.visitor = player;

            var interactor = go.AddComponent<Interactor>();
            interactor.root = root; interactor.session = session; interactor.player = player;
            var shear = go.AddComponent<ShearController>();
            shear.root = root; shear.session = session; shear.player = player; shear.interactor = interactor; shear.herd = herd;
            shear.tools = tools; shear.tuftMesh = blob; shear.tuftMaterial = wool;
            shop.session = session;
            look.player = player;
            Motor(tools[4]);
            var hud = new GameObject("Hud").AddComponent<Hud>();
            hud.root = root; hud.session = session; hud.player = player; hud.interactor = interactor; hud.font = font;
            Sounds(session, player);
            var screen = hud.gameObject.AddComponent<ShopScreen>();
            screen.root = root; screen.session = session; screen.font = font;

            seven.session = session; seven.player = player;
            var tale = hud.gameObject.AddComponent<StoryScreen>();
            tale.root = root; tale.session = session; tale.stage = story; tale.font = font;
            hud.story = tale;
            story.hands = player.head;
            var options = hud.gameObject.AddComponent<SettingsScreen>();
            options.root = root; options.font = font; options.sun = RenderSettings.sun;
            hud.settings = options;
            var stats = hud.gameObject.AddComponent<StatsScreen>();
            stats.root = root; stats.session = session; stats.font = font;

            var probe = hud.gameObject.AddComponent<SmokeProbe>();
            probe.root = root; probe.session = session; probe.player = player; probe.interactor = interactor; probe.hud = hud; probe.shop = screen; probe.herd = herd; probe.shear = shear; probe.look = look; probe.story = tale; probe.seven = seven;
            var views = new GameObject("Viewpoints").transform;
            Transform View(string name, Vector3 pos, float yaw, float pitch)
            {
                var v = Group(name, views, pos);
                v.localRotation = Quaternion.Euler(pitch, yaw, 0);
                return v;
            }
            probe.viewpoints = new[]
            {
                View("entry", new Vector3(0, 0.05f, -10), 0, 2), View("pen", new Vector3(-3, 0.05f, 4), -90, 20),
                View("table", new Vector3(0, 0.1f, 5.3f), 0, 28), View("intake", new Vector3(9, 0.05f, 5), 0, 8),
                View("shop", new Vector3(5.6f, 0.05f, -3), 90, 8),
            };
        }

        /// <summary>Модели из art-src/TOOLS/build_tools.py: материалы связываются с палитрой по имени.</summary>
        static GameObject ImportTool(string name, string folder = "TOOLS")
        {
            var path = "Assets/Strigal/Art/" + folder + "/" + name + ".fbx";
            var importer = (ModelImporter)AssetImporter.GetAtPath(path);
            importer.bakeAxisConversion = true;
            importer.importAnimation = false;
            importer.importCameras = importer.importLights = false;
            foreach (var (material, rgb) in new[]
            {
                ("red", 0xC4261E), ("blue", 0x2A5DB0), ("grey", 0xA9AFB2), ("dark", 0x3A3A40), ("black", 0x1C1C20), ("metal", 0xC2C8CB),
                ("wood", 0x9A6A3C), ("glove", 0xB48A62), ("sleeve", 0x4B6B8A), ("motor", 0x26406E), ("steel", 0x9AA0AB),
            }) importer.AddRemap(new AssetImporter.SourceAssetIdentifier(typeof(Material), material), Mat("Tool_" + material, rgb));
            importer.SaveAndReimport();
            return AssetDatabase.LoadAssetAtPath<GameObject>(path);
        }

        static ToolView[] Tools(Transform head)
        {
            ToolView Tool(string id, string model, Vector3 tip, float hum, float rattle, float shakeMm)
            {
                var t = Group("Tool " + id, head, Vector3.zero);
                var view = t.gameObject.AddComponent<ToolView>();
                view.toolId = id; view.tip = tip; view.hum = hum; view.rattle = rattle; view.shakeMm = shakeMm;
                var body = ((GameObject)PrefabUtility.InstantiatePrefab(ImportTool(model))).transform;
                body.SetParent(t, false);
                body.localRotation = Quaternion.Euler(0, 180, 0); // импорт FBX разворачивает модель лицом назад
                view.blades = hum > 0 ? new[] { body.Find("cutter") } : new Transform[0];
                return view;
            }
            var list = new[]
            {
                Tool(ToolIds.Shears, "HAND-SHEARS", new Vector3(0, 0, 0.155f), 0, 0, 0),
                Tool(ToolIds.Mechanical, "TOOL-02", new Vector3(0, -0.008f, 0.185f), 24, 0.85f, 0.4f),
                Tool(ToolIds.Electric, "TOOL-03", new Vector3(0, -0.011f, 0.225f), 100, 0.25f, 0.7f),
                Tool(ToolIds.Pro, "TOOL-04", new Vector3(0, -0.012f, 0.232f), 150, 0.18f, 0.5f),
                Tool(ToolIds.Industrial, "TOOL-05", new Vector3(0, -0.013f, 0.212f), 75, 0.35f, 0.9f),
                Tool(ToolIds.System, "TOOL-06", new Vector3(0, -0.013f, 0.226f), 210, 0.12f, 0.4f),
            };
            // SHEARS-01: половины поворачиваются на концах пружинной дуги, как в исходнике
            var shears = list[0];
            shears.snips = true;
            var model = (GameObject)PrefabUtility.InstantiatePrefab(ImportTool("SHEARS-01", "SHEARS-01"));
            PrefabUtility.UnpackPrefabInstance(model, PrefabUnpackMode.Completely, InteractionMode.AutomatedAction);
            model.transform.SetParent(shears.transform, false);
            model.transform.localRotation = Quaternion.Euler(0, 180, 0);
            shears.blades = new[] { "half_left", "half_right" }.Select(name =>
            {
                var part = model.transform.Find(name);
                var pivot = Group(name + " pivot", shears.transform, shears.transform.InverseTransformPoint(part.position));
                part.SetParent(pivot, true);
                return pivot;
            }).ToArray();
            list[4].hosePort = Group("HosePort", list[4].transform, new Vector3(0, 0, -0.112f));
            foreach (var r in list.SelectMany(t => t.GetComponentsInChildren<Renderer>())) r.shadowCastingMode = ShadowCastingMode.Off;
            return list;
        }

        static void Motor(ToolView tool)
        {
            var motor = Group("Motor", motorPost, Vector3.zero);
            var model = ((GameObject)PrefabUtility.InstantiatePrefab(ImportTool("MOTOR-05"))).transform;
            model.SetParent(motor, false);
            model.localRotation = Quaternion.Euler(0, 180, 0);
            var hose = new GameObject("DriveHose", typeof(MeshFilter), typeof(MeshRenderer)).AddComponent<DriveHose>();
            hose.GetComponent<MeshRenderer>().sharedMaterial = Mat("Hose", 0x4E9A3E);
            hose.root = root;
            hose.motor = motor.gameObject;
            hose.motorPort = Group("Port", motorPost, new Vector3(0, -0.112f, 0.15f));
            hose.tool = tool;
        }
    }
}
